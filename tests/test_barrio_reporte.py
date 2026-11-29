"""#528: el reporte guarda el barrio del autocompletado; la comuna queda vacía en los nuevos."""
import pytest

from app.dominio.modelos import Ubicacion
from tests.test_api import REPORTE, cliente, sesion


def test_el_reporte_con_barrio_y_sin_comuna_se_ve_en_la_cola():
    c = cliente()
    r = c.post("/reportes", json={**REPORTE, "direccion": "Los Caobos", "barrio": "  Los Caobos  "})
    assert r.status_code == 201
    (item,) = c.get("/cola", headers=sesion(c)).json()
    assert item["ubicacion"]["barrio"] == "Los Caobos"  # sin espacios de más
    assert item["ubicacion"]["comuna"] is None


def test_barrio_vacio_o_demasiado_largo():
    c = cliente()
    assert c.post("/reportes", json={**REPORTE, "barrio": "   "}).status_code == 201
    assert c.get("/cola", headers=sesion(c)).json()[0]["ubicacion"]["barrio"] is None
    assert c.post("/reportes", json={**REPORTE, "barrio": "x" * 121}).status_code == 422


@pytest.mark.postgres
def test_el_barrio_se_guarda_en_postgres_y_los_viejos_conservan_la_comuna(bd_limpia):
    from app.dominio.modelos import Reporte
    from app.reportes.repositorio_postgres import RepositorioPostgres

    repositorio = RepositorioPostgres(bd_limpia)
    repositorio.guardar(Reporte(codigo="BARR0001", descripcion=REPORTE["descripcion"],
                                ubicacion=Ubicacion(7.88, -72.49, "Los Caobos", None,
                                                    "Los Caobos")))
    repositorio.guardar(Reporte(codigo="VIEJ0001", descripcion=REPORTE["descripcion"],
                                ubicacion=Ubicacion(direccion="Calle 10", comuna=6)))
    nuevo, viejo = repositorio.buscar("BARR0001"), repositorio.buscar("VIEJ0001")
    assert (nuevo.ubicacion.barrio, nuevo.ubicacion.comuna) == ("Los Caobos", None)
    assert (viejo.ubicacion.barrio, viejo.ubicacion.comuna) == (None, 6)
