# CLAUDE.md — Patitas en Casa

Contexto para asistentes de código que trabajen en este repositorio.

## Proyecto

API en FastAPI para la gestión logística de refugios animales en Cúcuta (Norte de Santander):
reporte ciudadano de emergencias sin cuenta, triaje asistido por IA, cola priorizada para
veterinarios y control de cupos del refugio.

- Proyecto integrador de Ingeniería de Software II (grupo CR), Universidad de Pamplona.
- Autor: Brayan David Amado Ramírez. Repositorio: https://github.com/Brizad/patitas-en-casa
- Versión publicada: v1.3.0 (v1.0.0: incremento 3, fases 1 a 5 y brechas del ERS, PR #108 a
  #122; v1.1.0: análisis de video con trabajador local, fase 6, PR #126 a #142).
  En producción: https://patitas-en-casa-pnnk.onrender.com (Render, despliegue desde `main`).
- Idioma: todo (código, pruebas, commits, documentación) en **español**.

## Estructura

| Ruta | Contenido |
|------|-----------|
| `app/dominio/modelos.py` | Entidades: `Reporte`, `Ubicacion`, `Animal`, `Refugio`, enums `Prioridad`, `EstadoReporte`, `Especie`. |
| `app/reportes/` | `RepositorioReportes` (Protocol), `RepositorioEnMemoria`, `RepositorioPostgres`, `ServicioReportes` (RF-01) y `ServicioConfirmacion` (HU-02). |
| `app/rescates/` | `ServicioRescates` y repositorios (memoria y PostgreSQL) del rescatista (HU-06, RN-08). |
| `app/ajustes.py` | Conexión a PostgreSQL leída del entorno o `.env` (`AjustesBD`). |
| `app/bd/` | Tablas (`esquema.py`) y aplicar/verificar migraciones desde Python (`migraciones.py`). |
| `migraciones/` | Alembic: una revisión por cada cambio de `app/bd/esquema.py`. |
| `app/triaje/` | Normalización, reglas v0, modelo TF-IDF desde JSON (`modelo.py`), combinación reglas+modelo (`combinado.py`: el modelo solo sube), puerto de video (`video.py`) y `ServicioTriaje` (RN-02/RN-03). |
| `scripts/ia/` | Generador de datos **sintéticos** y entrenamiento del triaje (scikit-learn solo aquí). |
| `app/cupos/` | `ServicioCupos` (ingresos, cupos y alerta, RF-06/RF-07) sobre `RepositorioCupos`: en memoria o en PostgreSQL con `UPDATE` condicional (DT-05). |
| `app/refugios/` | `RepositorioRefugios` (memoria y PostgreSQL): refugios que registra el administrador (RF-14). |
| `app/adopciones/` | Adopción (fase 3): perfil, publicación, solicitudes, `reglas.py` (RN-05), servicio y compromiso en PDF. |
| `app/documentos/pdf.py` | PDF de texto sin dependencias (RF-29, RF-31). |
| `app/demo.py` | Datos de demostración cargados al arrancar con `PATITAS_DEMO_ACTIVA` y `PATITAS_DEMO_CONTRASENA` (nunca en el código). |
| `app/seguridad/cifrado.py` | AES-256-GCM para el contacto del ciudadano y el perfil del adoptante (#149) (`PATITAS_CLAVE_DATOS`, RF-18, RNF-08). |
| `app/indicadores/`, `app/bitacora/` | Indicadores y exportación anonimizada (RF-30, RF-31); bitácora inmutable (RF-32). |
| `scripts/operacion/` | Prueba de carga (RNF-01, RNF-14); los flujos `sondeo.yml` y `zap.yml` están en `.github/workflows/`. |
| `app/usuarios/` | Cuentas del personal (DT-02): contraseñas Argon2id, `ServicioUsuarios`, repositorios y comando `crear_usuario`. |
| `app/seguridad/tokens.py`, `app/api/seguridad.py` | Tokens JWT (`EmisorTokens`) y la dependencia de FastAPI que exige sesión. |
| `app/notificaciones/correo.py` | Adaptadores de `Notificador` (DT-03): correo SMTP o, sin SMTP configurado, el log. |
| `app/api/main.py` | `crear_app(repositorio=None, repositorio_cupos=None)`: endpoints REST; sin argumentos usa PostgreSQL. |
| `app/config.py` | Parámetros de negocio (umbral de confianza, alerta, límites del video). |
| `tests/` | Pruebas pytest (unitarias y de caja negra de la API). |
| `app/avisos/` | Outbox de avisos (#63): modelo, repositorios (memoria y PostgreSQL) y `ProcesadorAvisos` (reintentos, estado real). |
| `app/notificaciones/canal.py` | Puerto `CanalAviso` y `EntregaFallida`; el procesador no conoce el SMTP. |
| `panel/` | Panel del personal en React + TypeScript (Vite); se compila a `app/panel_web` (ignorado por git) y se sirve en `/panel/`. |
| `app/video/`, `app/api/video.py` | Video del reporte (#125): trabajos `analisis_video` (memoria y PostgreSQL), `ServicioVideo` (subida con la clave del reporte, RN-07, falla segura) y rutas del ciudadano, del trabajador (`X-Video-Token`) y del personal. |
| `servicios/video/` | Trabajador local de video (no corre en Render): marcha, clasificador MLP, tubería, adaptadores MediaPipe + DeepLabCut y guía de instalación (WSL2). |
| `app/pwa/` | PWA ciudadana (HU-08, #47): HTML, CSS y JS sencillos servidos en `/app/` con CSP estricta; sin recursos externos ni `innerHTML` con datos; el service worker solo guarda la interfaz. |
| `app/inicio/` | Página de inicio pública en `/` (#145): HTML y CSS sin JavaScript, con la CSP de la PWA. |
| `docs/aprende/` | Guía de estudio: mapa y glosario, una guía por fase, avance y preguntas para el autor. |
| `docs/prototipo/` | Prototipo interactivo HTML (no es parte de la API; la PWA reutiliza su diseño). |

## Reglas de negocio vigentes (no romper)

- **RN-01**: el reporte exige descripción de 20 caracteres o más y ubicación; video de máximo
  60 s y 50 MB. Desde #532 (decisión del autor): la ubicación es un **punto** (GPS o pin) dentro de
  `AREA_ATENCION` (la dirección es solo referencia) y hace falta una foto o un video (`con_foto` o
  `video_segundos`); 422 si no. Máximo 3 reportes por hora por IP + teléfono (`X-Dispositivo`, 429).
- **RN-02**: confianza < 0,6 con prioridad media o baja ⇒ estado "requiere revisión"
  (nunca se asigna baja o media automática con baja confianza). Crítica y alta no se degradan.
- **RN-03**: si el clasificador falla o no responde en 10 s ⇒ falla segura: prioridad alta,
  estado "sin clasificar", revisión manual.
- **RN-04**: alerta a coordinadores al llegar al 90 % de ocupación; sin cupo, el ingreso se
  rechaza (409).
- **RN-06 / RN-16** (HU-02): solo el veterinario confirma la prioridad; ajustarla exige una
  justificación de 10 caracteres o más y queda en la bitácora `decisiones_triaje`. Un reporte
  se confirma una sola vez y sale de la cola.
- **RN-08** (HU-06): un rescate tiene un solo rescatista y un rescatista un solo rescate activo
  (índices únicos parciales en `rescates`). Se ofrecen solo confirmados críticos o altos, a
  rescatistas disponibles. Decisión del autor (#46): zona por comunas de Cúcuta (1 a 10; vacío =
  toda la ciudad; reporte sin comuna = a todos), alerta por correo y escalamiento al coordinador
  sin aceptar a los 15 min (crítico) o 30 min (alto, prototipo): el caso pasa a toda la ciudad.
  Valores en `app/config.py`; el aviso sale una sola vez (tabla `escalamientos`).
  Desde #528 (decisión del autor) el reporte ya no trae comuna (columna conservada, vacía en los
  nuevos; `barrio` nuevo): se ofrece y se avisa a todos los rescatistas disponibles, la bandeja los
  ordena por distancia (haversine) y el escalamiento avisa solo al coordinador.
- **Avisos (#63)**: confirmar guarda los avisos como pendientes en la misma transacción; el
  envío es del procesador. Nunca decir que un aviso «se envió» o «llegó» si no está `enviado`.
- **D-02 / D-07** (#75): descartar es como confirmar (solo veterinario, una vez, sale de la
  cola); toda justificación pasa por `validar_justificacion` (10 caracteres y 5 letras). El
  seguimiento de un descartado no muestra el motivo. Las fechas de la API van en UTC
  (`fecha_utc`). El historial clínico solo se inserta; el egreso libera el cupo una sola vez.
- **RN-14** (HU-08): la consulta por código (`/reportes/{codigo}/seguimiento`) muestra solo el
  código, los pasos y sus fechas; nunca descripción, ubicación, prioridad interna ni correos.
  Desde #496 (decisión del autor) también cuántos casos van antes en la cola y, después del
  triaje, el nivel (urgente, alta o normal). Desde #498, mientras el rescatista va en camino,
  el mapa con el punto del animal y del rescatista redondeados a ~50 m, solo su nombre de pila,
  la distancia y los minutos aproximados; nunca correo ni teléfono.
- **Ubicación del rescatista (#498)**: solo la última posición (`ubicaciones_rescate`), solo del
  rescatista asignado y en camino; se borra al salir de «en camino». «Simular recorrido» solo
  para las cuentas fijas de `app/demo.py` (`es_cuenta_demo`, correo exacto; 403 para las demás).
- **Informe de rescate (#504)**: en «En el sitio» el rescatista asignado envía el informe (1 a 3
  fotos ≤1 MB, salvo «No estaba»); en una transacción pasa a «Atendido». Las fotos
  (`fotos_evidencia`) solo se sirven con sesión a veterinario, coordinador o el rescatista del
  caso; el ciudadano nunca ve fotos ni nota. La simulación solo mueve el punto: desde «En el
  sitio» se usa el mismo código que el rescate real.
- **RN-09 (#558, ERS v5.0)**: publicar en adopción exige seguir en el refugio, ficha completa (estado
  de salud y una nota del veterinario), vacunación al día, esterilización hecha o programada (hoy o
  después) y concepto «apto» del veterinario (`app/adopciones/requisitos.py`, 409 con lo que falta).
  Solo el veterinario cambia el concepto y la esterilización programada (`requisitos-salud`). Los
  publicados de antes no se despublican solos.
- **Orden de las bandejas (#496)**: una sola regla en `app/reportes/orden.py` (nivel y luego el
  más antiguo; más de 72 h sin avanzar → «Atrasados»). Archivar un atrasado es un descarte con
  motivo `archivado`.

Fuente de las reglas que no están en el código: `docs/prototipo/interaccion.js` (encabezado y
acciones). Ese prototipo es un entregable calificado: se lee, no se modifica.

Toda prueba existente debe seguir pasando. Si una regla de negocio cambia, se acuerda antes
con el autor.

## Comandos

```bash
pip install -r requirements-dev.txt
ruff check .
alembic upgrade head                   # base patitas
pytest --cov=app                       # PATITAS_EXIGIR_POSTGRES=1 para no omitir las de base
uvicorn --factory app.api.main:crear_app --reload
```

Las pruebas con base usan el marcador `postgres` y la fixture `bd_limpia` de `tests/conftest.py`;
las pruebas de API sin base inyectan repositorios en memoria y un `EmisorTokens` con clave falsa
en `crear_app()`, y obtienen el token con `POST /auth/token` (ver `sesion()` en
`tests/test_api.py`).

## Seguridad (DT-02)

- Públicos: `POST /reportes`, `GET /reportes/{codigo}` (ciudadano sin cuenta, RF-01),
  `POST /auth/token` (#486: con `portal` adoptante | personal, 403 sin token si el rol no es de esa puerta), `POST /adoptantes` (siempre crea el rol adoptante, exige
  `autoriza_datos`; DT-09: 5 por IP cada 15 min y la misma respuesta si el correo ya existe) `GET /adopciones/animales` y `GET /adopciones/coleccion` (#508: contador y adoptados recientes, solo datos del animal). `POST /piloto/reportes` y `POST /piloto/resultados` (#258) no piden sesión sino el token de un solo uso del participante en `X-Piloto` y nunca guardan reportes. Todo lo demás exige `Authorization: Bearer` de personal
  (`exigir_rol` en `app/api/seguridad.py`). `X-Rol` ya no existe: no reintroducirlo.
- Contraseñas solo como hash Argon2id; nunca registrar contraseñas ni tokens en logs.
- `GET /indicadores/publicos` (#426) es público: solo tres totales anónimos (reportes,
  rescatados y adoptados) para la portada, recalculados como mucho cada 10 minutos.
- #545: `GET /demo/roles` y `POST /demo/cambiar-rol` solo existen con `PATITAS_DEMO_ACTIVA=true`
  y solo responden a las cuentas fijas de `CUENTAS` en `app/demo.py` (correo exacto, #551; 404 a
  las demás); entregan la sesión normal de la cuenta de demo de ese rol
  (`app/usuarios/cambio_de_rol.py`). Solo `app/demo.py` crea cuentas del dominio
  `demo.patitas.co`: `POST /adoptantes` y `POST /admin/usuarios` responden 422.
- #557: `POST /auth/renovar` exige un token aún vigente y la cuenta activa (nunca renueva uno
  vencido), entrega uno con la misma duración y tiene límite por cuenta (`clave_renovacion`). En el
  panel, un 401 con sesión abierta vuelve a la entrada (`SesionCerrada` en `panel/src/api.ts`).
- `POST /refugio/ingresos` es solo del coordinador (`dependencies=[coordinacion]`, 403 para el
  veterinario; pantalla P-06 del prototipo). `GET /cola` y `GET /refugio/ocupacion` usan `personal`.
- #508: `PUT /refugio/animales/{id}/perfil-adopcion` (coordinador o veterinario) y `PUT /refugio/animales/{id}/salud-adopcion` (solo veterinario, 403 para el coordinador).
- Endpoint nuevo del personal → `dependencies=[personal]` (o `[coordinacion]`) y una prueba de
  401 sin sesión.
- DT-06: `POST /auth/token` cuenta los fallos por correo y por IP (`LimiteIntentos` en
  `app/usuarios/intentos.py`, tabla `intentos_fallidos`); bloqueado responde 429 con `Retry-After`.
- Fase 1 (#67): `/admin/*` es solo del rol `administrador` (`dependencies` o parámetro
  `administracion`). La primera cuenta sale de `PATITAS_ADMIN_CORREO`/`PATITAS_ADMIN_CONTRASENA`
  y nunca se reemplaza.

El CI (`.github/workflows/ci.yml`, job `build-lint-test`) ejecuta gitleaks (secretos en todo el
historial), Ruff y pytest con cobertura mínima del 70 %.

## Base de datos (Incremento 2, DT-01)

- PostgreSQL 17 instalado en Windows (sin Docker), `localhost:5432`, usuario `postgres`. En producción (Neon) la base es PostgreSQL 18, y el respaldo diario usa `pg_dump` 18.
- Base de la aplicación: `patitas`. Base de las pruebas: `patitas_test` (las pruebas pueden
  borrar datos: nunca apuntarlas a `patitas`).
- Credenciales en `.env` (copiar de `.env.example`). La contraseña la escribe el autor; el
  asistente no la lee, no la escribe ni la imprime.
- En el CI la contraseña del contenedor Postgres viene del secret `POSTGRES_TEST_PASSWORD`.
- `PATITAS_JWT_SECRETO` (clave de firma de los tokens, ≥ 32 caracteres) vive solo en `.env`;
  las pruebas usan una clave falsa propia y no la necesitan.

## Reglas de trabajo

1. **Cada cambio sigue el flujo**: issue en GitHub → rama propia desde `main`
   (`feat/`, `fix/`, `refactor/`, `chore/`, `docs/`, `test/`) → **pruebas primero** →
   Pull Request que referencia el issue, con CI en verde.
2. **Merges (desde II-02):** el asistente **no** integra un PR hasta que el autor deje en el PR
   su comentario de revisión con la lista del acuerdo de terminado. Cada PR tiene 300 líneas
   cambiadas o menos (sin contar archivos generados como `package-lock.json`); si un cambio
   necesita más, se parte o se justifica antes de abrirlo. Siempre con el CI en verde y sin
   `.env`, contraseñas reales ni tokens en el diff. Nunca hace push directo a `main`.
3. **Nunca subir contraseñas, tokens ni el archivo `.env`.** Las credenciales se leen de
   variables de entorno / `.env` (ignorado por git). En el repositorio solo va `.env.example`
   con valores de ejemplo.
4. Mantener RN-01 a RN-04 y que pasen todas las pruebas.
5. Cambios pequeños: un PR por paso del plan.
6. Explicar en español sencillo qué se hace y por qué: el autor debe sustentarlo.
7. Registrar cambios en `CHANGELOG.md` (Keep a Changelog, SemVer) y actualizar
   `DEUDA_TECNICA.md` cuando se pague o se cree deuda.

## Forma de trabajo eficiente

Decisión del autor (#160). Esta sección tiene prioridad sobre la regla 2 de «Reglas de trabajo»
en lo que toca a esperar la revisión del autor antes de integrar.

1. Cada tarea sigue el flujo completo sin pedir confirmación: issue, rama, cambios con su
   prueba, commit, push, PR y merge (ver punto 2: primero `gh pr checks` en verde, luego `gh pr merge --squash`).
2. Nunca unir un PR sin confirmar antes con `gh pr checks` que el CI está en verde; luego unir
   con `gh pr merge --squash` (el repositorio es público, pero no hay `--auto` ni reglas de rama).
   En local, correr solo las pruebas relacionadas con el cambio y `ruff`; la suite completa
   la corre el CI.
3. No usar agentes en paralelo ni tareas exploratorias largas.
4. Si algo falla 2 veces, detenerse y explicarle el problema al autor en 3 líneas.
5. Al terminar, resumir en máximo 5 líneas qué cambió y el número del PR.
6. Antes de abrir un PR, actualiza la rama con `main`; y después de unirse un PR, actualiza los demás PR abiertos (`gh pr update-branch <número>`, uno a la vez, esperando a que se una cada uno).

## Deuda técnica abierta

Ver `DEUDA_TECNICA.md`: DT-04 (pagada en parte: falta validar el modelo con datos reales),
DT-08 y DT-11 (A-08 pagada; A-04 y A-09 listas para activar, P-17 y P-18). Pagadas también DT-12 (historiales, #265) y DT-13 (routers y `crear_app` sin `noqa`, #267 y #282). Pagadas: DT-07 (escalamiento por el outbox, #199), DT-09 (registro con límite por IP, #149), DT-10 (video, fase 6), DT-01 (reportes en
PostgreSQL), DT-02 (JWT + Argon2id), DT-03 (notificador por correo), DT-05 (cupos en
PostgreSQL) y DT-06 (límite de intentos de inicio de sesión).
