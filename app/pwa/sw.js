/* Service worker de la PWA ciudadana (HU-08, #59 y #61).
   Guarda solo la interfaz (/app/) para que abra sin señal. Las peticiones a /reportes/ siempre
   van a la red y nunca se guardan: por privacidad y para mostrar el estado actual. El reporte
   hecho sin señal lo guarda reportar.js en localStorage, no el service worker (RF-12). */
const VERSION = 'patitas-pwa-v28';  // #553: pestañas en el celular (v27: detector; v26: punto y foto o video; v25: se actualiza sola)
// #428: la hoja y las fuentes de los prototipos también abren sin señal. Las fotos del
// catálogo (/adopciones/) no se guardan: sin señal, se ven sin ellas.
const FUENTES = ['/diseno/fuentes/fredoka-latin-wght-normal.woff2',
  '/diseno/fuentes/nunito-latin-wght-normal.woff2'];
const INTERFAZ = [...FUENTES, './', '/diseno/patitas.css', 'index.html', 'estilos.css', 'app.js',
  'video.js', 'reportar.js', 'pasos.js', 'sonido.js', 'piloto.js', 'icono.svg',
  'barrios.js', 'barrios.json',  // #528: el autocompletado de barrios también funciona sin señal
  'detector.js',  // #532: el modelo (4,5 MB) no se guarda: sin señal, el reporte va «sin_analizar»
  'manifest.webmanifest'];

// #532: la copia se baja del servidor (cache: 'reload'), nunca de la caché HTTP del navegador:
// antes podía guardar la versión vieja dentro de la nueva.
self.addEventListener('install', (evento) => {
  evento.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(
    INTERFAZ.map((url) => new Request(url, { cache: 'reload' })))));
  self.skipWaiting();  // la versión nueva no espera a que se cierren las pestañas
});

// #555: solo borra sus propias cachés viejas («patitas-pwa-…»): la del panel del personal
// («patitas-panel-…») vive en el mismo sitio y no es suya.
self.addEventListener('activate', (evento) => {
  evento.waitUntil(caches.keys().then((nombres) => Promise.all(nombres
    .filter((nombre) => nombre.startsWith('patitas-pwa-') && nombre !== VERSION)
    .map((nombre) => caches.delete(nombre)))));
  self.clients.claim();
});

self.addEventListener('fetch', (evento) => {
  const url = new URL(evento.request.url);
  const esInterfaz = url.origin === self.location.origin && !url.pathname.startsWith('/reportes/')
    && (url.pathname.startsWith('/app/') || url.pathname.startsWith('/diseno/'));
  if (evento.request.method !== 'GET' || !esInterfaz) return;  // la red decide
  // Red primero (versión nueva si hay señal), siempre preguntando al servidor (#532: 'no-cache');
  // sin señal, la copia guardada. Una navegación no admite opciones: se pide por su dirección.
  const red = evento.request.mode === 'navigate'
    ? fetch(evento.request.url, { cache: 'no-cache', credentials: 'same-origin' })
    : fetch(evento.request, { cache: 'no-cache' });
  evento.respondWith(red.catch(() => caches.match(evento.request, { ignoreSearch: true })
    .then((guardada) => guardada || caches.match('index.html'))));
});
