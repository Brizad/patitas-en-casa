"""Tablas de PostgreSQL (DT-01). Cada cambio aquí necesita una migración en migraciones/."""
from __future__ import annotations

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Column,
    Date,
    DateTime,
    Double,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    MetaData,
    Numeric,
    SmallInteger,
    String,
    Table,
    Text,
    UniqueConstraint,
    false,
    func,
    text,
    true,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB

from app.adopciones.modelos import (
    Energia,
    EstadoPublicacion,
    EstadoSolicitud,
    Tamano,
    Vivienda,
)
from app.avisos.modelos import EstadoAviso
from app.dominio.modelos import (
    Encontrado,
    Especie,
    EstadoReporte,
    EstadoRescate,
    MotivoDescarte,
    MotivoEgreso,
    Prioridad,
    ResultadoRescate,
    Rol,
    TipoNota,
)


def _valores(enum) -> str:
    return ", ".join(f"'{miembro.value}'" for miembro in enum)


metadata = MetaData()

reportes = Table(
    "reportes",
    metadata,
    Column("codigo", String(8), primary_key=True),
    Column("descripcion", Text, nullable=False),
    Column("latitud", Double),
    Column("longitud", Double),
    Column("direccion", Text),
    Column("video_segundos", Integer),
    Column("estado", String(20), nullable=False),
    Column("prioridad", String(10)),
    Column("confianza", Double),
    Column("evidencias", JSONB, nullable=False, server_default=text("'[]'::jsonb")),
    Column("creado_en", DateTime(timezone=True), nullable=False),
    Column("comuna", SmallInteger),  # HU-06: comuna de Cúcuta, opcional
    # RF-12 (#61): clave que genera la PWA; el reenvío con la misma clave no duplica.
    Column("clave_idempotencia", String(64), unique=True),
    Column("version_modelo", String(40)),  # RF-20 (#75)
    Column("contacto_cifrado", Text),  # RF-18 (#111): AES-256-GCM, nunca en claro
    Column("barrio", Text),  # #528: barrio del autocompletado; la comuna queda vacía en los nuevos
    # #532: lo que vio el detector del teléfono (NULL en los reportes de antes).
    Column("animal_detectado", String(12)),
    Column("animal_confianza", Double),
    Column("foto_cajas", JSONB),
    Column("video_visible", Double),
    Column("video_luz", Double),
    Column("video_nitidez", Double),
    Column("video_duracion", Double),
    CheckConstraint("animal_detectado IN ('perro', 'gato', 'ninguno', 'sin_analizar')",
                    name="ck_reportes_animal_detectado"),
    CheckConstraint(f"estado IN ({_valores(EstadoReporte)})", name="ck_reportes_estado"),
    CheckConstraint("comuna BETWEEN 1 AND 10", name="ck_reportes_comuna"),
    CheckConstraint(f"prioridad IN ({_valores(Prioridad)})", name="ck_reportes_prioridad"),
    CheckConstraint("confianza BETWEEN 0 AND 1", name="ck_reportes_confianza"),
    CheckConstraint("video_segundos >= 0", name="ck_reportes_video"),
    # RN-01: GPS completo o dirección escrita.
    CheckConstraint(
        "(latitud IS NOT NULL AND longitud IS NOT NULL) OR direccion IS NOT NULL",
        name="ck_reportes_ubicacion",
    ),
    # RN-01 (migración 0035): 20 caracteres o más sin contar los espacios de los extremos; el
    # mismo mínimo que ServicioReportes (MIN_CARACTERES_DESCRIPCION).
    CheckConstraint("char_length(btrim(descripcion, E' \\t\\n\\r')) >= 20",
                    name="ck_reportes_descripcion"),
)
# A-03 (#239): la cola filtra por estado y los duplicados por fecha de creación.
Index("ix_reportes_estado", reportes.c.estado)
Index("ix_reportes_creado_en", reportes.c.creado_en)

