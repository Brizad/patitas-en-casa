"""Entidades del dominio (FPI-09): lenguaje ubicuo de Patitas en Casa."""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import UTC, date, datetime
from enum import StrEnum


class Especie(StrEnum):
    PERRO = "perro"
    GATO = "gato"


class Prioridad(StrEnum):
    """Escala de triaje (RF-02). Tiempos objetivo preliminares, a validar con veterinarios."""

    CRITICA = "critica"  # atención en 1 hora o menos
    ALTA = "alta"  # 6 horas o menos
    MEDIA = "media"  # 24 horas o menos
    BAJA = "baja"  # 72 horas o menos


class EstadoReporte(StrEnum):
    RECIBIDO = "recibido"
    CLASIFICADO = "clasificado"
    REQUIERE_REVISION = "requiere_revision"
    SIN_CLASIFICAR = "sin_clasificar"
    CONFIRMADO = "confirmado"
    DESCARTADO = "descartado"  # D-02 (#75): falso o duplicado; sale de la cola


# Estados en los que el veterinario ya decidió: el reporte no vuelve a la cola.
DECIDIDOS = frozenset({EstadoReporte.CONFIRMADO, EstadoReporte.DESCARTADO})


class MotivoDescarte(StrEnum):
    FALSO = "falso"
    DUPLICADO = "duplicado"
    # #496: caso atrasado (más de 72 h sin avanzar) que no se pudo verificar. El ciudadano lo
    # ve «Cerrado» con «No pudimos verificar el reporte».
    ARCHIVADO = "archivado"


class ReporteInvalido(ValueError):
    """El reporte no cumple RN-01. El mensaje es el que lee el ciudadano (la API responde 422)."""


class UbicacionSinPunto(ReporteInvalido):
    """#532: sin punto (GPS o pin) no hay reporte; la dirección es solo una referencia."""

    def __init__(self) -> None:
        super().__init__("Marca en el mapa dónde está o usa tu GPS.")


class FueraDeZona(ReporteInvalido):
    def __init__(self) -> None:
        super().__init__("Ese punto está fuera de nuestra zona de atención.")


class SinEvidencia(ReporteInvalido):
    def __init__(self) -> None:
        super().__init__("Adjunta al menos una foto o un video del animal.")


@dataclass(frozen=True)
class Area:
    """#539: recuadro de la zona de atención. Llega como parámetro: el dominio no lee config."""

    sur: float
    norte: float
    oeste: float
    este: float

    def contiene(self, latitud: float, longitud: float) -> bool:
        return self.sur <= latitud <= self.norte and self.oeste <= longitud <= self.este


@dataclass
class Ubicacion:
    latitud: float | None = None
    longitud: float | None = None
    direccion: str | None = None
    comuna: int | None = None  # HU-06: comuna de Cúcuta (1 a 10). #528: los nuevos la dejan vacía
    barrio: str | None = None  # #528: barrio elegido del autocompletado (OpenStreetMap), opcional

    def es_valida(self) -> bool:
        """La regla de antes de #532 (punto o dirección). La usa solo el piloto, que no guarda
        reportes; un reporte nuevo pasa además por validar_punto."""
        return self.tiene_punto() or bool(self.direccion and self.direccion.strip())

    def tiene_punto(self) -> bool:
        return self.latitud is not None and self.longitud is not None

    def validar_punto(self, area: Area) -> None:
        """#532 / #539 (RN-01): punto obligatorio y dentro del área. Se aplica al registrar, no
        al leer: los reportes viejos con solo dirección se siguen leyendo."""
        if not self.tiene_punto():
            raise UbicacionSinPunto()
        if not area.contiene(self.latitud, self.longitud):
            raise FueraDeZona()


ANIMALES_DETECTABLES = ("perro", "gato", "ninguno", "sin_analizar")


@dataclass(frozen=True)
class Deteccion:
    """#532: lo que vio el detector del teléfono (COCO-SSD) en la foto y el video. Es un aviso para
    el veterinario, no una regla: la decisión sigue siendo suya (RN-06)."""

    animal: str  # perro, gato, ninguno o sin_analizar
    confianza: float | None = None  # la máxima, de 0 a 1
    cajas: tuple[dict, ...] = ()  # recuadros de la foto: clase, score y x, y, w, h de 0 a 1
    video_visible: float | None = None  # % de cuadros con el animal (0 a 1)
    video_luz: float | None = None  # notas de calidad del video, de 0 a 1
    video_nitidez: float | None = None
    video_duracion: float | None = None


