"""#520: el adoptante cancela SU solicitud abierta y el catálogo marca «En proceso de adopción»."""
from datetime import UTC, datetime

import pytest

from app.adopciones.modelos import EstadoSolicitud, Solicitud
from app.adopciones.repositorio import RepositorioAdopcionesEnMemoria
from tests.test_solicitudes import CLAVE, PERFIL, h, refugio_con_canela

MOTIVO = "Nos mudamos de ciudad el próximo mes"


@pytest.fixture
def c():
    return refugio_con_canela()


def _solicitar(c, quien):
    r = c.post("/adopciones/solicitudes", json={"animal_id": 1}, headers=quien)
    assert r.status_code == 201
    return r.json()["id"]


def _cancelar(c, sid, quien, motivo=None):
    cuerpo = None if motivo is None else {"motivo": motivo}
    return c.post(f"/adopciones/solicitudes/{sid}/cancelacion", json=cuerpo, headers=quien)


def test_cancela_la_suya_y_puede_volver_a_solicitar(c):
    lau = h(c, "lau@correo.co")
    sid = _solicitar(c, lau)
    r = _cancelar(c, sid, lau, MOTIVO)
    assert r.status_code == 200
    assert r.json() == {"id": sid, "estado": "cancelada", "motivo": MOTIVO}
    (mia,) = c.get("/adopciones/solicitudes/mias", headers=lau).json()
    assert (mia["estado"], mia["motivo"], mia["otro_hogar"]) == ("cancelada", MOTIVO, False)
    assert _solicitar(c, lau) != sid  # la cancelada ya no cuenta como repetida


def test_sin_motivo_tambien_se_cancela(c):
    lau = h(c, "lau@correo.co")
    sid = _solicitar(c, lau)
    r = c.post(f"/adopciones/solicitudes/{sid}/cancelacion", headers=lau)
    assert r.status_code == 200 and r.json()["motivo"] is None


def test_no_cancela_la_de_otro_ni_sin_sesion(c):
    sid = _solicitar(c, h(c, "lau@correo.co"))
    assert _cancelar(c, sid, h(c, "sin@correo.co")).status_code == 403
    assert _cancelar(c, sid, h(c, "coord@patitas.co")).status_code == 403  # no es adoptante
    assert c.post(f"/adopciones/solicitudes/{sid}/cancelacion").status_code == 401
    assert _cancelar(c, 99, h(c, "lau@correo.co")).status_code == 404


def test_no_cancela_una_ya_decidida_ni_dos_veces(c):
    lau, coord = h(c, "lau@correo.co"), h(c, "coord@patitas.co")
    sid = _solicitar(c, lau)
    c.post(f"/refugio/solicitudes/{sid}/decision",
           json={"aprobar": False, "razon": "El hogar no tiene reja segura"}, headers=coord)
    assert _cancelar(c, sid, lau).status_code == 409
    otra = _solicitar(c, lau)
    assert _cancelar(c, otra, lau).status_code == 200
    assert _cancelar(c, otra, lau).status_code == 409


def test_motivo_de_mas_de_300_caracteres(c):
    lau = h(c, "lau@correo.co")
    sid = _solicitar(c, lau)
    assert _cancelar(c, sid, lau, "x" * 301).status_code == 422
    assert _cancelar(c, sid, lau, "a" * 300).status_code == 200


def test_con_visita_se_cancela_y_no_se_repite_mientras_sigue_abierta(c):
    lau, coord = h(c, "lau@correo.co"), h(c, "coord@patitas.co")
    sid = _solicitar(c, lau)
    c.post(f"/refugio/solicitudes/{sid}/visita",
           json={"texto": "Visitar el sábado y revisar el patio"}, headers=coord)
    repetida = c.post("/adopciones/solicitudes", json={"animal_id": 1}, headers=lau)
    assert repetida.status_code == 409  # la visita sigue abierta
    assert _cancelar(c, sid, lau).status_code == 200


def test_el_coordinador_la_ve_cancelada_y_ya_no_la_decide(c):
    lau, coord = h(c, "lau@correo.co"), h(c, "coord@patitas.co")
    sid = _solicitar(c, lau)
    _cancelar(c, sid, lau, MOTIVO)
    (vista,) = c.get("/refugio/solicitudes", headers=coord).json()
    assert (vista["estado"], vista["razon"]) == ("cancelada", MOTIVO)
    r = c.post(f"/refugio/solicitudes/{sid}/decision", json={"aprobar": True}, headers=coord)
    assert r.status_code == 409