# DT-05: la ocupación vive en la base; el cupo se toma con un UPDATE condicional (RN-04).
refugios = Table(
    "refugios",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("nombre", Text, nullable=False),
    Column("capacidad", Integer, nullable=False),
    Column("ocupados", Integer, nullable=False, server_default=text("0")),
    Column("direccion", Text),  # #108 (RF-14)
    CheckConstraint("capacidad > 0", name="ck_refugios_capacidad"),
    CheckConstraint("ocupados BETWEEN 0 AND capacidad", name="ck_refugios_ocupados"),
)

animales = Table(
    "animales",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("refugio_id", Integer, ForeignKey("refugios.id"), nullable=False),
    Column("nombre", Text, nullable=False),
    Column("especie", String(10), nullable=False),
    Column("estado_salud", Text, nullable=False),
    Column("vacunado", Boolean, nullable=False, server_default=false()),
    Column("esterilizado", Boolean, nullable=False, server_default=false()),
    Column("ingresado_en", DateTime(timezone=True), nullable=False, server_default=func.now()),
    # RF-26 (#75): fecha y motivo del egreso, juntos o ninguno.
    Column("egresado_en", DateTime(timezone=True)),
    Column("motivo_egreso", String(15)),
    # RN-09 (#558, migración 0045): requisitos de salud para la adopción, solo del veterinario.
    Column("esterilizacion_programada", Date),
    Column("concepto_apto", Boolean),
    Column("concepto_por", Text),
    Column("concepto_en", DateTime(timezone=True)),
    CheckConstraint(f"especie IN ({_valores(Especie)})", name="ck_animales_especie"),
    CheckConstraint(f"motivo_egreso IN ({_valores(MotivoEgreso)})",
                    name="ck_animales_motivo_egreso"),
    CheckConstraint("(egresado_en IS NULL) = (motivo_egreso IS NULL)",
                    name="ck_animales_egreso_completo"),
    CheckConstraint("(concepto_apto IS NULL) = (concepto_en IS NULL)",
                    name="ck_animales_concepto_completo"),
)

# RF-24 (#75): historial clínico; las notas solo se insertan.
historial_clinico = Table(
    "historial_clinico",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("animal_id", Integer, ForeignKey("animales.id"), nullable=False),
    Column("autor", Text, nullable=False),
    Column("tipo", String(15), nullable=False),
    Column("texto", Text, nullable=False),
    Column("registrada_en", DateTime(timezone=True), nullable=False),
    CheckConstraint(f"tipo IN ({_valores(TipoNota)})", name="ck_historial_tipo"),
    CheckConstraint("btrim(texto) <> ''", name="ck_historial_texto"),
    Index("ix_historial_clinico_animal", "animal_id"),
)

# DT-02: cuentas del personal. Solo se guarda el hash Argon2id de la contraseña.
usuarios = Table(
    "usuarios",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("correo", Text, nullable=False),
    Column("nombre", Text, nullable=False),
    Column("rol", String(20), nullable=False),
    Column("hash_contrasena", Text, nullable=False),
    Column("activo", Boolean, nullable=False, server_default=true()),
    Column("creado_en", DateTime(timezone=True), nullable=False, server_default=func.now()),
    Column("refugio_id", Integer, ForeignKey("refugios.id")),  # #67 (RF-14)
    UniqueConstraint("correo", name="uq_usuarios_correo"),
    CheckConstraint("correo = lower(correo)", name="ck_usuarios_correo_minusculas"),
    CheckConstraint(f"rol IN ({_valores(Rol)})", name="ck_usuarios_rol"),
)

