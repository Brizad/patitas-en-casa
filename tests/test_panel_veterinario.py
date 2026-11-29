"""#522: «Tu semana» y «Actividad reciente» del panel del veterinario, solo de lectura."""
from datetime import UTC, datetime, timedelta

import pytest

from app.dominio.modelos import (
    DecisionTriaje,
    Encontrado,
    EstadoRescate,
    InformeRescate,
    Prioridad,
    Rescate,
    ResultadoRescate,
)
from app.triaje import panel
from tests.test_api import REPORTE, cliente, sesion

# Domingo 29 de noviembre de 2026, 3:00 p. m. en Colombia (20:00 UTC). La semana va del lunes 23.
AHORA = datetime(2026, 11, 29, 20, 0, tzinfo=UTC)


def test_semana_cuenta_por_dia_de_colombia_y_mide_la_espera():
    llegada = AHORA - timedelta(hours=1)
    revisiones = [
        (AHORA, llegada),  # hoy (domingo): 60 min de espera
        (AHORA - timedelta(minutes=30), AHORA - timedelta(minutes=50)),  # hoy: 20 min
        (datetime(2026, 11, 23, 15, 0, tzinfo=UTC), None),  # lunes, sin el reporte
        # Lunes 23 a las 3:00 UTC = domingo 22 a las 10:00 p. m. en Colombia: semana pasada.
        (datetime(2026, 11, 23, 3, 0, tzinfo=UTC), None),
    ]
    s = panel.semana(revisiones, AHORA)
    assert [d["fecha"] for d in s["dias"]][0] == "2026-11-23"  # lunes
    assert [d["revisados"] for d in s["dias"]] == [1, 0, 0, 0, 0, 0, 2]
    assert (s["hoy"], s["total"], s["revisados_hoy"]) == ("2026-11-29", 3, 2)
    assert s["tiempo_medio_minutos"] == 40  # (60 + 20) / 2; sin llegada no se mide


def test_semana_vacia_no_inventa_el_tiempo_medio():
    s = panel.semana([], AHORA)
    assert s["total"] == 0 and s["tiempo_medio_minutos"] is None
    assert len(s["dias"]) == 7


def test_actividad_ordena_limita_y_solo_da_el_nombre_de_pila():
    hace = lambda minutos: AHORA - timedelta(minutes=minutos)  # noqa: E731
    rescate = Rescate("AAAA1111", "andres@patitas.co", EstadoRescate.ATENDIDO, hace(50), hace(10),
                      ResultadoRescate.TRASLADADO, llegada_en=hace(30))
    informe = InformeRescate("AAAA1111", "andres@patitas.co", Encontrado.SI, (),
                             ResultadoRescate.TRASLADADO,
                             None, None, hace(9))
    decision = DecisionTriaje("BBBB2222", "vet@patitas.co", Prioridad.ALTA, Prioridad.ALTA,
                              decidido_en=hace(60))
    eventos = panel.actividad([], [decision], [rescate], [informe], {"AAAA1111": 2},
                              {"andres@patitas.co": "Andrés Pérez"})
    assert [e.tipo for e in eventos] == ["informe", "atendido", "en_sitio", "en_camino", "triaje"]
    assert eventos[0].fotos == 2 and eventos[0].detalle == "Andrés"
    assert all("@" not in (e.detalle or "") for e in eventos)  # nunca el correo
    assert eventos[-1].detalle == "alta"
    assert len(panel.actividad([], [decision] * 9, [], [], {}, {})) == panel.EVENTOS_MAXIMOS


@pytest.mark.parametrize("ruta", ["/veterinario/semana", "/veterinario/actividad"])
def test_solo_el_veterinario_con_sesion(ruta):
    c = cliente()
    assert c.get(ruta).status_code == 401
    assert c.get(ruta, headers=sesion(c, "coord@patitas.co")).status_code == 403
    assert c.get(ruta, headers=sesion(c)).status_code == 200


def test_la_semana_y_la_actividad_coinciden_con_lo_que_paso():
    c = cliente()
    vet = sesion(c)
    codigos = [c.post("/reportes", json=REPORTE).json()["codigo"] for _ in range(3)]
    for codigo in codigos[:2]:
        sugerida = next(r["prioridad"] for r in c.get("/cola", headers=vet).json()
                        if r["codigo"] == codigo)
        r = c.post(f"/reportes/{codigo}/confirmacion", json={"prioridad": sugerida}, headers=vet)
        assert r.status_code == 200
    s = c.get("/veterinario/semana", headers=vet).json()
    assert s["total"] == 2 and s["revisados_hoy"] == 2
    assert sum(d["revisados"] for d in s["dias"]) == 2
    assert s["tiempo_medio_minutos"] is not None
    eventos = c.get("/veterinario/actividad", headers=vet).json()
    assert len(eventos) == 5  # 3 reportes nuevos y 2 triajes
    assert {e["tipo"] for e in eventos} == {"nuevo", "triaje"}
    assert {e["codigo"] for e in eventos} == set(codigos)
    texto = str(eventos)
    assert REPORTE["descripcion"] not in texto and "@" not in texto  # sin datos personales