def _en_proceso(c):
    (animal,) = c.get("/adopciones/animales").json()
    return animal["en_proceso"]


def test_la_etiqueta_en_proceso_aparece_y_desaparece(c):
    lau = h(c, "lau@correo.co")
    assert _en_proceso(c) is False
    sid = _solicitar(c, lau)
    assert _en_proceso(c) is True
    (match,) = c.get("/adopciones/recomendaciones", headers=lau).json()
    assert match["en_proceso"] is True
    _cancelar(c, sid, lau)
    assert _en_proceso(c) is False  # sin abiertas, ya no está en proceso


def test_al_aprobar_otra_el_rechazado_sabe_que_fue_por_otro_hogar(c):
    lau, sin, coord = (h(c, "lau@correo.co"), h(c, "sin@correo.co"),
                       h(c, "coord@patitas.co"))
    c.put("/adoptantes/yo/perfil", json=PERFIL, headers=sin)
    aprobada, otra = _solicitar(c, lau), _solicitar(c, sin)
    c.post(f"/refugio/solicitudes/{aprobada}/decision", json={"aprobar": True}, headers=coord)
    (mia,) = c.get("/adopciones/solicitudes/mias", headers=sin).json()
    assert (mia["id"], mia["estado"], mia["otro_hogar"]) == (otra, "rechazada", True)
    assert c.get("/adopciones/animales").json() == []  # adoptado: sale del catálogo


@pytest.mark.postgres
def test_contrato_postgres_cancelar(bd_limpia):
    from app.adopciones.modelos import Energia, Publicacion, Tamano
    from app.adopciones.repositorio_postgres import RepositorioAdopcionesPostgres
    from app.cupos.repositorio_postgres import RepositorioCuposPostgres
    from app.dominio.modelos import Animal, Especie, Rol
    from app.usuarios.repositorio_postgres import RepositorioUsuariosPostgres
    from app.usuarios.servicio import ServicioUsuarios

    for correo in ("lau@correo.co", "sin@correo.co"):
        ServicioUsuarios(RepositorioUsuariosPostgres(bd_limpia)).registrar(
            correo, "Laura", Rol.ADOPTANTE, CLAVE)
    luna = Animal("Luna", Especie.PERRO, "sana")
    RepositorioCuposPostgres.primer_refugio(bd_limpia).ocupar_cupo(luna)
    repo = RepositorioAdopcionesPostgres(bd_limpia)
    repo.publicar(Publicacion(luna.id, "Perrita juguetona que ama correr", Tamano.MEDIANO,
                              Energia.ALTA, 12, True, True, True))
    _contrato_cancelar(repo, luna.id)


def test_contrato_memoria_cancelar():
    _contrato_cancelar(RepositorioAdopcionesEnMemoria(), 1)


def _contrato_cancelar(repo, animal_id):
    ahora = datetime.now(UTC)

    def nueva():
        return Solicitud(None, animal_id, "lau@correo.co", "", EstadoSolicitud.PENDIENTE, ahora)
    primera = nueva()
    assert repo.crear_solicitud(primera)
    # Antes de #520 estos dos métodos no existían en PostgreSQL (quedaron dentro de otra función).
    assert repo.pedir_visita(primera.id, "coord@patitas.co", "Visita el sábado", ahora)
    assert repo.crear_solicitud(nueva()) is False  # con visita sigue abierta
    assert repo.cancelar(primera.id, "sin@correo.co", None, ahora) is False  # ajena
    assert repo.cancelar(primera.id, "lau@correo.co", MOTIVO, ahora) is True
    assert repo.cancelar(primera.id, "lau@correo.co", None, ahora) is False  # ya cerrada
    cancelada = repo.solicitud(primera.id)
    assert (cancelada.estado, cancelada.razon) == (EstadoSolicitud.CANCELADA, MOTIVO)
    assert repo.crear_solicitud(nueva()) is True  # vuelve a solicitar
    assert repo.devolver(primera.id, "coord@patitas.co", "No aplica", ahora) is False