# RF-08 (#85): perfil del adoptante, uno por cuenta. Datos mínimos (RNF-08, RNF-16).
# #149 (RNF-08): con PATITAS_CLAVE_DATOS el perfil va entero en datos_cifrados (AES-256-GCM)
# y las columnas en claro quedan vacías (migración 0026).
perfiles_adoptante = Table(
    "perfiles_adoptante",
    metadata,
    Column("correo", Text, ForeignKey("usuarios.correo"), primary_key=True),
    Column("vivienda", String(12)),
    Column("tiene_patio", Boolean),
    Column("hay_ninos", Boolean),
    Column("otros_animales", Boolean),
    Column("horas_solo_al_dia", SmallInteger),
    Column("experiencia", Boolean),
    Column("acepta_seguimiento", Boolean),
    Column("actualizado_en", DateTime(timezone=True), nullable=False),
    Column("datos_cifrados", Text),
    CheckConstraint(f"vivienda IN ({_valores(Vivienda)})", name="ck_perfiles_vivienda"),
    CheckConstraint("horas_solo_al_dia BETWEEN 0 AND 24", name="ck_perfiles_horas"),
    CheckConstraint(
        "datos_cifrados IS NOT NULL OR (vivienda IS NOT NULL AND tiene_patio IS NOT NULL "
        "AND hay_ninos IS NOT NULL AND otros_animales IS NOT NULL "
        "AND horas_solo_al_dia IS NOT NULL AND experiencia IS NOT NULL "
        "AND acepta_seguimiento IS NOT NULL)", name="ck_perfiles_claro_o_cifrado"),
)

# RF-25 (#85): animales publicados para adopción; una publicación por animal.
NIVELES_PUBLICACION = ("carino", "energia_nivel", "juego", "calma")
SALUD_PUBLICACION = ("vacunas", "esterilizado", "desparasitado")
publicaciones = Table(
    "publicaciones",
    metadata,
    Column("animal_id", Integer, ForeignKey("animales.id"), primary_key=True),
    Column("descripcion", Text, nullable=False),
    Column("tamano", String(10), nullable=False),
    Column("energia", String(10), nullable=False),
    Column("edad_meses", SmallInteger, nullable=False),
    Column("apto_ninos", Boolean, nullable=False),
    Column("apto_otros_animales", Boolean, nullable=False),
    Column("necesita_patio", Boolean, nullable=False),
    Column("estado", String(12), nullable=False),
    Column("publicado_en", DateTime(timezone=True), nullable=False),
    CheckConstraint(f"tamano IN ({_valores(Tamano)})", name="ck_publicaciones_tamano"),
    CheckConstraint(f"energia IN ({_valores(Energia)})", name="ck_publicaciones_energia"),
    CheckConstraint(f"estado IN ({_valores(EstadoPublicacion)})",
                    name="ck_publicaciones_estado"),
    CheckConstraint("edad_meses BETWEEN 0 AND 360", name="ck_publicaciones_edad"),
    # #422 (0036): ficha «Elige a tu compañero», todo opcional.
    *(Column(n, SmallInteger) for n in NIVELES_PUBLICACION),
    Column("etiquetas", ARRAY(String(20))),
    Column("peso_kg", Numeric(5, 2)),
    Column("peso_adulto_kg", Numeric(5, 2)),
    *(CheckConstraint(f"{n} BETWEEN 0 AND 100", name=f"ck_publicaciones_{n}")
      for n in NIVELES_PUBLICACION),
    CheckConstraint("cardinality(etiquetas) <= 3", name="ck_publicaciones_etiquetas"),
    CheckConstraint("peso_kg > 0 AND peso_kg <= 150", name="ck_publicaciones_peso"),
    CheckConstraint("peso_adulto_kg > 0 AND peso_adulto_kg <= 150",
                    name="ck_publicaciones_peso_adulto"),
    # #508 (0041): perfil de adopción. Habilidades del catálogo fijo y salud (NULL = sin dato).
    Column("habilidades", ARRAY(String(30))),
    *(Column(n, Boolean) for n in SALUD_PUBLICACION),
    CheckConstraint("cardinality(habilidades) <= 8", name="ck_publicaciones_habilidades"),
)

# RF-27 (#85): solicitudes de adopción.
solicitudes = Table(
    "solicitudes",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("animal_id", Integer, ForeignKey("publicaciones.animal_id"), nullable=False),
    Column("adoptante", Text, ForeignKey("usuarios.correo"), nullable=False),
    Column("mensaje", Text, nullable=False, server_default=""),
    Column("estado", String(10), nullable=False),
    Column("creada_en", DateTime(timezone=True), nullable=False),
    Column("decidida_por", Text),
    Column("decidida_en", DateTime(timezone=True)),
    Column("razon", Text),
    CheckConstraint(f"estado IN ({_valores(EstadoSolicitud)})", name="ck_solicitudes_estado"),
)
Index("uq_solicitudes_pendiente", solicitudes.c.animal_id, solicitudes.c.adoptante,
      unique=True, postgresql_where=text("estado = 'pendiente'"))
