/* PWA ciudadana: reportar una emergencia sin cuenta (RF-01, #61) y envío sin señal (RF-12).
   Cada reporte recibe en el navegador una clave aleatoria (Idempotency-Key) y espera en
   localStorage hasta que la API responde. Si no hay señal se reintenta al volver la conexión
   (evento online), al abrir la app y cada 30 s; como la clave es la misma, la API devuelve el
   mismo código y el reporte nunca se duplica. Al enviarse se borra del teléfono.
   #125: el video opcional se sube DESPUÉS de crear el reporte, con la misma clave. Sin señal
   no se guarda en el teléfono (pesa hasta 50 MB): solo viaja el texto. */
(function () {
  'use strict';

  const PENDIENTES = 'patitas.pendientes';
  const MIN_CARACTERES = 20;  // RN-01
  const MIN_PALABRAS = 4;  // RN-01: palabras de 2 letras o más
  const VOCALES_MIN = 0.30;  // y entre 30 % y 70 % de vocales (igual que la API)
  const VOCALES_MAX = 0.70;
  const REINTENTO_MS = 30000;
  const VIDEO_MAX_SEGUNDOS = 60;  // RN-01
  const VIDEO_MAX_MB = 50;
  const $ = (id) => document.getElementById(id);
  const formulario = $('reporte');
  const descripcion = $('descripcion');
  const direccion = $('direccion');
  const botonEnviar = $('enviar');
  const mensaje = $('mensaje-reporte');
  let gps = null;  // { latitud, longitud } cuando el ciudadano comparte su ubicación
  let cadena = Promise.resolve();  // los envíos van de uno en uno
  let ultimoRechazo = '';
  let video = null;  // { archivo, segundos, mb } cuando el ciudadano adjunta un video
  // #532: la zona de atención (Cúcuta y su área metropolitana). La misma de app/config.py
  // (AREA_ATENCION); una prueba revisa que coincidan.
  const AREA = { sur: 7.72, norte: 8.30, oeste: -72.62, este: -72.38 };
  const DISPOSITIVO = 'patitas.dispositivo';

  /** #532: un identificador al azar de este teléfono, para el límite de reportes por hora. */
  function dispositivo() {
    try {
      let id = localStorage.getItem(DISPOSITIVO);
      if (!id) { id = nuevaClave(); localStorage.setItem(DISPOSITIVO, id); }
      return id;
    } catch (error) {
      return '';  // modo privado: cuenta solo la IP
    }
  }

  const dentroDelArea = (p) => p.latitud >= AREA.sur && p.latitud <= AREA.norte
    && p.longitud >= AREA.oeste && p.longitud <= AREA.este;

  // 16 bytes del generador seguro del navegador = 32 caracteres hex (funciona sin HTTPS).
  function nuevaClave() {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  // --- Cola de reportes sin enviar ---------------------------------------------------

  function leerCola() {
    try {
      const cola = JSON.parse(localStorage.getItem(PENDIENTES) || '[]');
      return Array.isArray(cola) ? cola.filter((p) => p && p.clave && p.datos) : [];
    } catch (error) {
      return [];
    }
  }

  function escribirCola(cola) {
    try {
      if (cola.length) localStorage.setItem(PENDIENTES, JSON.stringify(cola));
      else localStorage.removeItem(PENDIENTES);
      return true;
    } catch (error) {
      return false;  // modo privado o almacenamiento lleno
    }
  }

  const quitarDeLaCola = (clave) => escribirCola(leerCola().filter((p) => p.clave !== clave));

  // Resultado: { tipo: 'enviado', codigo } | { tipo: 'rechazado', detalle } | { tipo: 'esperar' }
  // «piloto» (#258): el reporte de prueba va a /piloto/reportes con el token; la cola sin señal
  // siempre manda a /reportes, así un reporte real guardado nunca se va por la prueba.
  async function enviar(pendiente, piloto) {
    let respuesta;
    try {
      respuesta = await fetch(piloto ? '/piloto/reportes' : '/reportes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json', Accept: 'application/json',
          'Idempotency-Key': pendiente.clave,
          ...(dispositivo() ? { 'X-Dispositivo': dispositivo() } : {}),
          ...(piloto ? { 'X-Piloto': window.PatitasPiloto.token } : {}),
        },
        body: JSON.stringify(pendiente.datos),
      });
    } catch (error) {
      return { tipo: 'esperar' };  // sin señal
    }
    if (respuesta.ok) return { tipo: 'enviado', codigo: (await respuesta.json()).codigo };
    if (respuesta.status === 422 || respuesta.status === 429) {  // #532: 429, el límite por hora
      const cuerpo = await respuesta.json().catch(() => ({}));
      const detalle = typeof cuerpo.detail === 'string' ? cuerpo.detail : 'Revisa los datos del reporte.';
      return { tipo: 'rechazado', detalle };
    }
    return { tipo: 'esperar' };  // servidor caído u ocupado: se reintenta luego
  }

  async function vaciarCola() {
    const resultados = new Map();
    for (const pendiente of leerCola()) {
      const resultado = await enviar(pendiente);
      resultados.set(pendiente.clave, resultado);
      if (resultado.tipo === 'esperar') break;  // sin señal: los demás tampoco saldrían
      quitarDeLaCola(pendiente.clave);
      // #532: la foto viaja guardada con el reporte (también el que se guardó sin señal).
      if (resultado.tipo === 'enviado' && pendiente.foto) {
        resultado.notaFoto = await subirFoto(resultado.codigo, pendiente.clave, aBlobDesdeDatos(pendiente.foto));
      }
    }
    return resultados;
  }

  function enviarPendientes() {
    cadena = cadena.then(vaciarCola, vaciarCola);
    return cadena;
  }

  // Reintento automático (al volver la señal, al abrir la app y cada 30 s mientras haya cola).
  async function reintentar() {
    if (!leerCola().length) return;
    const resultados = await enviarPendientes();
    const enviados = [];
    for (const resultado of resultados.values()) {
      if (resultado.tipo === 'enviado') enviados.push(resultado.codigo);
      if (resultado.tipo === 'rechazado') ultimoRechazo = resultado.detalle;
    }
    pintarPendientes();
    if (enviados.length) {
      avisar('');  // el aviso «Sin señal…» ya no aplica
      const ultimo = enviados[enviados.length - 1];
      const otros = enviados.slice(0, -1);
      window.Patitas.mostrarCodigo(ultimo, otros.length
        ? 'Volvió la señal y se enviaron tus reportes guardados. Los otros códigos: ' + otros.join(', ') + '.'
        : 'Volvió la señal y tu reporte guardado ya se envió.');
    }
  }

  function pintarPendientes() {
    const caja = $('pendientes');
    const n = leerCola().length;
    const partes = [];
    if (n) {
      partes.push(document.createTextNode(n === 1
        ? 'Tienes 1 reporte guardado sin enviar. Se enviará solo cuando vuelva la señal.'
        : 'Tienes ' + n + ' reportes guardados sin enviar. Se enviarán solos cuando vuelva la señal.'));
      const boton = document.createElement('button');
      boton.type = 'button';
      boton.className = 'ds-btn ds-btn--chico';
      boton.textContent = 'Reintentar ahora';
      boton.addEventListener('click', reintentar);
      partes.push(boton);
    }
    if (ultimoRechazo) {
      const linea = document.createElement('span');
      linea.className = 'err-campo';
      linea.textContent = 'Un reporte guardado no se pudo enviar: ' + ultimoRechazo;
      partes.push(linea);
    }
    caja.replaceChildren(...partes);
    caja.hidden = partes.length === 0;
  }

  // --- Formulario (P-01) -------------------------------------------------------------

  function errorEn(campo, idError, texto) {
    const caja = $(idError);
    caja.textContent = texto || '';
    caja.hidden = !texto;
    if (texto) campo.setAttribute('aria-invalid', 'true');
    else campo.removeAttribute('aria-invalid');
  }

  function avisar(texto, esError) {
    mensaje.textContent = texto;
    mensaje.classList.toggle('ds-msg--error', Boolean(esError));
    mensaje.hidden = !texto;
  }

  // #428: como el prototipo, dice cuánto falta para el mínimo de RN-01.
  function contar() {
    const n = descripcion.value.trim().length;
    const falta = MIN_CARACTERES - n;
    $('contador').textContent = (falta > 0
      ? 'Faltan ' + falta + ' caracteres (mínimo ' + MIN_CARACTERES + ')'
      : '¡Listo! Ya puedes seguir') + ' · ' + descripcion.value.length + '/500';
    $('contador').classList.toggle('listo', falta <= 0);
  }

  function conSentido(texto) {
    const t = texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if ((t.match(/\p{L}{2,}/gu) || []).length < MIN_PALABRAS) return false;
    const letras = t.match(/\p{L}/gu) || [];
    const proporcion = letras.filter((c) => 'aeiou'.includes(c)).length / letras.length;
    return proporcion >= VOCALES_MIN && proporcion <= VOCALES_MAX;
  }

  // #428: una validación por paso (pasos.js las usa al tocar «Siguiente»); al enviar, todas.
  function validarDescripcion(enfocar) {
    const texto = descripcion.value.trim();
    const corta = texto.length < MIN_CARACTERES;
    const sinSentido = !corta && !conSentido(texto);
    errorEn(descripcion, 'error-descripcion', corta
      ? 'Describe un poco más: mínimo ' + MIN_CARACTERES + ' caracteres.'
      : sinSentido ? 'Describe con palabras qué le pasa al animal.' : '');
    if ((corta || sinSentido) && enfocar) descripcion.focus();
    return !corta && !sinSentido;
  }

  /** #532: lo que falta del punto, o '' si está bien (el texto de referencia no cuenta). */
  function faltaPunto() {
    if (!gps) return 'Marca en el mapa dónde está o usa tu GPS';
    return dentroDelArea(gps) ? '' : 'Ese punto está fuera de nuestra zona de atención';
  }

  function validarUbicacion(enfocar) {
    const falta = faltaPunto();
    errorEn($('usar-gps'), 'error-punto', falta);
    if (falta && enfocar) $('usar-gps').focus();
    return !falta;
  }

  /** #532: al menos una foto o un video. */
  function validarEvidencia(enfocar) {
    const falta = !foto && !video;
    errorEn($('elegir-foto'), 'error-evidencia', falta ? 'Adjunta una foto o un video del animal.' : '');
    if (falta && enfocar) $('elegir-foto').focus();
    return !falta;
  }
  const avisarEvidencia = () => {
    if (foto || video) errorEn($('elegir-foto'), 'error-evidencia', '');
    document.dispatchEvent(new CustomEvent('patitas:evidencia'));
  };

  function validarContacto(enfocar) {
    const sinPermiso = $('contacto').value.trim() !== '' && !$('autoriza-contacto').checked;
    errorEn($('contacto'), 'error-contacto', sinPermiso
      ? 'Marca la autorización o deja el contacto vacío.' : '');
    if (sinPermiso && enfocar) $('autoriza-contacto').focus();
    return !sinPermiso;
  }

  function validar() {
    const bien = [validarDescripcion(false), validarUbicacion(false), validarEvidencia(false),
                  validarContacto(false)];
    const primero = bien.indexOf(false);
    if (primero >= 0) {
      document.dispatchEvent(new CustomEvent('patitas:invalido', { detail: { paso: [1, 2, 3, 4][primero] } }));
      [descripcion, $('usar-gps'), $('elegir-foto'), $('autoriza-contacto')][primero].focus();
    }
    return primero < 0;
  }

  // --- Video opcional (#125) ---------------------------------------------------------

  function duracion(archivo) {
    return new Promise((resolver) => {
      const url = URL.createObjectURL(archivo);
      const elemento = document.createElement('video');
      const fin = (valor) => { URL.revokeObjectURL(url); resolver(valor); };
      elemento.preload = 'metadata';
      elemento.addEventListener('loadedmetadata', () => fin(elemento.duration), { once: true });
      elemento.addEventListener('error', () => fin(null), { once: true });
      elemento.src = url;
    });
  }

  const TEXTO_VIDEO = 'Máximo 60 segundos y 50 MB. Grábalo de lado, que se vea el animal completo.';
  const { MAX_SEGUNDOS, validarVideo, formatoTiempo } = window.PatitasVideo;
  let grabacion = null;  // { flujo, grabador, trozos, temporizador, inicio } mientras se graba
  let urlVista = null;

  // Valida (RN-01: 60 s y 50 MB) y deja el video listo para subir. Devuelve true si sirve.
  async function aceptarVideo(archivo, segundosConocidos) {
    video = null;
    if (window.PatitasDetector) window.PatitasDetector.quitarVideo();  // #532
    errorEn($('video'), 'error-video', '');
    // El MediaRecorder de algunos navegadores no escribe la duración: vale la del reloj.
    let segundos = await duracion(archivo);
    if (!isFinite(segundos) && segundosConocidos) segundos = segundosConocidos;
    const problema = validarVideo(segundos, archivo.size);
    if (problema) {
      errorEn($('video'), 'error-video', problema);
      $('info-video').textContent = TEXTO_VIDEO;
      return false;
    }
    const mb = archivo.size / (1024 * 1024);
    video = { archivo, segundos: Math.ceil(segundos), mb: Math.round(mb * 10) / 10 };
    const peso = mb < 1 ? Math.max(1, Math.round(archivo.size / 1024)) + ' KB' : video.mb + ' MB';
    $('info-video').textContent = 'Video listo: ' + video.segundos + ' s · ' + peso + '.';
    // #532: la vista previa con el detector y el medidor de calidad (la de la grabadora se oculta).
    $('vista-video').hidden = true;
    if (window.PatitasDetector) window.PatitasDetector.mostrarVideo(archivo, video.segundos);
    avisarEvidencia();
    return true;
  }

  async function elegirVideo(evento) {
    const campo = evento.target;
    const archivo = campo.files && campo.files[0];
    campo.value = '';  // permite elegir el mismo archivo otra vez
    if (!archivo) return;
    cerrarGrabadora();
    await aceptarVideo(archivo, 0);
  }

  function cerrarGrabadora() {
    if (grabacion) {
      clearInterval(grabacion.temporizador);
      grabacion.descartar = true;
      if (grabacion.grabador.state !== 'inactive') grabacion.grabador.stop();
      grabacion.flujo.getTracks().forEach((pista) => pista.stop());
      grabacion = null;
    }
    const vista = $('vista-video');
    vista.pause();
    vista.srcObject = null;
    vista.removeAttribute('src');
    vista.controls = false;
    if (urlVista) { URL.revokeObjectURL(urlVista); urlVista = null; }
    $('grabadora').hidden = true;
  }

  function terminarGrabacion() {
    const actual = grabacion;
    if (!actual || actual.grabador.state === 'inactive') return;
    clearInterval(actual.temporizador);
    actual.grabador.stop();  // el evento «stop» arma el archivo
  }

  async function grabarVideo() {
    errorEn($('video'), 'error-video', '');
    video = null;
    if (!window.MediaRecorder || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      $('video-camara').click();  // sin MediaRecorder: la cámara del teléfono
      return;
    }
    cerrarGrabadora();
    if (window.PatitasDetector) window.PatitasDetector.quitarVideo();  // #532
    $('vista-video').hidden = false;
    let flujo;
    try {
      flujo = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } }, audio: false });
    } catch (error) {
      errorEn($('video'), 'error-video', 'No pudimos abrir la cámara. Revisa el permiso o '
        + 'elige un video de la galería.');
      return;
    }
    const grabador = new MediaRecorder(flujo);
    const estado = { flujo, grabador, trozos: [], temporizador: null, inicio: Date.now(),
                     descartar: false };
    grabacion = estado;
    grabador.addEventListener('dataavailable', (e) => { if (e.data.size) estado.trozos.push(e.data); });
    grabador.addEventListener('stop', async () => {
      const segundos = (Date.now() - estado.inicio) / 1000;
      flujo.getTracks().forEach((pista) => pista.stop());
      if (estado.descartar) return;
      const archivo = new Blob(estado.trozos, { type: grabador.mimeType || 'video/webm' });
      const vista = $('vista-video');
      vista.srcObject = null;
      urlVista = URL.createObjectURL(archivo);
      vista.src = urlVista;
      vista.controls = true;
      $('detener-video').hidden = true;
      $('repetir-video').hidden = false;
      await aceptarVideo(archivo, Math.min(segundos, MAX_SEGUNDOS));
    });
    const vista = $('vista-video');
    vista.srcObject = flujo;
    vista.controls = false;
    vista.play().catch(() => {});
    $('grabadora').hidden = false;
    $('detener-video').hidden = false;
    $('repetir-video').hidden = true;
    $('contador-video').textContent = formatoTiempo(0);
    $('info-video').textContent = 'Grabando… se detiene solo a los ' + MAX_SEGUNDOS + ' s.';
    grabador.start();
    estado.temporizador = setInterval(() => {
      const pasados = (Date.now() - estado.inicio) / 1000;
      $('contador-video').textContent = formatoTiempo(pasados);
      if (pasados >= MAX_SEGUNDOS) terminarGrabacion();
    }, 250);
  }

  // --- #504: foto opcional del reporte -----------------------------------------------------
  // El canvas copia solo los píxeles: la foto sale reducida (1280 px como máximo), como JPEG de
  // ~200 KB y sin metadatos EXIF (incluido el GPS del teléfono). Se sube con la misma clave.
  const LADO_MAXIMO = 1280;
  const PESO_OBJETIVO = 200 * 1024;
  const TEXTO_FOTO = 'Opcional. Se envía más liviana y sin los datos de ubicación de la foto.';
  let foto = null;  // Blob ya reducido

  function aBlob(lienzo, calidad) {
    return new Promise((listo, falla) => lienzo.toBlob((b) => (b ? listo(b) : falla(new Error('foto'))),
      'image/jpeg', calidad));
  }

  async function prepararFoto(archivo) {
    const imagen = await createImageBitmap(archivo, { imageOrientation: 'from-image' });
    const escala = Math.min(1, LADO_MAXIMO / Math.max(imagen.width, imagen.height));
    const lienzo = document.createElement('canvas');
    lienzo.width = Math.max(1, Math.round(imagen.width * escala));
    lienzo.height = Math.max(1, Math.round(imagen.height * escala));
    lienzo.getContext('2d').drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
    imagen.close();
    let blob = await aBlob(lienzo, 0.82);
    for (const calidad of [0.7, 0.6, 0.5]) {
      if (blob.size <= PESO_OBJETIVO) break;
      blob = await aBlob(lienzo, calidad);
    }
    return blob;
  }

  async function elegirFoto(evento) {
    const archivo = evento.target.files && evento.target.files[0];
    evento.target.value = '';
    if (!archivo) return;
    try {
      foto = await prepararFoto(archivo);
      $('info-foto').textContent = 'Foto lista: ' + Math.max(1, Math.round(foto.size / 1024)) + ' KB.';
      $('quitar-foto').hidden = false;
      avisarEvidencia();
      if (window.PatitasDetector) window.PatitasDetector.analizarFoto(foto);  // #532
    } catch (error) {
      foto = null;
      $('info-foto').textContent = 'No pudimos leer esa foto. Prueba con otra.';
    }
  }

  function quitarFoto() {
    foto = null;
    $('info-foto').textContent = TEXTO_FOTO;
    $('quitar-foto').hidden = true;
    if (window.PatitasDetector) window.PatitasDetector.quitarFoto();  // #532
    document.dispatchEvent(new CustomEvent('patitas:evidencia'));
  }

  // #532: la foto (~200 KB) se guarda con el reporte para enviarla también si se guardó sin señal.
  const aDatos = (blob) => new Promise((listo, falla) => {
    const lector = new FileReader();
    lector.onload = () => listo(lector.result);
    lector.onerror = () => falla(lector.error);
    lector.readAsDataURL(blob);
  });
  function aBlobDesdeDatos(datos) {
    const [cabeza, base64] = datos.split(',');
    const binario = atob(base64);
    const bytes = new Uint8Array(binario.length);
    for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
    return new Blob([bytes], { type: cabeza.slice(5, cabeza.indexOf(';')) || 'image/jpeg' });
  }

  async function subirFoto(codigo, clave, blob) {
    try {
      const respuesta = await fetch('/reportes/' + encodeURIComponent(codigo) + '/foto', {
        method: 'POST', headers: { 'Idempotency-Key': clave, 'Content-Type': 'image/jpeg' }, body: blob,
      });
      if (respuesta.ok) return 'Foto recibida.';
      const cuerpo = await respuesta.json().catch(() => ({}));
      if (typeof cuerpo.detail === 'string') return cuerpo.detail;
    } catch (error) { /* sin señal: abajo */ }
    return 'No pudimos subir la foto; tu reporte sí llegó.';
  }

  async function subirVideo(codigo, clave, elegido) {
    try {
      const respuesta = await fetch('/reportes/' + encodeURIComponent(codigo) + '/video', {
        method: 'POST',
        headers: { 'Idempotency-Key': clave, 'Content-Type': elegido.archivo.type || 'video/mp4' },
        body: elegido.archivo,
      });
      if (respuesta.ok) return 'Video recibido, se está analizando.';
      const cuerpo = await respuesta.json().catch(() => ({}));
      if (typeof cuerpo.detail === 'string') return cuerpo.detail;
    } catch (error) { /* sin señal: abajo */ }
    return 'No pudimos subir el video; tu reporte sí llegó y se atiende con la descripción.';
  }

  function datosDelFormulario() {
    const datos = { descripcion: descripcion.value.trim() };
    if (direccion.value.trim()) datos.direccion = direccion.value.trim();
    if (gps) { datos.latitud = gps.latitud; datos.longitud = gps.longitud; }
    if (foto) datos.con_foto = true;  // #532: el servidor exige foto o video (la foto se sube después)
    // #532: lo que vio el detector en el teléfono (o «sin_analizar» si no cargó).
    datos.deteccion = window.PatitasDetector ? window.PatitasDetector.resultado() : { animal: 'sin_analizar' };
    if ($('barrio').value) datos.barrio = $('barrio').value;  // #528: ya no se envía la comuna
    if (video) { datos.video_segundos = video.segundos; datos.video_mb = video.mb; }
    // RF-18: el contacto solo viaja si la persona marcó la autorización.
    if ($('contacto').value.trim() && $('autoriza-contacto').checked) {
      datos.contacto = $('contacto').value.trim();
      datos.autoriza_contacto = true;
    }
    return datos;
  }

  function limpiar() {
    formulario.reset();
    gps = null;
    video = null;
    quitarFoto();  // #504
    cerrarGrabadora();
    if (window.PatitasDetector) window.PatitasDetector.quitarVideo();  // #532
    errorEn($('video'), 'error-video', '');
    $('info-video').textContent = TEXTO_VIDEO;
    pintarGps('', 'Usar mi GPS', 'Lo más rápido y preciso');
    contar();
    document.dispatchEvent(new CustomEvent('patitas:limpio'));
  }

  formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    avisar('');
    if (!validar()) return;
    // #532: sin señal solo se puede guardar la foto (un video pesa demasiado para el teléfono).
    if (navigator.onLine === false && !foto) {
      avisar('Sin señal no podemos guardar el video en el teléfono. Adjunta una foto para guardar '
        + 'el reporte y enviarlo solo al volver la señal.', true);
      return;
    }
    const pendiente = { clave: nuevaClave(), datos: datosDelFormulario(),
                        guardado_en: new Date().toISOString(),
                        foto: foto ? await aDatos(foto).catch(() => null) : null };
    const piloto = Boolean(window.PatitasPiloto && window.PatitasPiloto.activo);
    // Primero se guarda: si la señal se cae a mitad del envío, el reporte no se pierde. Uno de
    // prueba (piloto) nunca entra a la cola: no debe poder enviarse después como real.
    const guardado = !piloto && escribirCola([...leerCola(), pendiente]);
    const elegido = video;
    const fotoElegida = foto;  // #504
    botonEnviar.disabled = true;
    botonEnviar.textContent = 'Enviando…';
    const tardando = window.Patitas.DESPERTANDO + ' Tu reporte no se pierde.';
    const yaRespondio = window.Patitas.avisarSiTarda(() => avisar(tardando));
    try {
      const resultado = guardado
        ? (await enviarPendientes()).get(pendiente.clave) || { tipo: 'esperar' }
        : await enviar(pendiente, piloto);
      if (resultado.tipo === 'enviado' && piloto) {
        limpiar();  // sin video: la prueba mide solo el reporte
        window.PatitasPiloto.alRecibirCodigo(resultado.codigo);
      } else if (resultado.tipo === 'enviado') {
        limpiar();
        window.Patitas.mostrarCodigo(resultado.codigo, elegido ? 'Subiendo…' : '');
        const notas = [];
        // La foto ya subió con la cola (#532); en modo piloto no hay cola: se sube aquí.
        if (resultado.notaFoto) notas.push(resultado.notaFoto);
        else if (fotoElegida && !guardado) notas.push(await subirFoto(resultado.codigo, pendiente.clave, fotoElegida));
        if (elegido) notas.push(await subirVideo(resultado.codigo, pendiente.clave, elegido));
        if (notas.length) window.Patitas.mostrarCodigo(resultado.codigo, notas.join(' '));
      } else if (resultado.tipo === 'rechazado') {
        avisar(resultado.detalle, true);  // el texto sigue en el formulario para corregirlo
      } else if (guardado) {
        limpiar();  // ya está en la cola: así no se envía dos veces con otra clave
        avisar('Sin señal: guardamos tu reporte en este teléfono y lo enviaremos solo '
          + 'cuando vuelva la conexión. Mantén la app abierta o vuelve a abrirla después.'
          + (elegido ? ' El video no se guarda en el teléfono: se enviarán el texto y la foto.' : ''));
      } else {
        avisar('Sin señal y este navegador no permite guardar el reporte. '
          + 'Intenta de nuevo cuando vuelva la conexión.', true);
      }
    } finally {
      yaRespondio();
      if (mensaje.textContent === tardando) avisar('');
      botonEnviar.disabled = false;
      botonEnviar.textContent = 'Enviar reporte';
      pintarPendientes();
    }
  });

  descripcion.addEventListener('input', contar);
  $('video').addEventListener('change', elegirVideo);
  $('foto').addEventListener('change', elegirFoto);  // #504
  $('elegir-foto').addEventListener('click', () => $('foto').click());
  $('quitar-foto').addEventListener('click', quitarFoto);
  $('video-camara').addEventListener('change', elegirVideo);
  $('elegir-video').addEventListener('click', () => $('video').click());
  $('grabar-video').addEventListener('click', grabarVideo);
  $('detener-video').addEventListener('click', terminarGrabacion);
  $('repetir-video').addEventListener('click', () => { cerrarGrabadora(); grabarVideo(); });
  direccion.addEventListener('input', () => {
    if (direccion.value.trim()) errorEn(direccion, 'error-ubicacion', '');
  });

  // #428: el botón grande del GPS tiene título y subtítulo, y un estado para su color.
  function pintarGps(estado, titulo, detalle) {
    $('usar-gps').dataset.estado = estado;
    $('gps-titulo').textContent = titulo;
    $('estado-gps').textContent = detalle;
  }

  /** Ubicación tomada por el GPS o puesta en el mapa (parte 5). */
  function ponerUbicacion(latitud, longitud, detalle) {
    gps = { latitud, longitud };
    pintarGps('ok', 'Ubicación tomada', detalle);
    errorEn(direccion, 'error-ubicacion', '');
    document.dispatchEvent(new CustomEvent('patitas:ubicacion', { detail: { latitud, longitud } }));
  }

  $('usar-gps').addEventListener('click', () => {
    if (!('geolocation' in navigator)) {
      pintarGps('error', 'Usar mi GPS', 'Este teléfono no permite usar el GPS: escribe la dirección.');
      return;
    }
    pintarGps('buscando', 'Buscando tu ubicación…', 'Un momento');
    navigator.geolocation.getCurrentPosition((posicion) => {
      ponerUbicacion(posicion.coords.latitude, posicion.coords.longitude,
                     'Precisión: unos ' + Math.round(posicion.coords.accuracy) + ' metros');
    }, () => {
      pintarGps('error', 'Usar mi GPS', 'No pudimos usar el GPS: escribe la dirección.');
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  });

  // Lo que pasos.js (y el mapa) necesitan del formulario, sin tocar su lógica.
  window.PatitasReporte = {
    validarDescripcion, validarUbicacion, validarEvidencia, validarContacto, ponerUbicacion, contar,
    faltaPunto, ubicacion: () => gps, video: () => video, foto: () => foto,
  };

  window.addEventListener('online', reintentar);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') reintentar();
  });
  window.addEventListener('storage', (evento) => {  // otra pestaña envió o guardó
    if (evento.key === PENDIENTES) pintarPendientes();
  });
  setInterval(reintentar, REINTENTO_MS);

  contar();
  pintarPendientes();
  reintentar();
})();
