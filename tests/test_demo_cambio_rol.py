"""Cambio de rol en modo demostración (#545): saltar entre las cuentas de demo sin contraseña.

Cada regla de seguridad tiene su prueba: modo apagado = 404, cuenta real = 404 (incluido el
administrador), solo cuentas de demo existentes y activas, sesión normal del rol pedido,
bitácora y límite por IP.
"""
import pytest
from fastapi.testclient import TestClient

from app.api.main import crear_app
from app.cupos.repositorio import RepositorioCuposEnMemoria
from app.demo import correo, es_cuenta_demo
from app.dominio.modelos import Refugio, Rol
from app.reportes.repositorio import RepositorioEnMemoria
from app.seguridad.tokens import EmisorTokens
from app.usuarios.repositorio import RepositorioUsuariosEnMemoria
from app.usuarios.servicio import ServicioUsuarios

CLAVE_DEMO = "clave-de-demo-de-prueba"  # falsa, solo para pruebas
CLAVE_REAL = "Clave-real-de-prueba-2026"  # falsa, solo para pruebas
ADMIN_REAL = "admin@refugio.co"


def cliente(**opciones) -> TestClient:
    c = TestClient(crear_app(
        RepositorioEnMemoria(), RepositorioCuposEnMemoria(Refugio("Demo", 40)),
        repositorio_usuarios=RepositorioUsuariosEnMemoria(),
        emisor_tokens=EmisorTokens("secreto-de-pruebas-con-mas-de-32-caracteres"), **opciones))
    ServicioUsuarios(c.app.state.usuarios).registrar(ADMIN_REAL, "Admin real",
                                                     Rol.ADMINISTRADOR, CLAVE_REAL)
    return c


def con_demo() -> TestClient:
    return cliente(contrasena_demo=CLAVE_DEMO)


def sesion(c, correo_cuenta, clave=CLAVE_DEMO) -> dict:
    t = c.post("/auth/token", data={"username": correo_cuenta, "password": clave})
    return {"Authorization": f"Bearer {t.json()['access_token']}"}


def cambiar(c, cabeceras, rol):
    return c.post("/demo/cambiar-rol", json={"rol": rol}, headers=cabeceras)


def test_con_el_modo_apagado_las_rutas_no_existen():
    c = cliente(contrasena_demo=CLAVE_DEMO, demo_activa=False)
    vet = sesion(c, correo("veterinaria"))
    assert c.get("/demo/roles", headers=vet).status_code == 404
    assert cambiar(c, vet, "rescatista").status_code == 404


def test_sin_datos_de_demo_el_modo_esta_apagado():
    c = cliente()
    admin = sesion(c, ADMIN_REAL, CLAVE_REAL)
    assert c.get("/demo/roles", headers=admin).status_code == 404


def test_una_cuenta_real_recibe_404_aunque_sea_administrador():
    c = con_demo()
    admin = sesion(c, ADMIN_REAL, CLAVE_REAL)
    assert c.get("/demo/roles", headers=admin).status_code == 404
    r = cambiar(c, admin, "veterinario")
    assert r.status_code == 404
    assert r.json() == {"detail": "Not Found"}  # como si la ruta no existiera


def test_sin_sesion_responde_401():
    c = con_demo()
    assert c.get("/demo/roles").status_code == 401
    assert c.post("/demo/cambiar-rol", json={"rol": "rescatista"}).status_code == 401


def test_lista_las_cuentas_de_demo_y_marca_la_actual():
    c = con_demo()
    datos = c.get("/demo/roles", headers=sesion(c, correo("veterinaria"))).json()
    assert datos["actual"] == "veterinario"
    roles = {cuenta["rol"]: cuenta for cuenta in datos["cuentas"]}
    assert set(roles) == {"veterinario", "rescatista", "coordinador", "administrador",
                          "alcaldia", "adoptante"}
    assert roles["rescatista"] == {"rol": "rescatista", "nombre": "Rita Gómez (demo)",
                                   "correo": correo("rescatista")}
    assert all(c["correo"].endswith("@demo.patitas.co") for c in datos["cuentas"])


def test_entrega_una_sesion_normal_del_rol_pedido():
    c = con_demo()
    r = cambiar(c, sesion(c, correo("veterinaria")), "rescatista")
    assert r.status_code == 200
    datos = r.json()
    assert datos["token_type"] == "bearer" and datos["expira_en"] > 0
    assert datos["cuenta"] == {"correo": correo("rescatista"), "nombre": "Rita Gómez (demo)",
                               "rol": "rescatista"}
    rescatista = {"Authorization": f"Bearer {datos['access_token']}"}
    assert c.get("/auth/yo", headers=rescatista).json()["rol"] == "rescatista"
    # Sirve para lo del rescatista y nada más: es su sesión normal, no una súper cuenta.
    assert c.get("/rescates/ofertas", headers=rescatista).status_code == 200
    assert c.get("/cola", headers=rescatista).status_code == 403