# RN-11: una sola adopción aprobada por animal, también con dos coordinadores a la vez.
Index("uq_solicitudes_aprobada", solicitudes.c.animal_id, unique=True,
      postgresql_where=text("estado = 'aprobada'"))

# RF-10 (#85): seguimientos a los 30, 90 y 180 días de la adopción.
seguimientos = Table(
    "seguimientos",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("solicitud_id", Integer, ForeignKey("solicitudes.id"), nullable=False),
    Column("dia", SmallInteger, nullable=False),
    Column("programado_para", DateTime(timezone=True), nullable=False),
    Column("realizado_en", DateTime(timezone=True)),
    Column("nota", Text),
    Column("registrado_por", Text),
    CheckConstraint("dia IN (30, 90, 180)", name="ck_seguimientos_dia"),
    UniqueConstraint("solicitud_id", "dia", name="uq_seguimientos_dia"),
)

# RF-32 (#102): bitácora general. Solo INSERT: un disparador (migración 0020) rechaza
# UPDATE y DELETE.
bitacora = Table(
    "bitacora",
    metadata,
    Column("id", BigInteger, primary_key=True),
    Column("momento", DateTime(timezone=True), nullable=False),
    Column("actor", Text, nullable=False),
    Column("accion", Text, nullable=False),
    Column("objeto", JSONB, nullable=False, server_default=text("'{}'::jsonb")),
    Column("estado_http", SmallInteger, nullable=False),
    # RNF-12 (#149): estados o cifras de antes y después; nunca datos personales.
    Column("valor_anterior", JSONB),
    Column("valor_nuevo", JSONB),
)

# RF-25 (#115): una foto por animal, en la base (el disco de Render gratis no persiste).
fotos_animales = Table(
    "fotos_animales",
    metadata,
    Column("animal_id", Integer, ForeignKey("animales.id"), primary_key=True),
    Column("tipo", String(12), nullable=False),
    Column("datos", LargeBinary, nullable=False),
    Column("guardada_en", DateTime(timezone=True), nullable=False),
    CheckConstraint("tipo IN ('image/jpeg', 'image/png', 'image/webp')", name="ck_fotos_tipo"),
    CheckConstraint("octet_length(datos) <= 307200", name="ck_fotos_tamano"),
)

# DT-06: un fallo de inicio de sesión por fila. clave = "correo:<correo>" o "ip:<ip>".
intentos_fallidos = Table(
    "intentos_fallidos",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("clave", Text, nullable=False),
    Column("ocurrido_en", DateTime(timezone=True), nullable=False),
    CheckConstraint("clave <> ''", name="ck_intentos_fallidos_clave"),
    Index("ix_intentos_fallidos_clave_ocurrido_en", "clave", "ocurrido_en"),
)

# HU-02: bitácora de confirmaciones y ajustes de prioridad (RN-06, RN-16).
decisiones_triaje = Table(
    "decisiones_triaje",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("reporte_codigo", String(8), ForeignKey("reportes.codigo"), nullable=False),
    Column("veterinario", Text, nullable=False),
    Column("prioridad_sugerida", String(10), nullable=False),
    Column("prioridad_final", String(10), nullable=False),
    Column("justificacion", Text),
    Column("decidido_en", DateTime(timezone=True), nullable=False, server_default=func.now()),
    Column("version_modelo", String(40)),  # RF-20, D-04 (#75)
    CheckConstraint(f"prioridad_sugerida IN ({_valores(Prioridad)})",
                    name="ck_decisiones_prioridad_sugerida"),
    CheckConstraint(f"prioridad_final IN ({_valores(Prioridad)})",
                    name="ck_decisiones_prioridad_final"),
    # RN-16 también en la base: cambiar la prioridad exige justificación de 10+ caracteres.
    # El IS NOT NULL importa: un CHECK que da NULL deja pasar la fila.
    CheckConstraint("prioridad_final = prioridad_sugerida OR (justificacion IS NOT NULL "
                    "AND char_length(btrim(justificacion)) >= 10)",
                    name="ck_decisiones_justificacion"),
    UniqueConstraint("reporte_codigo", name="uq_decisiones_reporte"),
    Index("ix_decisiones_triaje_veterinario", "veterinario", "decidido_en"),  # DT-12 (#265)
)

