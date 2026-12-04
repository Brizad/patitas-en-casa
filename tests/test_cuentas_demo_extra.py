"""#551: revisión de cuentas de demostración de más (solo números, sin datos)."""
import pytest

from app.dominio.modelos import Rol
from app.usuarios.repositorio_postgres import RepositorioUsuariosPostgres
from app.usuarios.servicio import ServicioUsuarios
from scripts.operacion.cuentas_demo_extra import _url_sqlalchemy, contar, leer

CLAVE = "clave-de-prueba-larga"  # falsa, solo para pruebas


def test_cuenta_solo_las_del_dominio_que_no_estan_en_cuentas():
    cuentas = [("admin@demo.patitas.co", True), ("intruso@demo.patitas.co", True),
               ("otro@Demo.Patitas.co", False), ("x@sub.demo.patitas.co", True),
               ("vet@refugio.co", True), ("a@demo.patitas.co.evil.co", True)]
    assert contar(cuentas) == (3, 2)
    assert contar([]) == (0, 0)


def test_convierte_la_url_de_neon_para_sqlalchemy():
    assert _url_sqlalchemy("postgresql://u@h/db") == "postgresql+psycopg://u@h/db"
    assert _url_sqlalchemy("postgres://u@h/db") == "postgresql+psycopg://u@h/db"


@pytest.mark.postgres
def test_lee_la_base_sin_cambiar_nada(bd_limpia):
    servicio = ServicioUsuarios(RepositorioUsuariosPostgres(bd_limpia))
    servicio.registrar("veterinaria@demo.patitas.co", "Demo", Rol.VETERINARIO, CLAVE)
    servicio.registrar("intruso@demo.patitas.co", "Intruso", Rol.ADOPTANTE, CLAVE)
    servicio.registrar("vet@refugio.co", "Vet", Rol.VETERINARIO, CLAVE)
    assert leer(bd_limpia) == (1, 1)
