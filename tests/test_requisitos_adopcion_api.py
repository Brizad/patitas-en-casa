"""RN-09 (#558) por la API: 409 con lo que falta, lista de requisitos, permisos y bitácora."""
from fastapi.testclient import TestClient

from app.api.main import crear_app
from app.cupos.repositorio import RepositorioCuposEnMemoria
from app.dominio.modelos import Refugio, Rol
from app.reportes.repositorio import RepositorioEnMemoria
from app.seguridad.tokens import EmisorTokens
from app.usuarios.repositorio import RepositorioUsuariosEnMemoria
from app.usuarios.servicio import ServicioUsuarios

CLAVE = "Clave-de-prueba-2026"  # falsa, solo para pruebas
PUBLICACION = {"descripcion": "Gata tranquila que ama dormir al sol", "tamano": "pequeno",
               "energia": "baja", "edad_meses": 24, "apto_ninos": True,
               "apto_otros_animales": True, "necesita_patio": False}
SALUD = {"vacunado": True, "esterilizado": True, "concepto": "apto"}


def cliente() -> TestClient:
    c = TestClient(crear_app(
        RepositorioEnMemoria(), RepositorioCuposEnMemoria(Refugio("Demo", 40)),
        repositorio_usuarios=RepositorioUsuariosEnMemoria(),
        emisor_tokens=EmisorTokens("secreto-de-pruebas-con-mas-de-32-caracteres")))
    s = ServicioUsuarios(c.app.state.usuarios)
    s.registrar("coord@refugio.co", "Coord", Rol.COORDINADOR, CLAVE)
    s.registrar("vet@refugio.co", "Vet", Rol.VETERINARIO, CLAVE)
    return c


def sesion(c, correo) -> dict:
    t = c.post("/auth/token", data={"username": correo, "password": CLAVE}).json()
    return {"Authorization": f"Bearer {t['access_token']}"}


def ingresar(c, coord) -> int:
    c.post("/refugio/ingresos", json={"nombre": "Canela", "especie": "gato",
                                      "estado_salud": "sana"}, headers=coord)
    return c.get("/refugio/animales", headers=coord).json()[0]["id"]


def test_sin_concepto_responde_409_con_lo_que_falta_y_no_publica():
    c = cliente()
    coord, vet = sesion(c, "coord@refugio.co"), sesion(c, "vet@refugio.co")
    animal = ingresar(c, coord)
    c.post(f"/refugio/animales/{animal}/historial", headers=vet,
           json={"tipo": "observacion", "texto": "Revisión general"})
    c.put(f"/refugio/animales/{animal}/requisitos-salud", headers=vet,
          json={**SALUD, "concepto": None})
    r = c.post(f"/refugio/animales/{animal}/publicacion", json=PUBLICACION, headers=coord)
    assert r.status_code == 409
    assert r.json()["detail"] == ("No se puede publicar a Canela: falta el concepto “apto” "
                                  "del veterinario.")
    assert c.get("/adopciones/animales").json() == []


def test_la_lista_de_requisitos_dice_que_se_cumple_y_que_falta():
    c = cliente()
    coord = sesion(c, "coord@refugio.co")
    animal = ingresar(c, coord)
    datos = c.get(f"/refugio/animales/{animal}/requisitos-adopcion", headers=coord).json()
    assert datos["puede_publicar"] is False
    estado = {r["clave"]: r["cumple"] for r in datos["requisitos"]}
    assert estado == {"ficha": False, "vacunas": False, "esterilizacion": False,
                      "concepto": False}
    assert all(r["falta"] for r in datos["requisitos"])


def test_con_todo_cumplido_se_publica():
    c = cliente()
    coord, vet = sesion(c, "coord@refugio.co"), sesion(c, "vet@refugio.co")
    animal = ingresar(c, coord)
    c.post(f"/refugio/animales/{animal}/historial", headers=vet,
           json={"tipo": "vacuna", "texto": "Triple felina al día"})
    r = c.put(f"/refugio/animales/{animal}/requisitos-salud", headers=vet,
              json={"vacunado": True, "esterilizado": False,
                    "esterilizacion_programada": "2099-01-15", "concepto": "apto"})
    assert r.json()["puede_publicar"] is True
    assert r.json()["concepto_por"] == "vet@refugio.co" and r.json()["concepto_en"]
    assert c.post(f"/refugio/animales/{animal}/publicacion", json=PUBLICACION,
                  headers=coord).status_code == 201


def test_solo_el_veterinario_cambia_el_concepto():
    c = cliente()
    coord = sesion(c, "coord@refugio.co")
    animal = ingresar(c, coord)
    ruta = f"/refugio/animales/{animal}/requisitos-salud"
    assert c.put(ruta, json=SALUD).status_code == 401
    assert c.put(ruta, json=SALUD, headers=coord).status_code == 403
    assert c.get(f"/refugio/animales/{animal}", headers=coord).json()["concepto"] is None
    assert c.put("/refugio/animales/999/requisitos-salud", json=SALUD,
                 headers=sesion(c, "vet@refugio.co")).status_code == 404


def test_queda_en_la_bitacora_con_el_valor_anterior_y_el_nuevo():
    c = cliente()
    coord, vet = sesion(c, "coord@refugio.co"), sesion(c, "vet@refugio.co")
    animal = ingresar(c, coord)
    c.put(f"/refugio/animales/{animal}/requisitos-salud", json=SALUD, headers=vet)
    (evento,) = [e for e in c.app.state.bitacora.recientes()
                 if e.accion == "PUT /refugio/animales/{animal_id}/requisitos-salud"]
    assert evento.actor == "vet@refugio.co"
    assert evento.anterior == {"vacunado": False, "esterilizado": False,
                               "esterilizacion_programada": None, "concepto": None}
    assert evento.nuevo == {"vacunado": True, "esterilizado": True,
                            "esterilizacion_programada": None, "concepto": "apto"}