# D-02 (#75): bitácora de reportes descartados (uno por reporte).
descartes = Table(
    "descartes",
    metadata,
    Column("reporte_codigo", String(8), ForeignKey("reportes.codigo"), primary_key=True),
    Column("veterinario", Text, nullable=False),
    Column("motivo", String(10), nullable=False),
    Column("duplicado_de", String(8), ForeignKey("reportes.codigo")),
    Column("justificacion", Text, nullable=False),
    Column("descartado_en", DateTime(timezone=True), nullable=False),
    CheckConstraint(f"motivo IN ({_valores(MotivoDescarte)})", name="ck_descartes_motivo"),
    CheckConstraint("char_length(btrim(justificacion)) >= 10",
                    name="ck_descartes_justificacion"),
    Index("ix_descartes_veterinario", "veterinario", "descartado_en"),  # DT-12 (#265)
)

# HU-06: disponibilidad de los rescatistas (RF-15) y rescates (RN-08).
rescatistas = Table(
    "rescatistas",
    metadata,
    Column("correo", Text, primary_key=True),
    Column("disponible", Boolean, nullable=False, server_default=false()),
    Column("actualizado_en", DateTime(timezone=True), nullable=False, server_default=func.now()),
    # HU-06 (#46): comunas que cubre; vacío = toda la ciudad.
    Column("comunas", ARRAY(SmallInteger), nullable=False, server_default=text("'{}'")),
    CheckConstraint("comunas <@ ARRAY[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]::smallint[]",
                    name="ck_rescatistas_comunas"),
)

rescates = Table(
    "rescates",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("reporte_codigo", String(8), ForeignKey("reportes.codigo"), nullable=False),
    Column("rescatista", Text, nullable=False),
    Column("estado", String(12), nullable=False),
    Column("resultado", String(20)),
    Column("aceptado_en", DateTime(timezone=True), nullable=False),
    Column("actualizado_en", DateTime(timezone=True), nullable=False),
    Column("llegada_en", DateTime(timezone=True)),
    CheckConstraint(f"estado IN ({_valores(EstadoRescate)})", name="ck_rescates_estado"),
    CheckConstraint(f"resultado IN ({_valores(ResultadoRescate)})",
                    name="ck_rescates_resultado"),
    # Hay resultado si y solo si el rescate se atendió.
    CheckConstraint("(estado = 'atendido') = (resultado IS NOT NULL)",
                    name="ck_rescates_resultado_al_atender"),
)

# RN-08 en la base: un rescate vigente por reporte y un rescate activo por rescatista.
Index("uq_rescates_reporte_vigente", rescates.c.reporte_codigo, unique=True,
      postgresql_where=text("estado <> 'liberado'"))
# DT-12 (#265): «Mis rescates» filtra por rescatista (los índices únicos solo cubren los activos).
Index("ix_rescates_rescatista", rescates.c.rescatista, rescates.c.aceptado_en)
Index("uq_rescates_rescatista_activo", rescates.c.rescatista, unique=True,
      postgresql_where=text("estado IN ('en_camino', 'en_sitio')"))

# #498: última posición del rescatista en camino, una por reporte (no un historial). Se borra en
# la misma transacción en que el rescate sale de «en camino».
ubicaciones_rescate = Table(
    "ubicaciones_rescate",
    metadata,
    Column("reporte_codigo", String(8), ForeignKey("reportes.codigo"), primary_key=True),
    Column("latitud", Double, nullable=False),
    Column("longitud", Double, nullable=False),
    Column("simulada", Boolean, nullable=False, server_default=false()),
    Column("actualizada_en", DateTime(timezone=True), nullable=False),
    CheckConstraint("latitud BETWEEN -90 AND 90 AND longitud BETWEEN -180 AND 180",
                    name="ck_ubicaciones_rescate_rango"),
)

