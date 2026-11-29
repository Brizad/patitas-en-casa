/* «Barrio o dirección» con autocompletado (#528). Los barrios vienen de barrios.json (OpenStreetMap,
   © OpenStreetMap contributors, ODbL; se guarda en el service worker: sin señal también sugiere).
   - Desde 2 letras, sin importar tildes ni mayúsculas, hasta 6 barrios («Los Caobos · Cúcuta»).
   - Si nada coincide, al dejar de escribir (600 ms) busca la dirección en Photon, limitado a Cúcuta
     y su área. Si Photon falla o no hay señal, no se muestra error: vale el texto y el pin.
   - Elegir mueve el pin (zoom de barrio) y guarda la ubicación con el barrio. El GPS o el pin llenan
     el campo con el barrio más cercano (a menos de ~1 km), sin borrar lo que la persona escribió.
   Combobox accesible (role=combobox/listbox, aria-activedescendant); los datos van con textContent. */
(function () {
  'use strict';

  const campo = document.getElementById('direccion');
  const lista = document.getElementById('sugerencias');
  const oculto = document.getElementById('barrio');
  if (!campo || !lista || !oculto) return;

  const MAXIMO = 6;
  const CERCA_M = 1000;
  const ESPERA_MS = 600;
  // Cúcuta, Villa del Rosario, Los Patios y El Zulia (oeste, sur, este, norte).
  const PHOTON = 'https://photon.komoot.io/api/?lang=default&limit=5&bbox=-72.62,7.72,-72.38,8.30&q=';
  let barrios = null;
  let opciones = [];
  let activa = -1;
  let espera = null;
  let pedido = null;
  let aMano = false;  // la persona escribió: el GPS o el pin no le cambian el texto
  let eligiendo = false;  // la ubicación la puso este campo: no se busca el barrio otra vez

  const normal = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const etiqueta = (b) => (b.m === 'Cúcuta' ? b.n : b.n + ' (' + b.m + ')');

  function cargar() {
    if (barrios) return Promise.resolve(barrios);
    return fetch('barrios.json').then((r) => (r.ok ? r.json() : { barrios: [] }))
      .then((datos) => {
        barrios = (datos.barrios || []).map((b) => ({ ...b, clave: normal(b.n) }));
        return barrios;
      }).catch(() => []);
  }

  /** Los que contienen lo escrito: primero los que empiezan así, luego por palabra, luego el resto. */
  function buscar(texto) {
    const q = normal(texto);
    if (q.length < 2 || !barrios) return [];
    const puesto = (b) => (b.clave.startsWith(q) ? 0 : b.clave.includes(' ' + q) ? 1 : 2);
    return barrios.filter((b) => b.clave.includes(q))
      .sort((a, b) => puesto(a) - puesto(b) || a.clave.localeCompare(b.clave))
      .slice(0, MAXIMO).map((b) => ({ tipo: 'barrio', texto: b.n, detalle: b.m, lat: b.lat, lon: b.lon,
        barrio: etiqueta(b) }));
  }

  function metros(a, b) {
    const rad = (g) => (g * Math.PI) / 180;
    const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2
      + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
    return 2 * 6371000 * Math.asin(Math.sqrt(h));
  }

  function masCercano(lat, lon) {
    let mejor = null;
    for (const b of barrios || []) {
      const d = metros({ lat, lon }, b);
      if (d < CERCA_M && (!mejor || d < mejor.d)) mejor = { b, d };
    }
    return mejor && mejor.b;
  }

  function icono(tipo) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const trazo = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    trazo.setAttribute('d', tipo === 'barrio'
      ? 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z'
      : 'M12 21s-7-7-7-12a7 7 0 0 1 14 0c0 5-7 12-7 12zM12 6.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5z');
    svg.appendChild(trazo);
    return svg;
  }

  function cerrar() {
    lista.hidden = true;
    lista.replaceChildren();
    opciones = [];
    activa = -1;
    campo.setAttribute('aria-expanded', 'false');
    campo.removeAttribute('aria-activedescendant');
  }

  function mostrar(nuevas) {
    opciones = nuevas;
    activa = -1;
    if (!opciones.length) { cerrar(); return; }
    lista.replaceChildren(...opciones.map((o, i) => {
      const li = document.createElement('li');
      li.id = 'sugerencia-' + i;
      li.className = 'sugerencia sugerencia--' + o.tipo;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', 'false');
      const texto = document.createElement('span');
      texto.className = 'sugerencia-texto';
      texto.textContent = o.texto;
      const detalle = document.createElement('span');
      detalle.className = 'sugerencia-detalle';
      detalle.textContent = o.detalle ? ' · ' + o.detalle : '';
      texto.appendChild(detalle);
      li.append(icono(o.tipo), texto);
      // mousedown: elegir antes de que el campo pierda el foco
      li.addEventListener('mousedown', (evento) => { evento.preventDefault(); elegir(i); });
      return li;
    }));
    lista.hidden = false;
    campo.setAttribute('aria-expanded', 'true');
  }

  function marcarActiva(i) {
    activa = (i + opciones.length) % opciones.length;
    lista.querySelectorAll('[role="option"]').forEach((li, k) => li.setAttribute('aria-selected', String(k === activa)));
    campo.setAttribute('aria-activedescendant', 'sugerencia-' + activa);
    document.getElementById('sugerencia-' + activa).scrollIntoView({ block: 'nearest' });
  }

  function elegir(i) {
    const o = opciones[i];
    if (!o) return;
    campo.value = o.tipo === 'barrio' ? o.texto + ', ' + o.detalle : o.texto + (o.detalle ? ', ' + o.detalle : '');
    const cerca = o.tipo === 'barrio' ? null : masCercano(o.lat, o.lon);
    oculto.value = o.barrio || (cerca ? etiqueta(cerca) : '');
    aMano = false;
    cerrar();
    eligiendo = true;
    window.PatitasReporte.ponerUbicacion(o.lat, o.lon, o.tipo === 'barrio' ? 'Barrio ' + o.texto : 'Dirección encontrada');
    eligiendo = false;
  }

  /** Photon: solo cuando lo escrito no es un barrio. Sin señal o con error, en silencio. */
  function buscarDireccion(texto) {
    if (pedido) pedido.abort();
    if (navigator.onLine === false || normal(texto).length < 3) return;
    pedido = new AbortController();
    fetch(PHOTON + encodeURIComponent(texto), { signal: pedido.signal, credentials: 'omit' })
      .then((r) => (r.ok ? r.json() : { features: [] }))
      .then((datos) => {
        if (normal(campo.value) !== normal(texto) || document.activeElement !== campo) return;
        mostrar((datos.features || []).slice(0, 5).map((f) => {
          const p = f.properties || {};
          const calle = [p.street, p.housenumber].filter(Boolean).join(' ');
          const nombre = p.name || calle || p.district || '';
          const lugar = [p.name && calle ? calle : '', p.district, p.city].filter(Boolean).join(', ');
          return { tipo: 'direccion', texto: nombre, detalle: lugar, lat: f.geometry.coordinates[1],
            lon: f.geometry.coordinates[0] };
        }).filter((o) => o.texto));
      }).catch(() => { /* sin Photon: vale el texto escrito y el pin */ });
  }

  campo.addEventListener('input', () => {
    aMano = campo.value.trim() !== '';
    oculto.value = '';  // lo escrito ya no es el barrio elegido
    clearTimeout(espera);
    if (pedido) pedido.abort();
    cargar().then(() => {
      const propias = buscar(campo.value);
      mostrar(propias);
      if (!propias.length) espera = setTimeout(() => buscarDireccion(campo.value), ESPERA_MS);
    });
  });
  campo.addEventListener('focus', cargar);
  campo.addEventListener('keydown', (evento) => {
    if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp') {
      if (!opciones.length) return;
      evento.preventDefault();
      marcarActiva(activa + (evento.key === 'ArrowDown' ? 1 : -1));
    } else if (evento.key === 'Enter' && !lista.hidden && activa >= 0) {
      evento.preventDefault();
      elegir(activa);
    } else if (evento.key === 'Escape' && !lista.hidden) {
      evento.preventDefault();
      cerrar();
    }
  });
  campo.addEventListener('blur', () => setTimeout(cerrar, 150));

  // El GPS o el pin pusieron la ubicación: el barrio más cercano (si está a menos de ~1 km).
  document.addEventListener('patitas:ubicacion', (evento) => {
    if (eligiendo) return;
    const { latitud, longitud } = evento.detail;
    cargar().then(() => {
      const b = masCercano(latitud, longitud);
      oculto.value = b ? etiqueta(b) : '';
      if (!aMano) campo.value = b ? b.n + ', ' + b.m : '';
    });
  });
  document.addEventListener('patitas:limpio', () => { oculto.value = ''; aMano = false; cerrar(); });
  cargar();
})();
