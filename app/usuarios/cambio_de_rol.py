"""Cambio de rol en modo demostración (#545).

El día de la sustentación se entra una sola vez y se salta entre las cuentas de demostración
de cada rol (las que crea app/demo.py) sin escribir contraseñas. Reglas:

1. Solo con el modo demostración activo (si no, las rutas ni siquiera existen: 404).
2. Solo desde una sesión de una de las cuentas fijas de app/demo.py (CUENTAS, correo exacto,
   #551); cualquier otra recibe lo mismo que si la ruta no existiera, aunque sea administrador
   o su correo termine en @demo.patitas.co.
3. Solo entrega cuentas de demostración que ya existen y están activas, con el rol que
   tienen: nunca crea cuentas, nunca cambia roles, nunca entrega una cuenta real.
4. No hay «súper cuenta»: quien llama recibe la cuenta de ese rol y la ruta le emite un
   token normal, con los permisos normales de ese rol.
5. Cada cambio queda en la bitácora.
6. Máximo CAMBIOS_DEMO_POR_IP cambios por IP en la ventana del límite de intentos.

Sin FastAPI ni base de datos: se prueba en memoria (tests/test_arquitectura.py).
"""
from __future__ import annotations

from dataclasses import dataclass

from app.bitacora.repositorio import Evento, RepositorioBitacora
from app.demo import CUENTAS, correo, es_cuenta_demo
from app.dominio.modelos import Rol, Usuario
from app.usuarios.intentos import LimiteIntentos
from app.usuarios.repositorio import RepositorioUsuarios


class CambioNoDisponible(Exception):
    """Quien llama no es una cuenta de demostración: se responde como si no existiera."""


class RolSinCuentaDemo(Exception):
    pass


class DemasiadosCambios(Exception):
    def __init__(self, espera: int) -> None:
        super().__init__(f"Demasiados cambios de rol. Intenta de nuevo en {espera} segundos.")
        self.espera = espera


@dataclass(frozen=True)
class CuentaDemo:
    rol: Rol
    nombre: str
    correo: str


def clave_cambio_demo(ip: str) -> str:
    return f"demo_rol:{ip}"


class ServicioCambioDeRol:
    def __init__(self, usuarios: RepositorioUsuarios, bitacora: RepositorioBitacora,
                 limite: LimiteIntentos) -> None:
        self._usuarios = usuarios
        self._bitacora = bitacora
        self._limite = limite

    def disponibles(self, quien: Usuario) -> list[CuentaDemo]:
        """Las cuentas de demostración a las que se puede saltar (la actual incluida)."""
        _exigir_demo(quien)
        return [CuentaDemo(u.rol, u.nombre, u.correo)
                for u in (self._cuenta_de(rol) for _, _, rol in CUENTAS) if u is not None]

    def cambiar(self, quien: Usuario, rol: Rol, ip: str) -> Usuario:
        """La cuenta de demostración de ese rol; la ruta le emite su token normal."""
        _exigir_demo(quien)
        clave = clave_cambio_demo(ip)
        espera = self._limite.segundos_de_bloqueo([clave])
        if espera:
            raise DemasiadosCambios(espera)
        self._limite.registrar_fallo([clave])  # cada intento cuenta, salga bien o no
        destino = self._cuenta_de(rol)
        if destino is None:
            raise RolSinCuentaDemo(f"El rol «{rol.value}» no tiene cuenta de demostración activa.")
        self._bitacora.registrar(Evento(
            quien.correo,
            f"cambio de rol de demostración: de {quien.correo} a {destino.correo}",
            {"rol": rol.value}, 200))
        return destino

    def _cuenta_de(self, rol: Rol) -> Usuario | None:
        """Solo las cuentas fijas de app/demo.py, si existen, están activas y tienen ese rol."""
        for usuario, _, rol_demo in CUENTAS:
            if rol_demo != rol:
                continue
            cuenta = self._usuarios.buscar_por_correo(correo(usuario))
            if (cuenta is not None and cuenta.activo and cuenta.rol == rol
                    and es_cuenta_demo(cuenta.correo)):
                return cuenta
        return None


def _exigir_demo(quien: Usuario) -> None:
    if not es_cuenta_demo(quien.correo):
        raise CambioNoDisponible
