"""Parámetros de negocio del MVP (línea base de requisitos v1.1)."""

# RNF-03: por debajo de esta confianza el reporte exige revisión humana.
UMBRAL_CONFIANZA = 0.6

# P-16 (#285): cuántos niveles puede subir el modelo de texto sobre las reglas. None = sin
# tope, como hasta hoy («el modelo solo sube»). Con 1, un texto que las reglas ven «media» llega
# a «alta» como mucho. Lo decide Brayan: frena falsas alarmas, pero puede bajar el recall de
# «crítica» si las reglas no conocen la palabra (ver docs/aprende/errores-ia-texto.md).
MODELO_SUBE_MAX_NIVELES: int | None = None

# RF-07: porcentaje de ocupación a partir del cual se alerta al coordinador.
ALERTA_OCUPACION = 0.90  # línea base v1.1 (RF-07)

# RF-01: límites del video adjunto al reporte.
VIDEO_MAX_SEGUNDOS = 60
VIDEO_MAX_MB = 50

# RN-16: ajustar la prioridad sugerida exige justificación (prototipo, P-04 "Ajustar").
MIN_CARACTERES_JUSTIFICACION = 10
# D-07 (#75): además, un mínimo de letras; «..........» o «1234567890» no explican nada.
MIN_LETRAS_JUSTIFICACION = 5

# DT-06: intentos fallidos de inicio de sesión permitidos dentro de la ventana. Por IP el
# máximo es mayor porque el personal de un refugio suele compartir la misma IP pública.
INTENTOS_MAXIMOS = 5
INTENTOS_MAXIMOS_POR_IP = 20
VENTANA_INTENTOS_MINUTOS = 15
# DT-09 (#149): registros públicos de adoptante por IP en la misma ventana. Una familia
# o una oficina con una sola IP puede crear varias cuentas; un robot no, cientos.
REGISTROS_MAXIMOS_POR_IP = 5
# P-12 (#285): avisar por correo al dueño cuando alguien intenta registrarse con su correo. Por
# defecto no (como hasta hoy); el aviso sale después de responder, así el tiempo no lo delata.
AVISAR_REGISTRO_DUPLICADO = False
# Auditoría A-02 (#237): reportes públicos por IP en la misma ventana. Generoso: varios
# vecinos pueden compartir la IP del operador móvil; un robot manda cientos.
REPORTES_MAXIMOS_POR_IP = 20
# #532: además, máximo 3 reportes por hora por IP + identificador del teléfono (X-Dispositivo).
REPORTES_POR_HORA = 3
VENTANA_REPORTES_POR_HORA_MINUTOS = 60
# #545: cambios de rol del modo demostración por IP en la ventana de intentos (15 min).
CAMBIOS_DEMO_POR_IP = 30
# #557: «Seguir conectado» por cuenta en la ventana de intentos (15 min); lo normal: 1 cada 28.
RENOVACIONES_POR_CUENTA = 6

# Auditoría A-01 (#235): topes del reporte público (los mismos de la PWA) y de cualquier
# cuerpo JSON o de formulario. Las subidas de video y fotos tienen sus propios límites.
MAX_CARACTERES_DESCRIPCION = 500
MAX_CARACTERES_DIRECCION = 200
MAX_CUERPO_BYTES = 1024 * 1024

# RNF-06 (#258): horas que dura el enlace de un participante del piloto de usabilidad.
PILOTO_HORAS_VIGENCIA = 24

# RF-17 (#75): dos reportes con GPS a esta distancia y en este rato son posibles duplicados.
DUPLICADO_METROS = 200
DUPLICADO_HORAS = 2

# #532: zona de atención (Cúcuta, Villa del Rosario, Los Patios y El Zulia): el punto del reporte
# debe caer en este recuadro. El mismo de la PWA (app/pwa/reportar.js) y de la búsqueda en Photon.
AREA_ATENCION = {"sur": 7.72, "norte": 8.30, "oeste": -72.62, "este": -72.38}
MAX_CARACTERES_BARRIO = 120  # #528: nombre del barrio («Los Caobos (Villa del Rosario)»)