@dataclass
class Reporte:
    """Reporte de emergencia hecho por un ciudadano, sin cuenta (RF-01)."""

    codigo: str
    descripcion: str
    ubicacion: Ubicacion
    video_segundos: int | None = None
    estado: EstadoReporte = EstadoReporte.RECIBIDO
    prioridad: Prioridad | None = None
    confianza: float | None = None
    evidencias: list[str] = field(default_factory=list)
    creado_en: datetime = field(default_factory=lambda: datetime.now(UTC))
    version_modelo: str | None = None  # RF-20: quién sugirió; None en falla segura (RN-03)
    contacto_cifrado: str | None = None  # RF-18: opcional, autorizado y cifrado (RNF-08)
    deteccion: Deteccion | None = None  # #532: None en los reportes de antes


@dataclass
class Animal:
    """Animal ingresado al refugio con su ficha clínica mínima (RF-06)."""

    nombre: str
    especie: Especie
    estado_salud: str
    vacunado: bool = False
    esterilizado: bool = False
    id: int | None = None  # #75: lo asigna el repositorio al ingresar
    ingresado_en: datetime | None = None
    egresado_en: datetime | None = None  # RF-26: None mientras sigue en el refugio
    motivo_egreso: MotivoEgreso | None = None
    # RN-09 (#558): solo el veterinario. Concepto True = apto, False = no apto, None = sin
    # concepto; quién y cuándo lo dio. La esterilización puede estar programada (fecha).
    esterilizacion_programada: date | None = None
    concepto_apto: bool | None = None
    concepto_por: str | None = None
    concepto_en: datetime | None = None


class MotivoEgreso(StrEnum):
    """RF-26: por qué sale un animal del refugio."""

    ADOPCION = "adopcion"
    TRASLADO = "traslado"  # a otro refugio u hogar de paso
    FALLECIMIENTO = "fallecimiento"
    DEVUELTO = "devuelto"  # a su familia


class TipoNota(StrEnum):
    """Tipos de nota del historial clínico (RF-24)."""

    OBSERVACION = "observacion"
    TRATAMIENTO = "tratamiento"
    VACUNA = "vacuna"
    PROCEDIMIENTO = "procedimiento"


@dataclass
class NotaClinica:
    """Una entrada del historial clínico (RF-24): solo se agrega, nunca se edita."""

    animal_id: int
    autor: str  # correo del veterinario
    tipo: TipoNota
    texto: str
    registrada_en: datetime = field(default_factory=lambda: datetime.now(UTC))


@dataclass
class DecisionTriaje:
    """Confirmación o ajuste de la prioridad por un veterinario (HU-02, RN-06, RN-16).

    Queda en la bitácora: quién decidió, qué sugería el triaje y por qué se cambió.
    """

    codigo: str
    veterinario: str  # correo de la cuenta
    prioridad_sugerida: Prioridad
    prioridad_final: Prioridad
    justificacion: str | None = None
    decidido_en: datetime = field(default_factory=lambda: datetime.now(UTC))
    version_modelo: str | None = None  # RF-20, D-04: versión que hizo la sugerencia

    @property
    def ajustada(self) -> bool:
        return self.prioridad_final != self.prioridad_sugerida


@dataclass
class Descarte:
    """D-02: el veterinario descarta un reporte falso o duplicado, con justificación."""

    codigo: str
    veterinario: str  # correo de la cuenta
    motivo: MotivoDescarte
    justificacion: str
    duplicado_de: str | None = None
    descartado_en: datetime = field(default_factory=lambda: datetime.now(UTC))


class Rol(StrEnum):
    """Roles del personal con cuenta (DT-02). El ciudadano reporta sin cuenta (RF-01)."""

    VETERINARIO = "veterinario"
    COORDINADOR = "coordinador"
    RESCATISTA = "rescatista"  # HU-06: voluntario que atiende rescates en campo
    ADMINISTRADOR = "administrador"  # #67: refugios y cuentas (RF-14, RF-16)
    ADOPTANTE = "adoptante"  # #85 (RF-08): se registra solo; no es personal del refugio
    ALCALDIA = "alcaldia"  # #108 (RF-13): solo consulta indicadores anonimizados