# #504: informe del rescatista en el sitio (uno por reporte). El ciudadano nunca ve la nota.
informes_rescate = Table(
    "informes_rescate",
    metadata,
    Column("reporte_codigo", String(8), ForeignKey("reportes.codigo"), primary_key=True),
    Column("rescatista", Text, nullable=False),
    Column("encontrado", String(12), nullable=False),
    Column("estados", ARRAY(String(20)), nullable=False, server_default=text("'{}'")),
    Column("resultado", String(20), nullable=False),
    Column("motivo", Text),
    Column("nota", Text),
    Column("creado_en", DateTime(timezone=True), nullable=False),
    CheckConstraint(f"encontrado IN ({_valores(Encontrado)})", name="ck_informes_encontrado"),
    CheckConstraint("nota IS NULL OR char_length(nota) <= 500", name="ck_informes_nota"),
)

# #504: fotos de evidencia (del rescate, hasta 3; o la del reporte del ciudadano, una). Solo se
# sirven al personal con sesión, nunca por una URL pública.
fotos_evidencia = Table(
    "fotos_evidencia",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("reporte_codigo", String(8), ForeignKey("reportes.codigo"), nullable=False),
    Column("origen", String(8), nullable=False),
    Column("tipo", String(20), nullable=False),
    Column("datos", LargeBinary, nullable=False),
    Column("creada_en", DateTime(timezone=True), nullable=False),
    CheckConstraint("origen IN ('reporte', 'rescate')", name="ck_fotos_evidencia_origen"),
    CheckConstraint("octet_length(datos) <= 1048576", name="ck_fotos_evidencia_tamano"),
)
Index("ix_fotos_evidencia_reporte", fotos_evidencia.c.reporte_codigo)
Index("uq_fotos_evidencia_reporte", fotos_evidencia.c.reporte_codigo, unique=True,
      postgresql_where=text("origen = 'reporte'"))

# HU-06 (#46, RF-23): reportes escalados al coordinador por no tener rescatista a tiempo. La
# llave primaria garantiza un solo aviso aunque varios procesos revisen a la vez.
escalamientos = Table(
    "escalamientos",
    metadata,
    Column("reporte_codigo", String(8), ForeignKey("reportes.codigo"), primary_key=True),
    Column("escalado_en", DateTime(timezone=True), nullable=False),
)

# #63 (outbox, D-03): avisos a rescatistas guardados en la misma transacción que la confirmación
# y enviados después por el procesador de avisos.
avisos = Table(
    "avisos",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("reporte_codigo", String(8), ForeignKey("reportes.codigo"), nullable=False),
    Column("destinatario", Text, nullable=False),
    Column("mensaje", Text, nullable=False),
    Column("estado", String(10), nullable=False),
    Column("intentos", Integer, nullable=False, server_default=text("0")),
    Column("ultimo_error", Text),
    Column("creado_en", DateTime(timezone=True), nullable=False),
    Column("proximo_intento_en", DateTime(timezone=True), nullable=False),
    Column("reclamado_en", DateTime(timezone=True)),
    Column("enviado_en", DateTime(timezone=True)),
    CheckConstraint(f"estado IN ({_valores(EstadoAviso)})", name="ck_avisos_estado"),
    CheckConstraint("intentos >= 0", name="ck_avisos_intentos"),
    # Repetir el mismo aviso (mismo destinatario y mensaje) no lo duplica; un mismo destinatario
    # puede recibir avisos distintos del mismo reporte (revisado, rescatado, ingreso).
    UniqueConstraint("reporte_codigo", "destinatario", "mensaje",
                     name="uq_avisos_reporte_destinatario_mensaje"),
    Index("ix_avisos_estado_proximo_intento", "estado", "proximo_intento_en"),
)

