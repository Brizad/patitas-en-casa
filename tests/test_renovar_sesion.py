"""#557: «Seguir conectado» renueva la sesión antes de que venza (POST /auth/renovar).

Solo con un token aún válido y la cuenta activa; nunca un token vencido. Queda en la bitácora
y tiene límite por cuenta. Funciona igual con las sesiones del cambio de rol de demostración.
"""
from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient

from app.api.main import crear_app
from app.config import RENOVACIONES_POR_CUENTA
from app.cupos.repositorio import RepositorioCuposEnMemoria
from app.demo import correo
from app.dominio.modelos import Refugio, Rol
from app.reportes.repositorio import RepositorioEnMemoria
from app.seguridad.tokens import EmisorTokens
from app.usuarios.repositorio import RepositorioUsuariosEnMemoria
from app.usuarios.servicio import ServicioUsuarios

SECRETO = "secreto-de-pruebas-con-mas-de-32-caracteres"  # falso, solo para pruebas
CLAVE = "Clave-de-prueba-2026"  # falsa, solo para pruebas
VET = "vet@refugio.co"


def cliente(**opciones) -> TestClient:
    c = TestClient(crear_app(
        RepositorioEnMemoria(), RepositorioCuposEnMemoria(Refugio("Demo", 40)),
        repositorio_usuarios=RepositorioUsuariosEnMemoria(),
        emisor_tokens=EmisorTokens(SECRETO), **opciones))
    ServicioUsuarios(c.app.state.usuarios).registrar(VET, "Vet", Rol.VETERINARIO, CLAVE)
    return c


def cabeceras(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def entrar(c, correo_cuenta=VET, clave=CLAVE) -> str:
    return c.post("/auth/token", data={"username": correo_cuenta, "password": clave}).json()[
        "access_token"]


def renovar(c, token):
    return c.post("/auth/renovar", headers=cabeceras(token))


def test_un_token_valido_se_renueva_con_la_misma_duracion():
    c = cliente()
    r = renovar(c, entrar(c))
    assert r.status_code == 200
    datos = r.json()
    assert datos["token_type"] == "bearer"
    assert datos["expira_en"] == 30 * 60
    assert c.get("/auth/yo", headers=cabeceras(datos["access_token"])).json()["correo"] == VET


def test_un_token_vencido_nunca_se_renueva():
    c = cliente()
    hace_una_hora = EmisorTokens(SECRETO, reloj=lambda: datetime.now(UTC) - timedelta(hours=1))
    vencido = hace_una_hora.emitir(c.app.state.usuarios.buscar_por_correo(VET))
    r = renovar(c, vencido)
    assert r.status_code == 401
    assert "access_token" not in r.json()


def test_sin_sesion_responde_401():
    assert cliente().post("/auth/renovar").status_code == 401


def test_una_cuenta_suspendida_no_renueva():
    c = cliente()
    token = entrar(c)
    c.app.state.usuarios.cambiar_activo(VET, False)
    assert renovar(c, token).status_code == 401


def test_queda_en_la_bitacora_con_quien_la_pidio():
    c = cliente()
    renovar(c, entrar(c))
    eventos = [(e.actor, e.accion) for e in c.app.state.bitacora.recientes()]
    assert (VET, "POST /auth/renovar") in eventos


def test_demasiadas_renovaciones_responden_429():
    c = cliente()
    token = entrar(c)
    for _ in range(RENOVACIONES_POR_CUENTA):
        assert renovar(c, token).status_code == 200
    r = renovar(c, token)
    assert r.status_code == 429
    assert int(r.headers["Retry-After"]) > 0


def test_tambien_renueva_la_sesion_del_cambio_de_rol_de_demostracion():
    c = cliente(contrasena_demo="clave-de-demo-de-prueba")
    vet = entrar(c, correo("veterinaria"), "clave-de-demo-de-prueba")
    cambio = c.post("/demo/cambiar-rol", json={"rol": "rescatista"}, headers=cabeceras(vet)).json()
    r = renovar(c, cambio["access_token"])
    assert r.status_code == 200
    nuevo = cabeceras(r.json()["access_token"])
    assert c.get("/auth/yo", headers=nuevo).json()["rol"] == "rescatista"
