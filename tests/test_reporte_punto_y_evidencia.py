"""#532: el reporte necesita un punto en la zona de atención y una foto o un video (422), y cada
teléfono puede enviar 3 por hora (429). Estas pruebas mandan el cuerpo tal cual (sin el ayudante
de conftest que completa los reportes de las pruebas anteriores)."""
from datetime import UTC, datetime, timedelta

import pytest

from app import config
from app.usuarios.intentos import LimiteIntentos, RepositorioIntentosEnMemoria
from tests.test_api import cliente

pytestmark = pytest.mark.reporte_tal_cual
TEXTO = "Perro atropellado en la avenida, está sangrando mucho"
PUNTO = {"latitud": 7.8939, "longitud": -72.5078}
TELEFONO = {"X-Dispositivo": "a" * 32}


def enviar(c, cuerpo, cabeceras=TELEFONO):
    return c.post("/reportes", json={"descripcion": TEXTO, **cuerpo}, headers=cabeceras)


def test_sin_punto_no_se_acepta_ni_con_direccion():
    c = cliente()
    for cuerpo in ({"con_foto": True}, {"direccion": "Calle 10", "con_foto": True},
                   {"latitud": 7.89, "con_foto": True}):
        r = enviar(c, cuerpo)
        assert r.status_code == 422
        assert r.json()["detail"] == "Marca en el mapa dónde está o usa tu GPS."


@pytest.mark.parametrize("punto", [{"latitud": 4.711, "longitud": -74.072},  # Bogotá
                                   {"latitud": 8.31, "longitud": -72.5},
                                   {"latitud": 7.9, "longitud": -72.37}])
def test_un_punto_fuera_de_la_zona_da_422(punto):
    r = enviar(cliente(), {**punto, "con_foto": True})
    assert r.status_code == 422
    assert r.json()["detail"] == "Ese punto está fuera de nuestra zona de atención."


def test_los_bordes_de_la_zona_valen():
    a = config.AREA_ATENCION
    r = enviar(cliente(), {"latitud": a["sur"], "longitud": a["este"], "con_foto": True})
    assert r.status_code == 201


def test_sin_foto_ni_video_da_422_y_con_cualquiera_pasa():
    c = cliente()
    r = enviar(c, PUNTO)
    assert r.status_code == 422
    assert r.json()["detail"] == "Adjunta al menos una foto o un video del animal."
    assert enviar(c, {**PUNTO, "con_foto": True}).status_code == 201
    assert enviar(c, {**PUNTO, "video_segundos": 20, "video_mb": 4}, {"X-Dispositivo": "b" * 32}
                  ).status_code == 201


def test_tres_por_hora_por_telefono_y_el_cuarto_recibe_429_amable():
    c = cliente()
    for _ in range(config.REPORTES_POR_HORA):
        assert enviar(c, {**PUNTO, "con_foto": True}).status_code == 201
    r = enviar(c, {**PUNTO, "con_foto": True})
    assert r.status_code == 429 and int(r.headers["retry-after"]) > 0
    assert r.json()["detail"].startswith("Ya enviaste 3 reportes en la última hora.")
    # Otro teléfono en la misma conexión sí puede (una familia, un colegio).
    assert enviar(c, {**PUNTO, "con_foto": True}, {"X-Dispositivo": "c" * 32}).status_code == 201


def test_los_reportes_invalidos_no_gastan_el_cupo_por_hora():
    c = cliente()
    for _ in range(5):
        assert enviar(c, PUNTO).status_code == 422  # sin foto ni video
    assert enviar(c, {**PUNTO, "con_foto": True}).status_code == 201


def test_un_reenvio_con_la_misma_clave_no_cuenta():
    c = cliente()
    cabeceras = {**TELEFONO, "Idempotency-Key": "reenvio-del-mismo-reporte-01"}
    for _ in range(5):
        assert enviar(c, {**PUNTO, "con_foto": True}, cabeceras).status_code in (200, 201)
    assert enviar(c, {**PUNTO, "con_foto": True}).status_code == 201


def test_la_ventana_de_una_hora_no_se_borra_con_la_de_15_minutos():
    ahora = [datetime(2026, 11, 29, 12, 0, tzinfo=UTC)]
    limite = LimiteIntentos(RepositorioIntentosEnMemoria(), reloj=lambda: ahora[0])
    clave = ["reporte_hora:1.2.3.4:" + "a" * 32]
    for _ in range(3):
        limite.registrar_fallo(clave)
    ahora[0] += timedelta(minutes=30)
    limite.registrar_fallo(["ip:5.6.7.8"])  # purga lo de más de 15 min de las otras claves
    assert limite.segundos_de_bloqueo(clave) == 30 * 60
    ahora[0] += timedelta(minutes=31)
    assert limite.segundos_de_bloqueo(clave) == 0