# HU-06 (#46): la zona del rescatista se elige por comunas. El área urbana de Cúcuta tiene
# 10 comunas.
COMUNAS_CUCUTA = tuple(range(1, 11))

# HU-06 (#46, RF-23): minutos sin aceptar, desde la confirmación, antes de avisar al
# coordinador y ofrecer el caso en toda la ciudad. Crítico 15 (decisión del autor); alto 30
# (tabla de configuración del prototipo).
ESCALAMIENTO_MINUTOS = {"critica": 15, "alta": 30}

# #496: un caso con más de estas horas sin avanzar de estado sale de la lista principal de las
# bandejas y va en «Atrasados» (también deja de contar en la posición del ciudadano).
HORAS_ATRASO = 72

# #498: recorrido de demostración (solo cuentas de demostración): duración, cada cuánto se mueve
# y cuánto espera en el sitio («¡Está llegando!») antes de marcar el caso atendido.
SIMULACION_SEGUNDOS = 90
SIMULACION_INTERVALO_S = 3
SIMULACION_ESPERA_LLEGADA_S = 8

# #504: fotos de evidencia (el navegador ya las reduce a ~200 KB y quita el EXIF).
FOTO_EVIDENCIA_MAX_BYTES = 1024 * 1024
MAX_FOTOS_RESCATE = 3
MAX_CARACTERES_NOTA_RESCATE = 500
# #390: ya no es la frecuencia (la tarea espera justo hasta que vence el próximo rescate): es la
# primera espera tras un error de la base, que se duplica hasta 30 min. Lo mismo para videos.
REVISION_ESCALAMIENTOS_SEGUNDOS = 60

# #63 (outbox): avisos a rescatistas. Reintentos con espera exponencial desde la base; un
# reclamo que no termina en este tiempo (procesador detenido) se vuelve a tomar.
MAX_INTENTOS_AVISO = 5
ESPERA_BASE_AVISO_S = 60
VENCIMIENTO_RECLAMO_AVISO_S = 300
REVISION_AVISOS_SEGUNDOS = 15
# #390: sin avisos pendientes la espera se duplica desde REVISION_AVISOS_SEGUNDOS hasta este tope.
REPOSO_MAXIMO_AVISOS_S = 1800

# #125 (RF-03, RNF-02): video del reporte, analizado por un trabajador local.
# El ciudadano lo adjunta justo después de crear el reporte, con la misma clave.
VIDEO_VENTANA_SUBIDA_MINUTOS = 30
# El análisis tarda hasta 3 min (RNF-02); un reclamo sin respuesta en 10 min se vuelve a dar.
VENCIMIENTO_RECLAMO_VIDEO_S = 600
MAX_INTENTOS_VIDEO = 3
# Si el trabajador estuvo apagado tanto tiempo, el video se borra y manda el texto.
VIDEO_MAX_ESPERA_HORAS = 6
# #188: videos esperando a la vez (50 MB cada uno): cuida el 1 GB de la base gratis.
MAX_VIDEOS_PENDIENTES = 5
TROZO_VIDEO_BYTES = 1024 * 1024
REVISION_VIDEOS_SEGUNDOS = 60
# Vista previa para el veterinario (cambia RNF-08, #214): MP4 liviano con el esqueleto dibujado.
# Se borra a los 7 días o cuando el reporte se cierra (rescate atendido o descartado).
VISTA_VIDEO_MAX_MB = 5
VISTA_VIDEO_DIAS = 7
# #231: si el nodo pasa este rato sin llamar (y no está analizando) el panel lo da por apagado.
# #390: sin trabajo consulta cada 15 s a 5 min (espera creciente), así que el margen es de 5,5 min.
# La versión mínima es la de servicios/video/patitas_video.
NODO_VIDEO_EN_LINEA_S = 330
VERSION_MINIMA_NODO_VIDEO = "1.3.0"

# #426: los tres totales públicos de la portada se recalculan como mucho cada 10 minutos.
CACHE_INDICADORES_PUBLICOS_S = 600
