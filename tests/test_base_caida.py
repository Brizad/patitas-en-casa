"""#540: si PostgreSQL no responde, la API dice 503 con Retry-After (no un 500 genérico), y la PWA
guarda el reporte y lo reintenta. Los demás errores (422, 409, 429) no cambian."""
import logging
from pathlib import Path

import psycopg
import pytest
from sqlalchemy.exc import OperationalError

from app.api.errores import MENSAJE_BASE_CAIDA
from app.reportes.repositorio import RepositorioEnMemoria
from tests.test_api import REPORTE, cliente, sesion

PWA = Path(__file__).resolve().parents[1] / "app" / "pwa"


def _sqlalchemy():
    return OperationalError("SELECT 1", {}, Exception("connection refused"))


def _psycopg():
    return psycopg.OperationalError("connection to server failed")


class RepositorioCaido(RepositorioEnMemoria):
    """Como la base apagada: toda consulta falla con el error de conexión dado."""

    def __init__(self, error):
        super().__init__()
        self.error = error
        self.caida = False

    def _fallar(self):
        if self.caida:
            raise self.error()

    def buscar(self, codigo):
        self._fallar()
        return super().buscar(codigo)

    def pendientes(self):
        self._fallar()
        return super().pendientes()


@pytest.mark.parametrize("error", [_sqlalchemy, _psycopg])
def test_post_reportes_con_la_base_caida_da_503_con_retry_after(error, caplog):
    repositorio = RepositorioCaido(error)
    c = cliente(repositorio)
    repositorio.caida = True
    with caplog.at_level(logging.WARNING):
        r = c.post("/reportes", json=REPORTE)
    assert r.status_code == 503
    assert r.headers["Retry-After"] == "30"
    assert r.json() == {"detail": MENSAJE_BASE_CAIDA}
    # El log dice qué ruta falló y el tipo de error, sin la descripción ni la ubicación.
    assert "POST /reportes" in caplog.text
    assert REPORTE["descripcion"] not in caplog.text and "7.8939" not in caplog.text


@pytest.mark.parametrize("error", [_sqlalchemy, _psycopg])
def test_get_del_panel_con_la_base_caida_da_503(error):
    repositorio = RepositorioCaido(error)
    c = cliente(repositorio)
    cabeceras = sesion(c)  # el inicio de sesión aún tiene la base
    repositorio.caida = True
    r = c.get("/cola", headers=cabeceras)
    assert r.status_code == 503
    assert r.headers["Retry-After"] == "30"
    assert r.json()["detail"] == MENSAJE_BASE_CAIDA


def test_al_volver_la_base_el_mismo_reporte_se_crea():
    repositorio = RepositorioCaido(_sqlalchemy)
    c = cliente(repositorio)
    repositorio.caida = True
    assert c.post("/reportes", json=REPORTE).status_code == 503
    repositorio.caida = False
    assert c.post("/reportes", json=REPORTE).status_code == 201


def test_los_demas_errores_no_cambian():
    c = cliente()
    assert c.post("/reportes", json={**REPORTE, "descripcion": "corto"}).status_code == 422
    assert c.get("/cola").status_code == 401


def test_la_pwa_solo_rechaza_con_422_o_429_y_guarda_para_reintentar_lo_demas():
    """reportar.js: 422 y 429 son rechazos; cualquier otra respuesta (también 503) es «esperar»,
    y vaciarCola deja el reporte en la cola para el siguiente intento."""
    fuente = (PWA / "reportar.js").read_text("utf-8")
    assert "escribirCola([...leerCola(), pendiente])" in fuente  # se guarda antes de enviar
    assert "if (respuesta.status === 422 || respuesta.status === 429) {" in fuente
    assert "return { tipo: 'esperar' };  // servidor caído u ocupado: se reintenta luego" in fuente
    assert "if (resultado.tipo === 'esperar') break;" in fuente
