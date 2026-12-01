"""Caso de uso: registrar un reporte de emergencia sin cuenta (RF-01, HU-01)."""
from __future__ import annotations

import secrets
import string

from app import config
from app.dominio.modelos import (  # ReporteInvalido vive en el dominio (#539); se reexporta aquí
    Area,
    Reporte,
    ReporteInvalido,
    SinEvidencia,
    Ubicacion,
)
from app.reportes.descripcion import MENSAJE as MENSAJE_SIN_SENTIDO
from app.reportes.descripcion import descripcion_con_sentido
from app.reportes.repositorio import RepositorioReportes
from app.triaje.servicio import ServicioTriaje

ALFABETO = string.ascii_uppercase + string.digits
LONGITUD_CODIGO = 8
MIN_CARACTERES_DESCRIPCION = 20


def generar_codigo() -> str:
    return "".join(secrets.choice(ALFABETO) for _ in range(LONGITUD_CODIGO))


class ServicioReportes:
    def __init__(self, repositorio: RepositorioReportes, triaje: ServicioTriaje,
                 area: Area | None = None) -> None:
        self._repositorio = repositorio
        self._triaje = triaje
        self._area = area or Area(**config.AREA_ATENCION)  # #539: la zona llega al dominio

    def validar_punto_y_evidencia(self, ubicacion: Ubicacion, con_foto: bool,
                                  video_segundos: int | None) -> None:
        """#532 / #539 (RN-01): punto (GPS o pin) dentro de la zona y al menos una foto o un
        video. Lanza UbicacionSinPunto, FueraDeZona o SinEvidencia; la ruta solo los traduce."""
        ubicacion.validar_punto(self._area)
        if not con_foto and video_segundos is None:
            raise SinEvidencia()

    def registrar(self, descripcion: str, ubicacion: Ubicacion,
                  video_segundos: int | None = None, video_mb: float | None = None, *,
                  con_foto: bool = False) -> Reporte:
        self.validar_punto_y_evidencia(ubicacion, con_foto, video_segundos)
        reporte = self._nuevo(descripcion, ubicacion, video_segundos, video_mb)
        self._repositorio.guardar(reporte)
        return reporte

    def registrar_una_vez(self, clave: str, descripcion: str, ubicacion: Ubicacion,
                          video_segundos: int | None = None,
                          video_mb: float | None = None, *,
                          con_foto: bool = False) -> tuple[Reporte, bool]:
        """RF-12 (#61): la PWA reenvía con la misma clave el reporte guardado sin señal.
        Devuelve el reporte y si es nuevo; con una clave ya usada devuelve el primero, sin
        volver a clasificarlo ni compararlo con los datos nuevos."""
        self.validar_punto_y_evidencia(ubicacion, con_foto, video_segundos)
        self.validar(descripcion, ubicacion, video_segundos, video_mb)
        anterior = self._repositorio.buscar_por_clave(clave)
        if anterior is not None:
            return anterior, False
        reporte = self._nuevo(descripcion, ubicacion, video_segundos, video_mb)
        guardado = self._repositorio.guardar_con_clave(reporte, clave)
        return guardado, guardado.codigo == reporte.codigo

    def _nuevo(self, descripcion, ubicacion, video_segundos, video_mb) -> Reporte:
        self.validar(descripcion, ubicacion, video_segundos, video_mb)
        codigo = generar_codigo()
        while self._repositorio.buscar(codigo) is not None:
            codigo = generar_codigo()
        reporte = Reporte(codigo=codigo, descripcion=descripcion.strip(),
                          ubicacion=ubicacion, video_segundos=video_segundos)
        self._triaje.evaluar(reporte)
        return reporte

    @staticmethod
    def validar(descripcion, ubicacion, video_segundos, video_mb) -> None:
        if len(descripcion.strip()) < MIN_CARACTERES_DESCRIPCION:
            raise ReporteInvalido("La descripción debe tener al menos 20 caracteres.")
        if not descripcion_con_sentido(descripcion):
            raise ReporteInvalido(MENSAJE_SIN_SENTIDO)
        if not ubicacion.es_valida():
            raise ReporteInvalido("Comparte tu ubicación o escribe una dirección.")
        if video_segundos is not None and video_segundos > config.VIDEO_MAX_SEGUNDOS:
            raise ReporteInvalido("El video debe durar máximo 60 segundos.")
        if video_mb is not None and video_mb > config.VIDEO_MAX_MB:
            raise ReporteInvalido("El video debe pesar máximo 50 MB.")
