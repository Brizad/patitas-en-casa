"""Rutas del cambio de rol en modo demostración (#545).

Solo se montan con el modo demostración activo: apagado, ni siquiera existen (404). La lógica
vive en app/usuarios/cambio_de_rol.py; aquí solo se traduce a HTTP y se emite el token.
"""
from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request, status
from pydantic import BaseModel

from app.api.comun import Contexto
from app.dominio.modelos import Rol, Usuario
from app.usuarios.cambio_de_rol import (
    CambioNoDisponible,
    DemasiadosCambios,
    RolSinCuentaDemo,
    ServicioCambioDeRol,
)


class CambioRolEntrada(BaseModel):
    rol: Rol


def _como_si_no_existiera() -> HTTPException:
    # El mismo cuerpo que da FastAPI a una ruta que no existe: una cuenta real no se entera.
    return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not Found")


def crear_rutas_demo(ctx: Contexto, servicio: ServicioCambioDeRol) -> APIRouter:
    rutas = APIRouter(prefix="/demo")
    usuario_actual = ctx.usuario_actual

    @rutas.get("/roles")
    def roles_de_demo(usuario: Usuario = usuario_actual):
        try:
            cuentas = servicio.disponibles(usuario)
        except CambioNoDisponible as error:
            raise _como_si_no_existiera() from error
        return {"actual": usuario.rol.value,
                "cuentas": [{"rol": c.rol.value, "nombre": c.nombre, "correo": c.correo}
                            for c in cuentas]}

    @rutas.post("/cambiar-rol")
    def cambiar_rol(datos: CambioRolEntrada, peticion: Request,
                    usuario: Usuario = usuario_actual):
        """Devuelve un token igual al de POST /auth/token, de la cuenta de demo de ese rol."""
        try:
            destino = servicio.cambiar(usuario, datos.rol, ctx.ip_de(peticion))
        except CambioNoDisponible as error:
            raise _como_si_no_existiera() from error
        except DemasiadosCambios as error:
            raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                                detail=str(error),
                                headers={"Retry-After": str(error.espera)}) from error
        except RolSinCuentaDemo as error:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,
                                detail=str(error)) from error
        emisor = ctx.emisor_tokens
        # «bearer» es el tipo de token de OAuth2 (RFC 6750), no una contraseña.
        return {"access_token": emisor.emitir(destino), "token_type": "bearer",  # nosec B105
                "expira_en": emisor.minutos * 60,
                "cuenta": {"correo": destino.correo, "nombre": destino.nombre,
                           "rol": destino.rol.value}}

    return rutas