# #125 (RF-03, RF-19): un trabajo de análisis por video de reporte. El video vive en el disco
# temporal de Render solo hasta que el trabajador local lo analiza; aquí quedan las medidas.
analisis_video = Table(
    "analisis_video",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("codigo", String(8), ForeignKey("reportes.codigo"), nullable=False, unique=True),
    Column("ruta", Text, nullable=False),
    Column("bytes", BigInteger, nullable=False),
    Column("estado", String(16), nullable=False),
    Column("intentos", SmallInteger, nullable=False, server_default=text("0")),
    Column("creado_en", DateTime(timezone=True), nullable=False),
    Column("reclamado_en", DateTime(timezone=True)),
    Column("terminado_en", DateTime(timezone=True)),
    Column("prioridad", String(10)),
    Column("confianza", Double),
    Column("evidencias", JSONB, nullable=False, server_default=text("'[]'::jsonb")),
    Column("medidas", JSONB, nullable=False, server_default=text("'{}'::jsonb")),
    Column("version_modelo", String(40)),
    Column("motivo", Text),
    Column("discrepancia", Boolean, nullable=False, server_default=false()),
    Column("tira", LargeBinary),
    Column("vista_ruta", String(40)),  # #214: vista previa del veterinario (vistas_trozos)
    Column("vista_bytes", Integer),
    Column("vista_en", DateTime(timezone=True)),
    CheckConstraint("estado IN ('pendiente', 'enviado', 'terminado', 'no_concluyente', "
                    "'fallido')", name="ck_analisis_video_estado"),
    CheckConstraint("bytes <= 52428800", name="ck_analisis_video_tamano"),  # RN-01: 50 MB
    CheckConstraint("tira IS NULL OR octet_length(tira) <= 204800",
                    name="ck_analisis_video_tira"),
    Index("ix_analisis_video_estado_creado", "estado", "creado_en"),
)

# #188: el video espera aquí, por trozos de 1 MB, mientras el trabajador local lo descarga. Así
# sobrevive a un reinicio de Render. Se borra al terminar el análisis o a las 6 horas (la base
# gratis de Neon tiene 1 GB: a lo sumo 5 videos de 50 MB a la vez = 250 MB).
videos_trozos = Table(
    "videos_trozos",
    metadata,
    Column("ruta", String(40), primary_key=True),
    Column("orden", Integer, primary_key=True),
    Column("datos", LargeBinary, nullable=False),
    Column("creado_en", DateTime(timezone=True), nullable=False),
    CheckConstraint("octet_length(datos) <= 1048576", name="ck_videos_trozos_tamano"),
    Index("ix_videos_trozos_creado", "creado_en"),
)

# #214 (cambia RNF-08): la vista previa del video (MP4 de 5 MB o menos, con el esqueleto dibujado)
# se guarda aparte del video original, que se sigue borrando al terminar el análisis. Se borra a
# los 7 días o al cerrarse el reporte.
vistas_trozos = Table(
    "vistas_trozos",
    metadata,
    Column("ruta", String(40), primary_key=True),
    Column("orden", Integer, primary_key=True),
    Column("datos", LargeBinary, nullable=False),
    Column("creado_en", DateTime(timezone=True), nullable=False),
    CheckConstraint("octet_length(datos) <= 1048576", name="ck_vistas_trozos_tamano"),
    Index("ix_vistas_trozos_creado", "creado_en"),
)

# RNF-06 (#258): piloto de usabilidad. Un participante anónimo por fila (P01, P02…); el reporte
# de prueba no se guarda en `reportes`. Solo segundos y respuestas del SUS, sin datos personales.
piloto = Table(
    "piloto",
    metadata,
    Column("codigo", String(4), primary_key=True),
    Column("token_hash", String(64), nullable=False, unique=True),  # SHA-256, nunca el token
    Column("creado_en", DateTime(timezone=True), nullable=False),
    Column("vence_en", DateTime(timezone=True), nullable=False),
    Column("reporte_en", DateTime(timezone=True)),
    Column("segundos", Integer),
    Column("sus", ARRAY(SmallInteger)),
    Column("respondido_en", DateTime(timezone=True)),
    CheckConstraint("segundos BETWEEN 1 AND 3600", name="ck_piloto_segundos"),
    CheckConstraint("sus IS NULL OR cardinality(sus) = 10", name="ck_piloto_sus"),
)
