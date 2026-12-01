"""#539: la regla de #532 (punto en la zona y foto o video) vive en el dominio y en el servicio,
no solo en la ruta. Estas pruebas no usan HTTP: si otro canal llamara a ServicioReportes, la regla
se cumple igual."""
import pytest

from app import config
from app.dominio.modelos import (
    Area,
    FueraDeZona,
    Prioridad,
    Reporte,
    SinEvidencia,
    Ubicacion,
    UbicacionSinPunto,
)
from app.reportes.repositorio import RepositorioEnMemoria
from app.reportes.servicio import ReporteInvalido, ServicioReportes
from app.triaje.clasificador import Resultado
from app.triaje.servicio import ServicioTriaje

TEXTO = "Perro atropellado frente al parque, no se puede parar"
ZONA = Area(**config.AREA_ATENCION)
CUCUTA = Ubicacion(7.8939, -72.5078)
BOGOTA = Ubicacion(4.711, -74.072)


def servicio(repositorio=None):
    triaje = ServicioTriaje(clasificador=lambda _t: Resultado(Prioridad.CRITICA, 0.8, ["stub"]))
    return ServicioReportes(repositorio or RepositorioEnMemoria(), triaje)


def test_la_ubicacion_exige_un_punto_dentro_del_area_que_recibe():
    with pytest.raises(UbicacionSinPunto):
        Ubicacion(direccion="Calle 10").validar_punto(ZONA)
    with pytest.raises(UbicacionSinPunto):
        Ubicacion(latitud=7.89).validar_punto(ZONA)
    with pytest.raises(FueraDeZona):
        BOGOTA.validar_punto(ZONA)
    CUCUTA.validar_punto(ZONA)  # no lanza
    BOGOTA.validar_punto(Area(sur=4.0, norte=5.0, oeste=-75.0, este=-74.0))  # el área manda


def test_los_bordes_del_area_valen():
    Ubicacion(ZONA.sur, ZONA.este).validar_punto(ZONA)
    Ubicacion(ZONA.norte, ZONA.oeste).validar_punto(ZONA)


@pytest.mark.parametrize(("ubicacion", "error", "mensaje"), [
    (Ubicacion(direccion="Calle 10"), UbicacionSinPunto,
     "Marca en el mapa dónde está o usa tu GPS."),
    (BOGOTA, FueraDeZona, "Ese punto está fuera de nuestra zona de atención."),
])
def test_el_servicio_sin_http_rechaza_sin_punto_y_fuera_de_zona(ubicacion, error, mensaje):
    repositorio = RepositorioEnMemoria()
    s = servicio(repositorio)
    with pytest.raises(error, match=mensaje):
        s.registrar(TEXTO, ubicacion, con_foto=True)
    with pytest.raises(error, match=mensaje):
        s.registrar_una_vez("clave-de-otro-canal-01", TEXTO, ubicacion, con_foto=True)
    assert repositorio.buscar_por_clave("clave-de-otro-canal-01") is None  # nada se guardó


def test_el_servicio_sin_http_exige_foto_o_video():
    s = servicio()
    with pytest.raises(SinEvidencia, match="Adjunta al menos una foto o un video del animal."):
        s.registrar(TEXTO, CUCUTA)
    assert s.registrar(TEXTO, CUCUTA, con_foto=True).codigo
    assert s.registrar(TEXTO, CUCUTA, video_segundos=20, video_mb=4).codigo


def test_los_errores_con_nombre_siguen_siendo_reporte_invalido():
    """Así la ruta los traduce a 422 como a cualquier otro reporte inválido."""
    for error in (UbicacionSinPunto, FueraDeZona, SinEvidencia):
        assert issubclass(error, ReporteInvalido)


def test_un_reporte_viejo_con_solo_direccion_se_sigue_leyendo():
    """La regla se aplica al registrar, no al leer: lo guardado antes de #532 sigue igual."""
    repositorio = RepositorioEnMemoria()
    repositorio.guardar(Reporte("VIEJ0001", TEXTO, Ubicacion(direccion="Calle 10", comuna=6)))
    viejo = repositorio.buscar("VIEJ0001")
    assert viejo.ubicacion.direccion == "Calle 10" and not viejo.ubicacion.tiene_punto()
