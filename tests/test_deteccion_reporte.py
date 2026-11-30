"""#532: el reporte guarda lo que vio el detector del teléfono y el veterinario lo ve en la cola."""
import pytest

from app.dominio.modelos import Deteccion, Reporte, Ubicacion
from tests.test_api import REPORTE, cliente, sesion

CAJA = {"clase": "perro", "score": 0.87, "x": 0.1, "y": 0.2, "w": 0.5, "h": 0.6}
DETECCION = {"animal": "perro", "confianza": 0.87, "cajas": [CAJA], "video_visible": 0.7,
             "video_luz": 0.8, "video_nitidez": 0.6, "video_duracion": 0.4}


def test_el_resultado_del_detector_se_guarda_y_lo_ve_el_veterinario():
    c = cliente()
    assert c.post("/reportes", json={**REPORTE, "deteccion": DETECCION}).status_code == 201
    (caso,) = c.get("/cola", headers=sesion(c)).json()
    assert caso["deteccion"] == {"animal": "perro", "confianza": 0.87, "cajas": [CAJA],
                                 "video": {"visible": 0.7, "luz": 0.8, "nitidez": 0.6,
                                           "duracion": 0.4}}


def test_sin_video_ni_resultado():
    c = cliente()
    c.post("/reportes", json={**REPORTE, "deteccion": {"animal": "sin_analizar"}})
    c.post("/reportes", json=REPORTE)  # PWA de antes: sin resultado
    detecciones = [r["deteccion"] for r in c.get("/cola", headers=sesion(c)).json()]
    assert {"animal": "sin_analizar", "confianza": None, "cajas": [], "video": None} in detecciones
    assert None in detecciones


@pytest.mark.parametrize("malo", [{"animal": "caballo"}, {"animal": "perro", "confianza": 1.5},
                                  {"animal": "perro", "cajas": [CAJA] * 11},
                                  {"animal": "perro", "cajas": [{**CAJA, "clase": "auto"}]},
                                  {"animal": "perro", "video_luz": -0.1}])
def test_un_resultado_mal_formado_da_422(malo):
    assert cliente().post("/reportes", json={**REPORTE, "deteccion": malo}).status_code == 422


@pytest.mark.postgres
def test_la_deteccion_se_guarda_en_postgres_y_los_viejos_quedan_sin_dato(bd_limpia):
    from app.reportes.repositorio_postgres import RepositorioPostgres

    repositorio = RepositorioPostgres(bd_limpia)
    d = Deteccion("gato", 0.91, (CAJA,), 0.5, 0.6, 0.7, 0.8)
    repositorio.guardar(Reporte("DETE0001", REPORTE["descripcion"], Ubicacion(7.89, -72.5),
                                deteccion=d))
    repositorio.guardar(Reporte("VIEJ0002", REPORTE["descripcion"], Ubicacion(7.89, -72.5)))
    assert repositorio.buscar("DETE0001").deteccion == d
    assert repositorio.buscar("VIEJ0002").deteccion is None
