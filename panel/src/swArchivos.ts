// #555: el service worker del panel («Patitas Personal»). vite.config.ts lo escribe en sw.js al compilar,
// con la lista exacta de archivos compilados (llevan un hash en el nombre); la versión sale de esa lista.
// Solo guarda archivos estáticos del panel: la página, el código, los estilos y las fuentes en español;
// las fotos e ilustraciones se piden a la red. Nunca la API: sus rutas no están en /panel/.
const SIEMPRE = ["/panel/", "/panel/manifest.webmanifest", "/panel/icono-personal.svg",
  "/diseno/fuentes.css", "/diseno/sistema.css"];

export function guardaElServiceWorker(archivo: string): boolean {
  if (!archivo.startsWith("assets/")) return false;
  if (/\.(js|css)$/.test(archivo)) return true;
  return /\.woff2$/.test(archivo) && /-latin-wght-/.test(archivo); // solo el alfabeto latino básico
}

export function archivosDelServiceWorker(compilados: string[]): string[] {
  return [...SIEMPRE, ...compilados.filter(guardaElServiceWorker).map((a) => `/panel/${a}`).sort()];
}

/** Huella corta de la lista (FNV-1a): cambia si cambia un archivo, porque cambia su nombre. */
export function versionDe(archivos: string[]): string {
  let h = 0x811c9dc5;
  for (const c of archivos.join(",")) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
  return h.toString(36);
}

/* El código del service worker:
   - Solo guarda ARCHIVOS, al instalarse. No hay cache.put: nunca guarda respuestas de la API (/cola,
     /auth, /reportes…), fotos ni datos personales; esas peticiones van a la red sin pasar por aquí.
   - Su caché se llama «patitas-panel-…» y solo borra las suyas: no toca la de la PWA ciudadana
     (/app/, «patitas-pwa-…»), que vive en el mismo sitio. */
export function codigoServiceWorker(archivos: string[]): string {
  return `/* Service worker del panel del personal, «Patitas Personal» (#555). Generado por
   vite.config.ts desde panel/src/swArchivos.ts: no editar. */
const VERSION = 'patitas-panel-${versionDe(archivos)}';
const ARCHIVOS = ${JSON.stringify(archivos)};
const INICIO = '/panel/';

self.addEventListener('install', (evento) => {
  evento.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(
    ARCHIVOS.map((url) => new Request(url, { cache: 'reload' })))));
  self.skipWaiting();
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(caches.keys().then((nombres) => Promise.all(nombres
    .filter((nombre) => nombre.startsWith('patitas-panel-') && nombre !== VERSION)
    .map((nombre) => caches.delete(nombre)))));
  self.clients.claim();
});

self.addEventListener('fetch', (evento) => {
  const pedido = evento.request;
  const url = new URL(pedido.url);
  if (pedido.method !== 'GET' || url.origin !== self.location.origin) return;
  const navegacion = pedido.mode === 'navigate' && url.pathname.startsWith(INICIO);
  if (!navegacion && !ARCHIVOS.includes(url.pathname)) return;  // la API y lo demás: la red decide
  if (url.pathname.startsWith('/panel/assets/')) {
    // Llevan un hash en el nombre: si cambian, cambia el nombre. La copia guardada sirve.
    evento.respondWith(caches.match(url.pathname).then((guardada) => guardada || fetch(pedido)));
    return;
  }
  // La página, el manifiesto y las hojas: red primero (versión nueva); sin señal, la copia.
  const red = navegacion
    ? fetch(INICIO, { cache: 'no-cache', credentials: 'same-origin' })
    : fetch(pedido, { cache: 'no-cache' });
  evento.respondWith(red.catch(() => caches.match(navegacion ? INICIO : url.pathname)
    .then((guardada) => guardada || Response.error())));
});
`;
}
