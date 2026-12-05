# Trazabilidad de requisitos (ERS v5.0 → código, pruebas y PR)

Fuente de los requisitos: ERS final (Actividad Semana 2, versión 5.0). Estado al 4 de
noviembre de 2026 (v1.2.0 más los cambios sin publicar del `CHANGELOG.md`, hasta #243), con
`main` desplegado en https://patitas-en-casa-pnnk.onrender.com. **La base de datos real es
PostgreSQL 18 en Neon** (plan gratis, 1 GB; #184, #211) y el análisis de video lo hace el
**nodo local** del equipo (WSL2), que debe estar encendido. Números de la suite de hoy en
`pruebas.md`.

**Cómo leer la tabla.** *Hecho*: cumple lo que pide el ERS y hay una prueba que lo verifica.
*Parcial*: cumple lo esencial y se dice qué falta. *Pendiente*: no está construido; se explica
por qué. Los PR de las fases 1 a 5 se revisaron uno por uno (#66 a #107) y se integraron a
`main` juntos en el **#108**; por eso aparecen como «#NN → #108». Todas las rutas de pruebas
están en `tests/`.

Resumen: **RF: 32 hechos. RNF: 11 hechos, 4 parciales, 1 pendiente** (RNF-06). La fase 6 (#125) cerró RF-01, RF-03, RF-19 y RNF-02: el video se sube, el nodo local lo
analiza y el resultado se fusiona con el texto. Lo que falta del ERS y quién debe hacerlo está
en `avance.md` (sección «Lo que falta del ERS»).

## Requisitos funcionales

| ID | Qué pide (resumido) | Estado | Código | Prueba | PR |
|----|---------------------|--------|--------|--------|----|
| RF-01 | Reporte sin cuenta: texto, ubicación, video opcional (60 s, 50 MB) y código | Hecho: el video se sube después del reporte con la misma clave, por partes y con la firma revisada (fase 6). Espera en PostgreSQL (Neon) por trozos de 1 MB: sobrevive a un reinicio de Render; máx. 50 MB por video y 5 esperando (#188) | `app/reportes/servicio.py`, `app/api/video.py`, `app/video/almacen.py`, `app/pwa/reportar.js` | `test_reportes.py`, `test_api.py`, `test_video_api.py`, `test_video_almacen_postgres.py`, `test_pwa.py` | inc. 1, #62, #131, #136, #189 |
| RF-02 | Prioridad sugerida con confianza y evidencias | Hecho; las evidencias del texto solo traen términos con sentido clínico (sin «se», «bien»…) y van primero las señales de las reglas (#187) | `app/triaje/` (`clasificador.py`, `modelo.py`, `combinado.py`) | `test_clasificador.py`, `test_modelo_triaje.py` | #96 → #108, #187 |
| RF-03 | Analizar el video y la pose del animal | Hecho y funcionando con el **nodo local** (WSL2): MediaPipe Object Detector + DeepLabCut SuperAnimal-Quadruped + medidas de la marcha + MLP. El modelo se entrenó con datos sintéticos y el nodo debe estar encendido; si no, el reporte sigue con el texto (nota 2) | `servicios/video/`, `app/video/` | `test_video_marcha.py`, `test_video_clasificador.py`, `test_video_analisis.py`, `test_video_trabajador.py`, `test_video_nodo.py`, flujo «Video: prueba de humo» | #126 a #142; instalador #143 |
| RF-04 | Cola por prioridad; confirmar o modificar con justificación | Hecho | `app/reportes/confirmacion.py`, `ordenar_cola` | `test_confirmacion.py`, `test_fechas_y_justificacion.py` | inc. 2, #77 → #108 |
| RF-05 | Notificar a los rescatistas de la zona (crítico o alto) | Hecho: los avisos salen por el outbox y la API HTTPS de Mailjet (nota 3) | `app/rescates/servicio.py`, `app/avisos/` | `test_rescates_zona.py`, `test_avisos_procesador.py` | #58, #64 |
| RF-06 | Ingreso con ficha: especie, salud, tratamientos, vacunas, esterilización | Hecho | `app/cupos/servicio.py`, `app/cupos/fichas.py` | `test_cupos.py`, `test_ficha_clinica.py` | inc. 1, #81 → #108 |
| RF-07 | Ocupación por refugio y alerta al 90 % a **sus** coordinadores | Hecho | `cupos_de` en `app/api/main.py`, `ServicioCupos` | `test_cupos_por_refugio.py`, `test_brechas_ers.py` | #80 → #108, #108 |
| RF-08 | Perfil del adoptante sin datos de ingresos | Hecho | `app/adopciones/modelos.py` | `test_adoptante_perfil.py` | #86 → #108 |
| RF-09 | Recomendar con puntaje y al menos 3 factores | Hecho | `app/adopciones/compatibilidad.py` | `test_compatibilidad.py` | #97 → #108 |
| RF-10 | Seguimiento a 30, 90 y 180 días, con devoluciones y su motivo | Hecho | `app/adopciones/servicio.py` | `test_seguimientos.py`, `test_visita_y_devolucion.py` | #90 → #108, #114 |
| RF-11 | Consultar el estado con el código, sin datos personales | Hecho | `app/reportes/seguimiento.py` | `test_seguimiento.py` | #53 |
| RF-12 | Guardar sin conexión y reenviar sin duplicar | Hecho | `app/pwa/reportar.js`, `Idempotency-Key` | `test_pwa.py`, `test_repositorio_contrato.py` | #62 |
| RF-13 | Autenticación (JWT) y permisos por rol, 6 roles | Hecho (JWT; sin proveedor OIDC externo) | `app/seguridad/tokens.py`, `app/api/seguridad.py` | `test_autenticacion.py`, `test_brechas_ers.py` | inc. 2, #108 |
| RF-14 | Refugios (nombre, dirección, capacidad) y su personal | Hecho | `app/refugios/` | `test_admin_refugios.py`, `test_brechas_ers.py` | #70 → #108, #108 |
| RF-15 | Disponibilidad y zona del rescatista | Hecho | `app/rescates/servicio.py` | `test_rescates.py`, `test_rescates_zona.py` | #50, #58 |
| RF-16 | Suspender o reactivar cuentas e historial de acceso | Hecho | `app/usuarios/servicio.py`, `GET /admin/usuarios/{correo}/accesos` | `test_admin_cuentas.py`, `test_brechas_ers.py` | #69 → #108, #108 |
| RF-17 | Posible duplicado a < 200 m y < 2 h | Hecho | `app/reportes/duplicados.py`, `app/reportes/descarte.py` | `test_duplicados.py`, `test_descarte.py` | #79, #78 → #108 |
| RF-18 | Contacto opcional del ciudadano, con autorización | Hecho (cifrado AES-256-GCM) | `app/seguridad/cifrado.py` | `test_contacto_ciudadano.py` | #112 |
| RF-19 | Fusionar texto y video; gana la más alta; registrar la discrepancia | Hecho (funciona con el nodo local): `aplicar_video` al recibir el resultado; la discrepancia se guarda y se ve en el panel; nunca cambia lo que decidió el veterinario | `app/triaje/video.py`, `app/video/servicio.py`, `panel/src/VideoDelReporte.tsx` | `test_video.py`, `test_video_trabajos.py`, `test_video_api.py` | #100 → #108, #130, #136 |
| RF-20 | Versión del modelo y prioridad confirmada como etiqueta | Hecho | `version_modelo` en reportes y decisiones | `test_version_modelo.py` | #77 → #108 |
| RF-21 | Aceptar el rescate: queda solo para ese rescatista | Hecho | `app/rescates/` (índices únicos parciales) | `test_rescates.py`, `test_rescates_contrato.py` | #50 |
| RF-22 | Registrar el resultado del rescate | Hecho | `app/rescates/servicio.py` | `test_rescates.py` | #50 |
| RF-23 | Escalar al coordinador a los 15 / 30 min | Hecho | `app/rescates/escalamiento.py` | `test_rescates_zona.py` | #58 |
| RF-24 | Actualizar la ficha clínica conservando el historial | Hecho | `app/cupos/fichas.py` | `test_ficha_clinica.py` | #81 → #108 |
| RF-25 | Publicar para adopción con restricciones y fotos | Hecho | `app/adopciones/`, `app/adopciones/fotos.py` | `test_publicacion.py`, `test_fotos.py` | #87 → #108, #116 |
| RF-26 | Egresos que liberan el cupo | Hecho | `egresar` en `app/cupos/repositorio*.py` | `test_egresos.py` | #82 → #108 |
| RF-27 | Solicitar; aprobar, rechazar con motivo o pedir visita | Hecho | `app/adopciones/servicio.py`, `reglas.py` | `test_solicitudes.py`, `test_decision_adopcion.py`, `test_visita_y_devolucion.py` | #88, #89 → #108, #114 |
| RF-28 | Asignación global en jornadas | Hecho | `app/adopciones/asignacion.py` | `test_asignacion.py` | #98 → #108 |
| RF-29 | Compromiso con datos del animal, del adoptante y del refugio | Hecho | `app/adopciones/compromiso.py`, `app/documentos/pdf.py` | `test_compromiso_pdf.py`, `test_brechas_ers.py` | #91 → #108, #108 |
| RF-30 | Indicadores: tiempos por prioridad, ocupación, adopciones, devoluciones, precisión | Hecho | `app/indicadores/calculo.py` | `test_indicadores.py`, `test_indicadores_completos.py` | #104 → #108, #118 |
| RF-31 | Exportar reportes, fichas e indicadores (CSV y PDF) anonimizados | Hecho | `app/indicadores/exportar.py` | `test_exportar.py`, `test_indicadores_completos.py` | #105 → #108, #118 |
| RF-32 | Bitácora inmutable | Hecho | `app/bitacora/`, migración `0020` | `test_bitacora.py` | #103 → #108 |

## Requisitos no funcionales

| ID | Qué pide | Estado y evidencia | Dónde | PR |
|----|----------|--------------------|-------|----|
| RNF-01 | Prioridad en ≤ 3 s (p95) con 30 reportes concurrentes, 500 reportes | Hecho **en local**: p95 = 2,84 s, 0 errores. En Render no se midió (nota 4) | `scripts/operacion/prueba_carga.py` | #120 |
| RNF-02 | Video de 60 s en ≤ 3 min | Hecho en la prueba de humo: 36 a 82 s por video, incluida la carga de los modelos (CPU de GitHub Actions, `fase-6-video.md`). En la PC del equipo depende de su CPU | `servicios/video/patitas_video/analisis.py` | #135, #137 |
| RNF-03 | Recall ≥ 0,95 en crítica con datos de veterinarios; RN-02 | Parcial: 0,98 con datos **sintéticos**; RN-02 hecho. Falta el conjunto de veterinarios (DT-04); el script que lo medirá ya está (`scripts/ia/validar_con_reales.py`, `docs/tesis/triaje-ia.md`) | `scripts/ia/`, `test_modelo_triaje.py`, `test_servicio_triaje.py` | #96 → #108 |
| RNF-04 | Disponibilidad del 99 %, sondeo cada minuto | Parcial: sondeo cada 30 min (`sondeo.yml`; el repositorio es privado y se ahorran minutos de Actions). El plan gratis se duerme tras 15 min sin visitas y el sondeo ya no lo evita: el 99 % exige un plan pagado | `.github/workflows/sondeo.yml` | #120 |
| RNF-05 | TLS ≥ 1.2, Argon2id, RBAC, bloqueo tras 5 intentos, ZAP sin altos | Hecho: TLS 1.0/1.1 rechazados y 1.2 aceptado (medido en Render); ZAP: **0 altos**; de 5 advertencias bajas quedan 3 informativas tras #122 (COEP y caché) | `zap.yml`, `test_limite_intentos.py`, `test_cabeceras.py` | inc. 2, #120, #122 |
| RNF-06 | 80 % reporta en ≤ 90 s; SUS ≥ 70 | **Pendiente**: necesita 10 participantes reales (nota 5) | — | — |
| RNF-07 | PWA en Android 8 / 2 GB; carga inicial ≤ 1,5 MB | Hecho: la PWA pesa **28 KB** y el panel 61 KB (medido en Render); gzip desde #122. No se probó en un teléfono físico | `app/pwa/` | #60, #122 |
| RNF-08 | Datos personales cifrados (AES-256); minimización | Parcial: el contacto del ciudadano y el perfil del adoptante (#149) van con AES-256-GCM y se piden datos mínimos; el video original se borra al terminar el análisis, pero desde #214 el veterinario ve una vista previa de baja calidad (480p, ≤ 5 MB, con el esqueleto dibujado) que se guarda en PostgreSQL y se borra a los 7 días o al cerrarse el reporte (decisión del autor). #231: si el nodo no genera la vista o la API la rechaza, el log del nodo y el panel lo dicen; los correos de las cuentas no se cifran porque son el usuario con el que se inicia sesión (nota 6) | `app/seguridad/cifrado.py`, `app/video/servicio.py` | #112, #149, #216, #232 |
| RNF-09 | ≥ 3 evidencias o factores | Hecho en video y adopción (mínimo 3). En el texto, por decisión del autor (#186), se muestran **hasta 3 evidencias útiles**: si el texto no da 3 con sentido clínico se muestran menos y no se rellena. Ver `avance.md` | `app/triaje/combinado.py`, `compatibilidad.py` | #96, #97 → #108 |
| RNF-10 | Cobertura ≥ 70 %, complejidad ≤ 10, ruff | Hecho: cobertura del **97,22 %** (864 pruebas, CI del 4-nov); complejidad ≤ 10 en el CI (ruff C901) | `pyproject.toml`, `.github/workflows/ci.yml` | #108 |
| RNF-11 | WCAG 2.2 AA (contraste, teclado, lectores, objetivos ≥ 24 px) | Parcial: **medido** con axe-core y Lighthouse en cada PR (todas las pantallas y roles, claro, oscuro y 320 px): 0 fallas y Lighthouse 100 después de corregir 2 fallas del panel (`accesibilidad.md`). Teclado revisado a mano (#122). Falta escuchar el recorrido con un lector de pantalla | `panel/src/`, `app/pwa/` | #84 → #108, #122 |
| RNF-12 | Bitácora con actor, fecha, valor anterior y nuevo, sin edición | Hecho (#149): actor, fecha, acción, objeto y, en los cambios importantes, el valor anterior y el nuevo (prioridad, estado del reporte, cuenta activa, refugio, solicitud, ocupación; del perfil solo los campos). Inmutable por disparador. No guarda valores personales | `app/bitacora/` | #103 → #108 |
| RNF-13 | Docker, PostgreSQL 16, configuración por entorno | Hecho (Redis no hace falta: el outbox usa PostgreSQL). La base real es **PostgreSQL 18 en Neon** (#184; el respaldo usa `pg_dump` 18, #211); en local y en el CI, PostgreSQL 17 y la configuración sale del entorno (`POSTGRES_*`, `POSTGRES_SSLMODE`) | `Dockerfile`, `render.yaml` | #64 |
| RNF-14 | 200 reportes/hora y 50 usuarios del panel | Hecho en local: ≈ 58.000 reportes/hora con 50 usuarios del panel a la vez | `scripts/operacion/prueba_carga.py` | #120 |
| RNF-15 | Respaldo diario cifrado; RPO ≤ 24 h, RTO ≤ 4 h | Hecho: copia diaria de Neon con `pg_dump` 18, cifrada con AES-256 y con prueba de restauración en una base temporal; Brayan creó los secretos y el flujo está en verde (RPO 24 h). El RTO no se ha cronometrado (nota 7) | `.github/workflows/respaldo.yml`, `docs/aprende/respaldo.md` | #196, #211 |
| RNF-16 | Sin atributos protegidos; tasa de recomendación por segmento | Hecho | `compatibilidad.py`, `calculo.py` | #97 → #108, #118 |

## Notas: lo que no se pudo y por qué

1. **Subir el video (RF-01), resuelto en la fase 6 y reforzado en #188.** El video espera
   en PostgreSQL (tabla `videos_trozos`, trozos de 1 MB) solo hasta que el nodo local lo
   analiza y se borra al terminar o a las 6 horas. Sobrevive a un reinicio de Render. Para
   cuidar el 1 GB de Neon: 50 MB por video y 5 esperando a la vez (250 MB como máximo); con el
   cupo lleno se responde 503 y el reporte sigue con el texto.
2. **Análisis de video (RF-03, RNF-02), resuelto en la fase 6 con un trabajador local.** No
   cabe en Render gratis y Hugging Face cobra los Spaces Docker, así que corre en una PC del
   equipo que le pide los videos a la API. Límites dichos claro: la red se entrenó con medidas
   **sintéticas** (DT-04), los pesos de SuperAnimal son de uso académico y en Windows directo
   el Control inteligente de aplicaciones bloquea DLL de torchvision (por eso WSL2). Ver
   `fase-6-video.md`.
3. **Correo real (RF-05, RF-18).** Resuelto con Mailjet por HTTPS (#194; Render gratis
   bloquea SMTP). Brayan verificó que llegan los correos al confirmar, al ser rescatado y al
   ingresar al refugio (#205). Sin claves, los avisos quedan en el log y en
   `GET /reportes/{codigo}/avisos`.
4. **Carga en Render (RNF-01, RNF-14).** No se corrió contra la base real para no llenarla de
   reportes falsos. Con 0,1 CPU, el plan gratis será más lento que la laptop.
5. **Usabilidad (RNF-06).** Necesita personas reales y un cronómetro: es trabajo de campo de
   Brayan (el guion de la demostración sirve de tarea).
6. **Cifrado en reposo (RNF-08).** Render informa que cifra el disco de sus bases, pero eso no
   se pudo verificar desde aquí; el cifrado propio de la aplicación cubre el dato más sensible
   del ciudadano (su contacto).
7. **Respaldo (RNF-15).** Integrado y activo (#196, #211): Brayan creó los secretos
   `NEON_DATABASE_URL` y `RESPALDO_CLAVE` y el flujo diario está en verde. Falta cronometrar
   una restauración completa para el RTO de 4 h (guía en `docs/aprende/respaldo.md`).

## Reglas de negocio agregadas después de la v1.3.0

| ID | Qué pide (resumido) | Estado | Código | Prueba | PR |
|----|---------------------|--------|--------|--------|----|
| RN-09 | Publicar en adopción solo con ficha clínica completa, vacunación al día, concepto veterinario «apto» y esterilización realizada o programada (ERS v5.0) | **Implementada** (#558): la regla vive en el dominio y la API responde 409 con lo que falta. «Ficha completa» = estado de salud escrito y al menos una nota del veterinario. Una esterilización programada vale si la fecha es hoy o futura. Solo el veterinario cambia el concepto (con quién y cuándo) y la esterilización programada (migración `0045`), y queda en la bitácora con el valor anterior y el nuevo. Los animales publicados antes de la regla no se despublican solos | `app/adopciones/requisitos.py`, `ServicioFichas.actualizar_salud`, `PUT /refugio/animales/{id}/requisitos-salud`, `GET …/requisitos-adopcion` | `test_requisitos_adopcion.py`, `test_requisitos_adopcion_api.py`, `test_cupos_contrato.py`, `test_publicados_sin_rn09.py`, e2e `requisitos-adopcion.spec.mjs` | #558 |

## Entregables de las tareas de cierre (después de la v1.1.0)

No son requisitos nuevos del ERS: mejoran la presentación y la operación de los que ya están.

| Entregable | Requisito que apoya | Dónde | Pruebas | Issue / PR |
|---|---|---|---|---|
| Scripts del nodo de video (WSL/Ubuntu) | RF-03, RNF-02 | `servicios/video/instalar_nodo.sh`, `arrancar_nodo.sh` | `test_video_nodo.py` | #143 / #144 |
| Página de inicio pública | RF-01 (entrada al reporte), RNF-07, RNF-11 | `app/inicio/` | `test_inicio.py` | #145 / #146 |
| Revisión de accesibilidad en el CI | RNF-11 | `scripts/accesibilidad/`, paso «Accesibilidad» del CI | `revisar.mjs` (axe-core + Lighthouse) | #147 / #148 |
| DT-09: registro de adoptantes con límite por IP y sin revelar correos | RNF-05, RNF-08 | `app/usuarios/intentos.py`, `POST /adoptantes` | `test_registro_adoptante.py` | #149 |
| Perfiles de adoptante cifrados | RNF-08 | `app/adopciones/repositorio_postgres.py`, migración `0026` | `test_perfiles_cifrados.py`, `test_adoptante_perfil.py` | #149 |
| Bitácora con valor anterior y nuevo | RNF-12 | `app/bitacora/`, `_cambio` en `app/api/main.py`, migración `0027` | `test_bitacora_valores.py` | #149 |
| Migración de la base a Neon (preparada, la ejecuta Brayan) | RNF-13, RNF-15 | `scripts/operacion/migrar_a_neon.py`, `docs/aprende/migrar-a-neon.md` | `test_migrar_a_neon.py`, `test_ajustes.py` | #154 / #155 |
| Evidencias del triaje de texto con sentido clínico | RF-02, RNF-09 | `app/triaje/modelo.py` (`es_termino_clinico`), `combinado.py` | `test_modelo_triaje.py` (incluye los reportes de demostración) | #186 / #187 |
| Video temporal en PostgreSQL (trozos de 1 MB, 5 pendientes, borrado a las 6 h) | RF-01, RF-03, RNF-08 | `app/video/almacen.py` (`AlmacenEnPostgres`), migración `0028` | `test_video_almacen_postgres.py`, `test_video_trabajos.py` | #188 / #189 |
| Vista previa del video para el veterinario (cambia RNF-08): el nodo la genera con ffmpeg, la API la guarda por trozos y la sirve solo al personal; se borra a los 7 días o al cerrar el reporte | RNF-08, RF-03 | `app/video/servicio.py`, `app/api/video.py` (`/vista`, `vista.mp4`), `EscritorVistaFfmpeg`, migración `0030`, `panel/src/VideoDelReporte.tsx` | `test_video_vista.py`, `test_video_almacen_postgres.py`, `test_video_trabajador.py`, `apiVideo.test.ts` | #214 / #215 |
| La API usa la base en Neon | RNF-13 | `render.yaml` | — (configuración) | #184 |
| Manual de usuario con capturas por rol | RNF-06 (apoya la prueba con usuarios), RF de cada rol | `docs/manual-usuario.md`, `docs/manual/`, `scripts/accesibilidad/capturas.mjs` | capturas tomadas del sistema real con datos de demostración | #156 / #158 |
| PWA: grabar el video con la cámara o elegirlo de la galería | RF-01, RN-01 | `app/pwa/reportar.js`, `video.js` | `test_pwa_video.py` | #212 / #213 |
| Avisos al ciudadano al ser rescatado y al ingresar al refugio | RF-18, RN-14 | `app/avisos/`, `POST /refugio/ingresos` (`reporte`) | `test_avisos_ciudadano.py` | #204 / #205 |
| Código del reporte en el ingreso (panel) | RF-06, RF-18 | `panel/src/Refugio.tsx` | `apiRefugio.test.ts`, e2e | #206 / #207 |
| Historial del veterinario | RF-04, RF-20 | `GET /veterinario/historial`, `panel/src/Historial.tsx` | `test_historial_veterinario.py`, `apiHistorial.test.ts`, e2e | #217 / #218 |
| «Mis rescates» y hora de llegada del rescatista | RF-21, RF-22 | `GET /rescates/historial`, `panel/src/MisRescates.tsx`, migración `0031` | `test_historial_rescatista.py`, `apiMisRescates.test.ts`, e2e | #219 a #222 |
| Toda sugerencia crítica o alta trae evidencia | RF-02, RNF-09 | `app/triaje/combinado.py`, léxico de reglas | `test_modelo_triaje.py` («le grabaron un titkok») | #223 / #224 |
| Descripciones sin sentido rechazadas | RN-01 | `app/reportes/descripcion.py`, `reportar.js` | `test_descripcion.py`, `test_api.py`, e2e | #225 / #226 |
| Vista previa: diagnóstico de punta a punta y fallas visibles | RNF-08, RF-03 | `trabajador.py`, `analisis.py`, `VideoDelReporte.tsx` | `test_video_trabajador.py`, `test_video_analisis.py`, `apiVideo.test.ts` | #231 / #232 |
| Pruebas de punta a punta con Playwright en el CI | RNF-10, todos los RF del flujo de rescate | `e2e/`, job `e2e` | 8 pruebas | #233 / #234 |
| Auditoría: límites de tamaño, reportes por IP, consultas acotadas | RNF-05, RNF-01, RN-01 | `limitar_cuerpo`, `contar_reporte`, `pendientes()`, migración `0032` | `test_limites_tamano.py`, `test_limite_reportes.py`, `test_consultas_acotadas.py` | #235 a #242 |
