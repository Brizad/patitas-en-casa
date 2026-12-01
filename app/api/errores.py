"""#540: si PostgreSQL no responde, la API dice 503 con Retry-After en vez de un 500 genérico.

Así el cliente sabe que el problema es pasajero: la PWA guarda el reporte y lo reintenta, y el
panel puede pedir que se intente de nuevo. Los demás errores (422, 409, 429...) no pasan por aquí.
"""
from __future__ import annotations

import logging

import psycopg
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from sqlalchemy.exc import OperationalError
from sqlalchemy.exc import TimeoutError as TiempoAgotadoDelPool

logger = logging.getLogger("app.api.main")

MENSAJE_BASE_CAIDA = ("El servicio no está disponible en este momento. "
                      "Intenta de nuevo en unos segundos.")
SEGUNDOS_PARA_REINTENTAR = 30

# SQLAlchemy envuelve el error de psycopg en OperationalError; psycopg.OperationalError cubre lo
# que llega sin envolver, y el TimeoutError del pool, cuando no queda conexión libre.
ERRORES_DE_CONEXION = (OperationalError, psycopg.OperationalError, TiempoAgotadoDelPool)


async def responder_base_caida(peticion: Request, error: Exception) -> JSONResponse:
    # Solo el método, la plantilla de la ruta y el tipo de error: nunca el cuerpo, los parámetros
    # ni el texto del error (puede traer el servidor, el usuario de la base o la consulta).
    ruta = peticion.scope.get("route")
    plantilla = getattr(ruta, "path", "ruta desconocida")
    logger.warning("Base de datos no disponible en %s %s (%s): respondo 503.",
                   peticion.method, plantilla, type(error).__name__)
    return JSONResponse({"detail": MENSAJE_BASE_CAIDA}, status_code=503,
                        headers={"Retry-After": str(SEGUNDOS_PARA_REINTENTAR)})


def instalar_manejador_base_caida(app: FastAPI) -> None:
    for error in ERRORES_DE_CONEXION:
        app.add_exception_handler(error, responder_base_caida)
