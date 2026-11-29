"""Entidades de la adopción (fase 3, #85): perfil (RF-08) y publicación (RF-25)."""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import UTC, datetime
from enum import StrEnum


class Vivienda(StrEnum):
    CASA = "casa"
    APARTAMENTO = "apartamento"
    FINCA = "finca"


@dataclass
class PerfilAdoptante:
    """RF-08. Solo lo necesario para decidir y recomendar (RNF-08, Ley 1581: datos mínimos).

    No se piden edad, género, estrato, religión ni etnia: no sirven para decidir si un animal
    estará bien cuidado y son atributos protegidos (RNF-16).
    """

    correo: str
    vivienda: Vivienda
    tiene_patio: bool
    hay_ninos: bool
    otros_animales: bool
    horas_solo_al_dia: int  # horas que el animal pasaría sin nadie en casa
    experiencia: bool  # ya cuidó perros o gatos
    acepta_seguimiento: bool  # RF-10: visitas o llamadas a los 30, 90 y 180 días
    actualizado_en: datetime = field(default_factory=lambda: datetime.now(UTC))

    def habilitado(self) -> bool:
        """RN-10: solo solicita quien acepta el seguimiento posterior."""
        return self.acepta_seguimiento


class Tamano(StrEnum):
    PEQUENO = "pequeno"
    MEDIANO = "mediano"
    GRANDE = "grande"


class Energia(StrEnum):
    BAJA = "baja"
    MEDIA = "media"
    ALTA = "alta"


class EstadoPublicacion(StrEnum):
    DISPONIBLE = "disponible"
    ADOPTADO = "adoptado"
    RETIRADA = "retirada"  # #450: el coordinador la saca del catálogo sin borrar nada


@dataclass
class Publicacion:
    """RF-25: un animal del refugio ofrecido en adopción, con lo que necesita su nuevo hogar.

    nombre y especie se leen de la ficha del animal (no se escriben dos veces).
    """

    animal_id: int
    descripcion: str
    tamano: Tamano
    energia: Energia
    edad_meses: int
    apto_ninos: bool
    apto_otros_animales: bool
    necesita_patio: bool
    nombre: str = ""
    especie: str = ""
    estado: EstadoPublicacion = EstadoPublicacion.DISPONIBLE
    publicado_en: datetime = field(default_factory=lambda: datetime.now(UTC))
    # #422: cómo es el animal, para la ficha «Elige a tu compañero». Todo opcional y solo para
    # mostrar: la compatibilidad (RF-09) sigue usando `energia` (baja/media/alta), no estos.
    carino: int | None = None  # 0 a 100
    energia_nivel: int | None = None
    juego: int | None = None
    calma: int | None = None
    etiquetas: list[str] = field(default_factory=list)  # hasta 3
    peso_kg: float | None = None  # hoy
    peso_adulto_kg: float | None = None  # estimado de adulto
    # #508: perfil de adopción (app/adopciones/perfil.py). Habilidades de un catálogo fijo y
    # salud para la adopción, que solo edita el veterinario: True, False o None (sin dato).
    habilidades: list[str] = field(default_factory=list)
    vacunas: bool | None = None
    esterilizado: bool | None = None
    desparasitado: bool | None = None


# Lo que el coordinador puede corregir de una publicación disponible (#422). Nombre y especie
# vienen de la ficha del animal; estado y fecha, del flujo de adopción.
CAMPOS_EDITABLES = ("descripcion", "tamano", "energia", "edad_meses", "apto_ninos",
                    "apto_otros_animales", "necesita_patio", "carino", "energia_nivel", "juego",
                    "calma", "etiquetas", "peso_kg", "peso_adulto_kg", "habilidades", "vacunas",
                    "esterilizado", "desparasitado")


class EstadoSolicitud(StrEnum):
    PENDIENTE = "pendiente"
    VISITA = "visita"  # RF-27 (#113): el refugio pidió una visita previa antes de decidir
    APROBADA = "aprobada"
    RECHAZADA = "rechazada"
    DEVUELTA = "devuelta"  # RF-10, RN-13 (#113): el animal volvió al refugio
    CANCELADA = "cancelada"  # #520: el adoptante la retiró mientras seguía abierta


# #520: al aprobar una, las demás abiertas del animal se cierran con este motivo. Es el único
# motivo de rechazo que ve el adoptante (los que escribe el coordinador no se le muestran).
RAZON_OTRA_APROBADA = "Se aprobó otra solicitud para este animal."
MAX_MOTIVO_CANCELACION = 300


# Se pueden aprobar o rechazar (la visita previa todavía no es una decisión final).
ABIERTAS = frozenset({EstadoSolicitud.PENDIENTE, EstadoSolicitud.VISITA})


@dataclass
class Solicitud:
    """RF-27: un adoptante pide adoptar un animal publicado; el refugio decide."""

    id: int | None
    animal_id: int
    adoptante: str  # correo de la cuenta
    mensaje: str
    estado: EstadoSolicitud
    creada_en: datetime
    decidida_por: str | None = None  # correo del coordinador
    decidida_en: datetime | None = None
    razon: str | None = None  # obligatoria al rechazar


DIAS_SEGUIMIENTO = (30, 90, 180)  # RF-10


@dataclass
class Seguimiento:
    """RF-10: visita o llamada después de la adopción."""

    id: int | None
    solicitud_id: int
    dia: int  # 30, 90 o 180
    programado_para: datetime
    realizado_en: datetime | None = None
    nota: str | None = None
    registrado_por: str | None = None