def test_el_adoptante_de_demo_tambien_puede_volver_al_personal():
    c = con_demo()
    r = cambiar(c, sesion(c, correo("adoptante")), "coordinador")
    coordinador = {"Authorization": f"Bearer {r.json()['access_token']}"}
    assert c.get("/refugio/ocupacion", headers=coordinador).status_code == 200


def test_rol_sin_cuenta_de_demo_responde_404_con_mensaje():
    c = con_demo()
    vet = sesion(c, correo("veterinaria"))
    # La cuenta de demo del rescatista suspendida: ya no se entrega.
    c.app.state.usuarios.cambiar_activo(correo("rescatista"), False)
    r = cambiar(c, vet, "rescatista")
    assert r.status_code == 404
    assert "no tiene cuenta de demostración" in r.json()["detail"]
    roles = {cuenta["rol"] for cuenta in c.get("/demo/roles", headers=vet).json()["cuentas"]}
    assert "rescatista" not in roles


def test_un_rol_que_no_existe_no_se_acepta():
    c = con_demo()
    assert cambiar(c, sesion(c, correo("veterinaria")), "superusuario").status_code == 422


def test_nunca_entrega_una_cuenta_real_aunque_tenga_ese_rol():
    c = con_demo()
    # Una cuenta real de veterinario no entra en la lista ni se entrega.
    ServicioUsuarios(c.app.state.usuarios).registrar("vet@refugio.co", "Vet real",
                                                     Rol.VETERINARIO, CLAVE_REAL)
    datos = cambiar(c, sesion(c, correo("rescatista")), "veterinario").json()
    assert datos["cuenta"]["correo"] == correo("veterinaria")


def test_queda_en_la_bitacora_una_sola_vez():
    c = con_demo()
    cambiar(c, sesion(c, correo("veterinaria")), "coordinador")
    acciones = [e.accion for e in c.app.state.bitacora.recientes()]
    assert ("cambio de rol de demostración: de veterinaria@demo.patitas.co "
            "a coordinador@demo.patitas.co") in acciones
    assert "POST /demo/cambiar-rol" not in acciones


def test_mas_de_30_cambios_en_15_minutos_desde_la_misma_ip_responde_429():
    c = con_demo()
    vet = sesion(c, correo("veterinaria"))
    for _ in range(30):
        assert cambiar(c, vet, "rescatista").status_code == 200
    r = cambiar(c, vet, "rescatista")
    assert r.status_code == 429
    assert int(r.headers["Retry-After"]) > 0


# --- #551: solo las cuentas fijas de app/demo.py, no cualquier correo del dominio -------------

INTRUSO = "intruso@demo.patitas.co"


def test_solo_los_correos_exactos_de_cuentas_son_de_demostracion():
    assert es_cuenta_demo(correo("admin")) and es_cuenta_demo(correo("veterinaria"))
    assert not es_cuenta_demo(INTRUSO)
    assert not es_cuenta_demo("admin@demo.patitas.co.evil.co")
    assert not es_cuenta_demo(ADMIN_REAL)


@pytest.mark.parametrize("correo_demo", [
    INTRUSO, "  Intruso@DEMO.Patitas.co ", "admin@demo.patitas.co", "x@sub.demo.patitas.co"])
def test_el_registro_de_adoptantes_rechaza_el_dominio_de_demo(correo_demo):
    c = con_demo()
    r = c.post("/adoptantes", json={"correo": correo_demo, "nombre": "Intruso",
                                     "contrasena": CLAVE_REAL, "autoriza_datos": True})
    assert r.status_code == 422
    assert "demo.patitas.co" in r.json()["detail"]


def test_el_administrador_tampoco_crea_cuentas_del_dominio_de_demo():
    c = con_demo()
    r = c.post("/admin/usuarios", json={"correo": INTRUSO, "nombre": "Intruso",
                                         "rol": "veterinario", "contrasena": CLAVE_REAL},
               headers=sesion(c, ADMIN_REAL, CLAVE_REAL))
    assert r.status_code == 422
    assert "demo.patitas.co" in r.json()["detail"]
    assert c.app.state.usuarios.buscar_por_correo(INTRUSO) is None


def test_ataque_completo_un_correo_del_dominio_que_no_esta_en_cuentas_no_cambia_de_rol():
    c = con_demo()
    # 1. Registrarse con un correo del dominio de demo ya no se puede.
    registro = c.post("/adoptantes", json={"correo": INTRUSO, "nombre": "Intruso",
                                           "contrasena": CLAVE_REAL, "autoriza_datos": True})
    assert registro.status_code == 422
    # 2. Si ya existiera en la base (creada antes del arreglo), no sirve para saltar de rol.
    ServicioUsuarios(c.app.state.usuarios).registrar(INTRUSO, "Intruso", Rol.ADOPTANTE,
                                                     CLAVE_REAL)
    intruso = sesion(c, INTRUSO, CLAVE_REAL)
    assert c.get("/demo/roles", headers=intruso).status_code == 404
    r = cambiar(c, intruso, "administrador")
    assert r.status_code == 404
    assert r.json() == {"detail": "Not Found"}
