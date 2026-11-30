/* Detector de perro o gato en el teléfono (#532): COCO-SSD (lite_mobilenet_v2, pesos cuantizados)
   sobre TensorFlow.js, los dos copiados en vendor/ (licencia Apache-2.0). Corre en el navegador:
   la foto y el video NO se envían a ningún otro servicio para esto. Se carga solo al llegar al
   paso «Foto o video». Si no carga, el resultado es «sin_analizar» y nada se bloquea.
   - Foto: «Analizando…» (línea de escáner) y luego el recuadro de cada perro o gato.
   - Video: mientras se reproduce, cada ~0,4 s, el recuadro sigue al animal y se mide la calidad
     (animal visible, luz, nitidez y duración). Se analiza en pequeño (≤ 320 px) y, si el teléfono
     tarda más de 300 ms por cuadro, se analiza menos seguido.
   Textos con textContent; nunca HTML con datos. */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const UMBRAL = 0.5;  // confianza mínima para decir «vemos un perro/gato»
  const CLASES = { dog: 'perro', cat: 'gato' };
  const NOMBRE = { perro: 'Perro', gato: 'Gato' };
  const LILA = '#7A5AF8';
  const LADO_ANALISIS = 320;
  const INTERVALO_MS = 400;
  const LENTO_MS = 300;
  let cargando = null;
  let foto = { animal: 'sin_analizar', confianza: null, cajas: [] };
  let video = null;  // { animal, confianza, visible, luz, nitidez, duracion }
  let reproduccion = null;  // estado del análisis del video en curso

  function script(src) {
    return new Promise((listo, falla) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = listo;
      s.onerror = falla;
      document.head.appendChild(s);
    });
  }

  /** El modelo, o null si no se pudo cargar (sin señal la primera vez, navegador viejo…). */
  function cargar() {
    if (!cargando) {
      const estado = $('detector-estado');
      estado.hidden = false;
      estado.textContent = 'Preparando el detector…';
      cargando = (async () => {
        try {
          if (!window.tf) await script('vendor/tfjs/tf.es2017.min.js');
          if (!window.cocoSsd) await script('vendor/coco-ssd/coco-ssd.min.js');
          const modelo = await window.cocoSsd.load({ base: 'lite_mobilenet_v2',
            modelUrl: 'vendor/coco-ssd/modelo/model.json' });
          estado.hidden = true;
          return modelo;
        } catch (error) {
          estado.textContent = 'No pudimos preparar el detector; igual puedes enviar el reporte.';
          return null;
        }
      })();
    }
    return cargando;
  }

  async function animales(modelo, fuente) {
    const todas = await modelo.detect(fuente, 10, 0.3);
    return todas.filter((p) => CLASES[p.class])
      .map((p) => ({ clase: CLASES[p.class], score: p.score, caja: p.bbox }));
  }

  /** Recuadros lilas redondeados con su etiqueta («Perro 87 %»), a la escala del dibujo. */
  function dibujar(lienzo, detecciones, escala, desplazamiento = [0, 0]) {
    const ctx = lienzo.getContext('2d');
    ctx.clearRect(0, 0, lienzo.width, lienzo.height);
    ctx.lineWidth = 3;
    ctx.strokeStyle = LILA;
    ctx.font = '700 14px Nunito, system-ui, sans-serif';
    for (const d of detecciones.filter((x) => x.score >= UMBRAL)) {
      const [x, y, w, h] = d.caja;
      const X = desplazamiento[0] + x * escala;
      const Y = desplazamiento[1] + y * escala;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(X, Y, w * escala, h * escala, 10);
      else ctx.rect(X, Y, w * escala, h * escala);
      ctx.stroke();
      const texto = NOMBRE[d.clase] + ' ' + Math.round(d.score * 100) + ' %';
      const ancho = ctx.measureText(texto).width + 14;
      ctx.fillStyle = LILA;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(X, Math.max(0, Y - 24), ancho, 22, 8); else ctx.rect(X, Math.max(0, Y - 24), ancho, 22);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(texto, X + 7, Math.max(0, Y - 24) + 16);
    }
  }

  const mejor = (detecciones) => detecciones.reduce((a, b) => (!a || b.score > a.score ? b : a), null);

  // --- Foto -------------------------------------------------------------------------------
  async function analizarFoto(blob) {
    const caja = $('foto-vista');
    const img = $('foto-previa');
    const lienzo = $('foto-lienzo');
    const resultado = $('foto-resultado');
    foto = { animal: 'sin_analizar', confianza: null, cajas: [] };
    $('foto-acciones').hidden = true;
    resultado.textContent = 'Analizando…';
    resultado.className = 'detector-resultado';
    caja.hidden = false;
    caja.classList.add('analizando');
    if (img.src) URL.revokeObjectURL(img.src);
    img.src = URL.createObjectURL(blob);
    await img.decode().catch(() => {});
    // Se analiza una copia en un canvas (≤ 640 px): con un <img>, TensorFlow.js usa el tamaño en
    // pantalla y los recuadros no coincidirían con la foto.
    const escala = Math.min(1, 640 / Math.max(img.naturalWidth, img.naturalHeight, 1));
    const fuente = document.createElement('canvas');
    fuente.width = Math.max(1, Math.round(img.naturalWidth * escala));
    fuente.height = Math.max(1, Math.round(img.naturalHeight * escala));
    fuente.getContext('2d').drawImage(img, 0, 0, fuente.width, fuente.height);
    lienzo.width = fuente.width;
    lienzo.height = fuente.height;
    lienzo.getContext('2d').clearRect(0, 0, lienzo.width, lienzo.height);
    const modelo = await cargar();
    const minimo = new Promise((listo) => setTimeout(listo, 900));  // que se alcance a ver
    if (!modelo) {
      await minimo;
      caja.classList.remove('analizando');
      resultado.textContent = 'No pudimos analizar la foto, pero sí se enviará.';
      return;
    }
    const detecciones = await animales(modelo, fuente).catch(() => []);
    await minimo;
    caja.classList.remove('analizando');
    dibujar(lienzo, detecciones, 1);
    const top = mejor(detecciones);
    const visto = top && top.score >= UMBRAL;
    foto = {
      animal: visto ? top.clase : 'ninguno', confianza: top ? round2(top.score) : null,
      cajas: detecciones.filter((d) => d.score >= UMBRAL).slice(0, 10).map((d) => ({
        clase: d.clase, score: round2(d.score), x: round4(d.caja[0] / fuente.width),
        y: round4(d.caja[1] / fuente.height), w: round4(d.caja[2] / fuente.width),
        h: round4(d.caja[3] / fuente.height) })),
    };
    if (visto) {
      resultado.textContent = '✓ Vemos un ' + top.clase;
      resultado.className = 'detector-resultado detector-resultado--bien';
    } else {
      resultado.textContent = 'No vemos un perro o gato en la foto. ¿Quieres tomar otra?';
      resultado.className = 'detector-resultado detector-resultado--aviso';
      $('foto-acciones').hidden = false;
    }
  }

  function quitarFoto() {
    foto = { animal: 'sin_analizar', confianza: null, cajas: [] };
    $('foto-vista').hidden = true;
    $('foto-acciones').hidden = true;
  }

  // --- Video ------------------------------------------------------------------------------
  const pequeno = document.createElement('canvas');
  const gris = document.createElement('canvas');

  /** Brillo medio (0-255) y varianza del Laplaciano (nitidez) del cuadro, en 96 px. */
  function medirCuadro(elemento) {
    const lado = 96;
    const alto = Math.max(1, Math.round(lado * elemento.videoHeight / elemento.videoWidth));
    gris.width = lado;
    gris.height = alto;
    const ctx = gris.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(elemento, 0, 0, lado, alto);
    const { data } = ctx.getImageData(0, 0, lado, alto);
    const l = new Float32Array(lado * alto);
    let suma = 0;
    for (let i = 0; i < l.length; i++) {
      l[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
      suma += l[i];
    }
    let s = 0;
    let s2 = 0;
    let n = 0;
    for (let y = 1; y < alto - 1; y++) {
      for (let x = 1; x < lado - 1; x++) {
        const i = y * lado + x;
        const v = l[i - 1] + l[i + 1] + l[i - lado] + l[i + lado] - 4 * l[i];
        s += v;
        s2 += v * v;
        n++;
      }
    }
    const media = n ? s / n : 0;
    return { brillo: suma / l.length, laplaciano: n ? s2 / n - media * media : 0 };
  }

  /** Notas de 0 a 1 y consejos concretos. Rangos: luz 50–210, nitidez ≥ 40, ≥ 3 s, animal ≥ 40 %. */
  function calidad(r, segundos) {
    const brillo = r.cuadros ? r.brillo / r.cuadros : 0;
    const laplaciano = r.cuadros ? r.laplaciano / r.cuadros : 0;
    const visible = r.cuadros ? r.conAnimal / r.cuadros : 0;
    const notas = { visible, luz: clamp(1 - Math.abs(brillo - 128) / 128),
                    nitidez: clamp(laplaciano / 150), duracion: clamp(segundos / 10) };
    const consejos = [];
    if (brillo < 50) consejos.push('Está muy oscuro');
    if (brillo > 210) consejos.push('Hay demasiada luz');
    if (laplaciano < 40) consejos.push('Se ve movido, intenta quieto');
    if (visible < 0.4) consejos.push('El animal casi no aparece');
    if (segundos < 3) consejos.push('El video es muy corto');
    return { notas, consejos, sirve: consejos.length === 0 };
  }

  function pintarMedidor(r, segundos) {
    const { notas, consejos, sirve } = calidad(r, segundos);
    for (const [nombre, valor] of Object.entries(notas)) {
      const barra = $('calidad-' + nombre);
      barra.style.setProperty('--nota', Math.round(valor * 100) + '%');
      barra.setAttribute('aria-valuenow', String(Math.round(valor * 100)));
    }
    const texto = $('video-veredicto');
    texto.textContent = sirve ? '✓ Este video sirve' : consejos.join(' · ') + '. Igual puedes enviarlo así.';
    texto.className = 'detector-resultado ' + (sirve ? 'detector-resultado--bien' : 'detector-resultado--aviso');
    video = { animal: r.mejor && r.mejor.score >= UMBRAL ? r.mejor.clase : 'ninguno',
              confianza: r.mejor ? round2(r.mejor.score) : null, visible: round2(notas.visible),
              luz: round2(notas.luz), nitidez: round2(notas.nitidez), duracion: round2(notas.duracion) };
  }

  /** Dónde queda el video dentro de su caja (object-fit: contain) para dibujar a escala. */
  function encaje(elemento) {
    const escala = Math.min(elemento.clientWidth / elemento.videoWidth, elemento.clientHeight / elemento.videoHeight);
    return { escala, dx: (elemento.clientWidth - elemento.videoWidth * escala) / 2,
             dy: (elemento.clientHeight - elemento.videoHeight * escala) / 2 };
  }

  async function analizarVideo(elemento, segundos) {
    const modelo = await cargar();
    $('video-calidad').hidden = false;
    if (!modelo) { $('video-veredicto').textContent = 'No pudimos analizar el video, pero sí se enviará.'; return; }
    const r = { cuadros: 0, conAnimal: 0, brillo: 0, laplaciano: 0, mejor: null, intervalo: INTERVALO_MS };
    reproduccion = r;
    const lienzo = $('video-lienzo');
    async function paso() {
      if (reproduccion !== r || elemento.paused || elemento.ended || !elemento.videoWidth) return;
      const inicio = performance.now();
      const escalaChica = Math.min(1, LADO_ANALISIS / elemento.videoWidth);
      pequeno.width = Math.round(elemento.videoWidth * escalaChica);
      pequeno.height = Math.round(elemento.videoHeight * escalaChica);
      pequeno.getContext('2d').drawImage(elemento, 0, 0, pequeno.width, pequeno.height);
      const detecciones = await animales(modelo, pequeno).catch(() => []);
      const medida = medirCuadro(elemento);
      r.cuadros++;
      r.brillo += medida.brillo;
      r.laplaciano += medida.laplaciano;
      const top = mejor(detecciones);
      if (top && top.score >= UMBRAL) r.conAnimal++;
      if (top && (!r.mejor || top.score > r.mejor.score)) r.mejor = top;
      lienzo.width = elemento.clientWidth;
      lienzo.height = elemento.clientHeight;
      const { escala, dx, dy } = encaje(elemento);
      dibujar(lienzo, detecciones, escala / escalaChica, [dx, dy]);
      pintarMedidor(r, segundos);
      const tardo = performance.now() - inicio;
      if (tardo > LENTO_MS) r.intervalo = Math.min(2000, Math.round(tardo * 2));  // teléfono lento
      setTimeout(paso, Math.max(0, r.intervalo - tardo));
    }
    elemento.addEventListener('play', paso);
    elemento.addEventListener('ended', () => lienzo.getContext('2d').clearRect(0, 0, lienzo.width, lienzo.height));
    elemento.muted = true;
    elemento.play().catch(() => {});  // se analiza solo; si el navegador no deja, al tocar «play»
  }

  function mostrarVideo(archivo, segundos) {
    quitarVideo();
    const elemento = document.createElement('video');
    elemento.id = 'video-previa';
    elemento.className = 'video-previa';
    elemento.controls = true;
    elemento.playsInline = true;
    elemento.muted = true;
    elemento.src = URL.createObjectURL(archivo);
    $('video-vista').prepend(elemento);
    $('video-vista').hidden = false;
    elemento.addEventListener('loadedmetadata', () => analizarVideo(elemento, segundos), { once: true });
  }

  function quitarVideo() {
    reproduccion = null;
    video = null;
    const anterior = $('video-previa');
    if (anterior) { URL.revokeObjectURL(anterior.src); anterior.remove(); }
    $('video-vista').hidden = true;
    $('video-calidad').hidden = true;
  }

  /** Lo que se guarda en el reporte (#532). */
  function resultado() {
    const vistos = [foto, video].filter((x) => x && (x.animal === 'perro' || x.animal === 'gato'));
    const analizados = [foto, video].filter((x) => x && x.animal !== 'sin_analizar');
    const top = vistos.reduce((a, b) => (!a || b.confianza > a.confianza ? b : a), null);
    const confianzas = analizados.map((x) => x.confianza).filter((c) => c !== null);
    return {
      animal: top ? top.animal : analizados.length ? 'ninguno' : 'sin_analizar',
      confianza: confianzas.length ? Math.max(...confianzas) : null,
      cajas: foto.cajas,
      ...(video ? { video_visible: video.visible, video_luz: video.luz, video_nitidez: video.nitidez,
                    video_duracion: video.duracion } : {}),
    };
  }

  function clamp(v) { return Math.max(0, Math.min(1, v)); }
  function round2(v) { return Math.round(v * 100) / 100; }
  function round4(v) { return Math.round(v * 10000) / 10000; }

  document.addEventListener('patitas:paso', (evento) => { if (evento.detail.paso === 3) cargar(); });
  $('enviar-asi').addEventListener('click', () => { $('foto-acciones').hidden = true; });
  $('tomar-otra').addEventListener('click', () => $('foto').click());

  window.PatitasDetector = { cargar, analizarFoto, quitarFoto, mostrarVideo, quitarVideo, resultado, calidad };
})();
