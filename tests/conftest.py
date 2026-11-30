"""Fixtures compartidas: base de datos de pruebas en PostgreSQL (DT-01).

Sin PostgreSQL configurado, las pruebas que lo usan se omiten. Con
PATITAS_EXIGIR_POSTGRES=1 (lo usa el CI) fallan, para que nunca se omitan en silencio.
"""
import os

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.exc import OperationalError

from app.ajustes import ConfiguracionIncompleta, cargar_ajustes
from app.bd.migraciones import aplicar_migraciones


def _sin_postgres(motivo: str):
    if os.environ.get("PATITAS_EXIGIR_POSTGRES") == "1":
        pytest.fail(f"PostgreSQL es obligatorio en este entorno: {motivo}")
    pytest.skip(f"PostgreSQL no disponible: {motivo}")


@pytest.fixture(scope="session")
def motor_pruebas():
    try:
        ajustes = cargar_ajustes()
    except ConfiguracionIncompleta as error:
        _sin_postgres(str(error))
    if ajustes.db_pruebas == ajustes.db:
        pytest.fail("POSTGRES_DB_PRUEBAS no puede ser la base de la aplicación: "
                    "las pruebas borran datos.")
    motor = create_engine(ajustes.url(pruebas=True))
    try:
        with motor.connect():
            pass
    except OperationalError as error:
        motor.dispose()
        _sin_postgres(str(error.orig).strip())
    aplicar_migraciones(motor)
    yield motor
    motor.dispose()


REFUGIO_DEMO = ("Refugio demo Cúcuta", 40)
# Todas las tablas con datos; una tabla nueva se agrega aquí.
TABLAS = ("piloto", "videos_trozos", "analisis_video", "fotos_animales", "bitacora", "seguimientos",
          "solicitudes", "publicaciones", "perfiles_adoptante", "historial_clinico", "descartes",
          "avisos", "ubicaciones_rescate", "fotos_evidencia", "informes_rescate",
          "escalamientos", "rescates", "rescatistas", "decisiones_triaje", "reportes", "animales",
          "refugios", "usuarios", "intentos_fallidos")


@pytest.fixture
def bd_limpia(motor_pruebas):
    """Cada prueba empieza con las tablas vacías y solo el refugio demo (0/40)."""
    with motor_pruebas.begin() as conexion:
        conexion.execute(text(f"TRUNCATE TABLE {', '.join(TABLAS)} RESTART IDENTITY"))
        conexion.execute(text("INSERT INTO refugios (nombre, capacidad) VALUES (:n, :c)"),
                         {"n": REFUGIO_DEMO[0], "c": REFUGIO_DEMO[1]})
    return motor_pruebas


def preparar_refugio(motor, capacidad: int, ocupados: int) -> None:
    """Ajusta el refugio demo (id 1) para una prueba."""
    with motor.begin() as conexion:
        conexion.execute(text("UPDATE refugios SET capacidad = :c, ocupados = :o WHERE id = 1"),
                         {"c": capacidad, "o": ocupados})


# --- #532: lo que la PWA siempre manda en un reporte -----------------------------------------
# Desde #532 el servidor exige un punto dentro de la zona de atención y una foto o un video, y
# limita a 3 reportes por hora por teléfono. Las pruebas escritas antes crean reportes solo con
# la descripción (y a veces una dirección) para probar otra cosa: este ayudante les completa SOLO
# lo que falta, como lo haría la PWA (un punto en Cúcuta, «con foto» y un teléfono distinto por
# envío). Las pruebas de esas reglas usan @pytest.mark.reporte_tal_cual y mandan el cuerpo exacto.
PUNTO_CUCUTA = {"latitud": 7.8939, "longitud": -72.5078}


@pytest.fixture(autouse=True)
def reporte_como_la_pwa(request, monkeypatch):
    if request.node.get_closest_marker("reporte_tal_cual"):
        return
    from uuid import uuid4

    from starlette.testclient import TestClient

    original = TestClient.post

    def post(self, url, *args, **kwargs):
        datos = kwargs.get("json")
        if url == "/reportes" and isinstance(datos, dict):
            evidencia = {} if "video_segundos" in datos else {"con_foto": True}
            kwargs["json"] = {**PUNTO_CUCUTA, **evidencia, **datos}
            kwargs["headers"] = {"X-Dispositivo": uuid4().hex, **(kwargs.get("headers") or {})}
        return original(self, url, *args, **kwargs)

    monkeypatch.setattr(TestClient, "post", post)