class EstadoRescate(StrEnum):
    """Ciclo del rescate (HU-06, prototipo P-07 a P-09)."""

    EN_CAMINO = "en_camino"
    EN_SITIO = "en_sitio"
    ATENDIDO = "atendido"
    LIBERADO = "liberado"  # el rescatista lo soltó: vuelve a ofrecerse


class ResultadoRescate(StrEnum):
    TRASLADADO = "trasladado"  # trasladado a refugio
    ATENDIDO_EN_SITIO = "atendido_en_sitio"
    NO_ENCONTRADO = "no_encontrado"
    FALLECIDO = "fallecido"
    VETERINARIA = "veterinaria"  # #504: llevado a una veterinaria
    NO_RESCATADO = "no_rescatado"  # #504: no se pudo rescatar (con motivo)


class Encontrado(StrEnum):
    """#504: ¿el rescatista encontró al animal del reporte?"""

    SI = "si"
    NO_ESTABA = "no_estaba"
    OTRO_ANIMAL = "otro_animal"


class EstadoAnimal(StrEnum):
    """#504: cómo estaba el animal (puede ser más de uno)."""

    HERIDO = "herido"
    DESNUTRIDO = "desnutrido"
    ENFERMO = "enfermo"
    SANO = "sano"
    ASUSTADO_AGRESIVO = "asustado_agresivo"


@dataclass(frozen=True)
class InformeRescate:
    """#504: lo que reporta el rescatista en el sitio. Hora y rescatista los pone el servidor.
    El ciudadano nunca ve la nota ni las fotos: solo el resultado en lenguaje amable."""

    codigo: str
    rescatista: str
    encontrado: Encontrado
    estados: tuple[EstadoAnimal, ...]
    resultado: ResultadoRescate
    motivo: str | None
    nota: str | None
    creado_en: datetime


@dataclass(frozen=True)
class FotoEvidencia:
    """#504: foto de evidencia (del rescate o del reporte del ciudadano), guardada en la base."""

    id: int
    codigo: str
    origen: str  # "rescate" o "reporte"
    tipo: str  # MIME verificado por los primeros bytes
    creada_en: datetime


@dataclass
class Rescate:
    """Un rescatista atendiendo un reporte confirmado (RN-08: uno por rescate y por persona)."""

    codigo: str
    rescatista: str  # correo de la cuenta
    estado: EstadoRescate
    aceptado_en: datetime
    actualizado_en: datetime
    resultado: ResultadoRescate | None = None
    llegada_en: datetime | None = None  # cuando el rescatista pulsó «Llegué» (#221)


@dataclass(frozen=True)
class UbicacionRescatista:
    """#498: la ÚLTIMA posición del rescatista en camino (no un historial). Se borra al salir
    de «en camino». «simulada»: la mueve el recorrido de demostración."""

    codigo: str
    latitud: float
    longitud: float
    actualizada_en: datetime
    simulada: bool = False


@dataclass
class Usuario:
    correo: str
    nombre: str
    rol: Rol
    hash_contrasena: str = field(repr=False)  # Argon2id; nunca la contraseña
    activo: bool = True
    refugio_id: int | None = None  # #67 (RF-14): refugio donde trabaja; None = ninguno


@dataclass
class Refugio:
    nombre: str
    capacidad: int
    ocupados: int = 0
    id: int | None = None  # #67: None mientras no se ha guardado
    direccion: str = ""  # #108 (RF-14)

    def __post_init__(self) -> None:
        # BUG-04: invariante del refugio (DAD 7.2).
        if self.capacidad <= 0:
            raise ValueError("La capacidad del refugio debe ser mayor que cero.")
        if not 0 <= self.ocupados <= self.capacidad:
            raise ValueError("Los cupos ocupados deben estar entre 0 y la capacidad.")

    def tiene_cupo(self) -> bool:
        return self.ocupados < self.capacidad

    def porcentaje_ocupacion(self) -> float:
        return self.ocupados / self.capacidad

    def texto_ocupacion(self) -> str:
        return f"{self.ocupados}/{self.capacidad}"
