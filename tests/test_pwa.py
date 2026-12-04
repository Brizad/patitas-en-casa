"""HU-08, parte 2: la PWA ciudadana servida por la API (#59, decisión de #47).

La lógica de la pantalla está en app/pwa/app.js; aquí se prueba lo que la API entrega y las
reglas que el JavaScript debe respetar (sin recursos externos, sin innerHTML con datos).
"""
import json
import re
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.api.main import crear_app
from app.cupos.repositorio import RepositorioCuposEnMemoria
from app.dominio.modelos import Refugio
from app.reportes.repositorio import RepositorioEnMemoria
from app.seguridad.tokens import EmisorTokens
from app.usuarios.repositorio import RepositorioUsuariosEnMemoria

CARPETA_PWA = Path(__file__).resolve().parents[1] / "app" / "pwa"


@pytest.fixture
def c():
    return TestClient(crear_app(
        RepositorioEnMemoria(), RepositorioCuposEnMemoria(Refugio("Refugio demo Cúcuta", 40)),
        repositorio_usuarios=RepositorioUsuariosEnMemoria(),
        emisor_tokens=EmisorTokens("secreto-de-pruebas-con-mas-de-32-caracteres")))


def test_la_pwa_sirve_la_pantalla_de_consulta(c):
    respuesta = c.get("/app/")
    assert respuesta.status_code == 200
    assert respuesta.headers["content-type"].startswith("text/html")
    html = respuesta.text
    assert '<html lang="es">' in html
    assert "Estado del reporte" in html
    assert 'rel="manifest" href="manifest.webmanifest"' in html
    assert 'name="viewport"' in html


@pytest.mark.parametrize("archivo, tipo", [
    ("estilos.css", "text/css"), ("app.js", "javascript"), ("sw.js", "javascript"),
    ("icono.svg", "image/svg+xml"), ("manifest.webmanifest", "manifest+json"),
])
def test_los_archivos_de_la_pwa_se_sirven_con_su_tipo(c, archivo, tipo):
    respuesta = c.get(f"/app/{archivo}")
    assert respuesta.status_code == 200
    assert tipo in respuesta.headers["content-type"]


def test_el_manifiesto_describe_una_pwa_instalable(c):
    manifiesto = json.loads(c.get("/app/manifest.webmanifest").text)
    assert manifiesto["lang"] == "es"
    assert manifiesto["start_url"] == "/app/#reportar"  # #452: instalada, abre en Reportar
    assert manifiesto["scope"] == "/app/"
    assert manifiesto["display"] == "standalone"
    assert manifiesto["icons"] and all(i["src"] for i in manifiesto["icons"])


def test_la_pwa_tiene_una_politica_de_contenido_estricta(c):
    cabeceras = c.get("/app/").headers
    politica = cabeceras["content-security-policy"]
    assert "default-src 'self'" in politica
    assert "script-src 'self'" in politica
    assert "unsafe-inline" not in politica.split("script-src")[1].split(";")[0]
    assert cabeceras["x-content-type-options"] == "nosniff"


def test_la_api_no_lleva_la_politica_de_la_pwa(c):
    """La CSP es de la PWA; la API (y /docs, cuando se publica) no la llevan."""
    assert "content-security-policy" not in c.get("/adopciones/animales").headers


def test_la_pwa_no_carga_recursos_externos():
    """Solo local (#47) y abre sin señal: nada de fuentes o CDN de terceros. Las excepciones son
    las teselas del mapa de OpenStreetMap y el enlace de su atribución (#430) y la búsqueda de
    direcciones en Photon, limitada a Cúcuta y su área (#528)."""
    permitidas = {"https://tile.openstreetmap.org/{z}/{x}/{y}.png",
                  "https://www.openstreetmap.org/copyright",
                  "https://photon.komoot.io/api/?lang=default&limit=5&bbox=-72.62,7.72,-72.38,8.30&q=",
                  "http://www.w3.org/2000/svg"}  # el espacio de nombres del SVG: no se descarga
    for archivo in CARPETA_PWA.iterdir():
        if archivo.suffix in {".html", ".css", ".js", ".webmanifest"}:
            texto = archivo.read_text(encoding="utf-8")
            urls = set(re.findall(r"https?://[^\s'\"]+", texto))
            assert urls <= permitidas, archivo.name
            if urls:
                assert archivo.name in {"mapa.js", "barrios.js"}, archivo.name


def test_el_javascript_no_inserta_datos_como_html():
    """Los pasos llegan de la API: se pintan con textContent, nunca con innerHTML (XSS)."""
    js = (CARPETA_PWA / "app.js").read_text(encoding="utf-8")
    assert "innerHTML" not in js
    assert "/reportes/" in js and "/seguimiento" in js


def test_el_service_worker_no_guarda_respuestas_de_la_api():
    """Privacidad y datos frescos: solo se guarda la interfaz de /app/."""
    sw = (CARPETA_PWA / "sw.js").read_text(encoding="utf-8")
    assert "/reportes/" in sw  # la regla que excluye la API está escrita
    assert "cache.put" not in sw


# --- #61: pantalla Reportar emergencia y envío sin conexión (RF-12) --------------------

def test_la_pwa_sirve_el_formulario_de_reporte(c):
    html = c.get("/app/").text
    assert "Reportar emergencia" in html
    assert 'id="reporte"' in html
    assert 'id="descripcion"' in html and 'minlength="20"' in html  # RN-01
    assert 'id="direccion"' in html and 'id="usar-gps"' in html
    assert 'id="comuna"' not in html  # #528: sin comunas
    assert "TU CÓDIGO DE SEGUIMIENTO" in html
    assert 'src="reportar.js"' in html


def test_528_barrio_o_direccion_es_un_combobox_accesible_con_su_ayuda(c):
    html = c.get("/app/").text
    assert re.search(r'<input class="campo" id="direccion"[^>]*role="combobox"[^>]*'
                     r'aria-controls="sugerencias"', html)
    assert '<ul class="sugerencias" id="sugerencias" role="listbox"' in html
    assert '<input type="hidden" id="barrio" name="barrio">' in html
    assert "Un barrio o una referencia. Si eliges una sugerencia, movemos el pin allí." in html
    assert 'src="barrios.js"' in html and "comuna" not in html.lower()


def test_el_html_no_usa_estilos_ni_scripts_en_linea(c):
    """La CSP bloquea style="" y <script> sin src: si se usaran, la pantalla se rompería."""
    html = c.get("/app/").text
    assert "style=" not in html
    assert not re.search(r"<script(?![^>]*\ssrc=)", html)
    assert not re.search(r"\son[a-z]+=", html)  # onclick="…"


def test_reportar_js_envia_con_clave_de_idempotencia():
    js = (CARPETA_PWA / "reportar.js").read_text(encoding="utf-8")
    assert "innerHTML" not in js
    assert "'/reportes'" in js and "Idempotency-Key" in js
    assert "crypto.getRandomValues" in js  # la clave la genera el navegador


def test_reportar_js_guarda_sin_senal_y_reintenta_al_volver():
    js = (CARPETA_PWA / "reportar.js").read_text(encoding="utf-8")
    assert "localStorage" in js
    assert "'online'" in js  # evento al volver la conexión


def test_el_service_worker_guarda_la_nueva_pantalla():
    sw = (CARPETA_PWA / "sw.js").read_text(encoding="utf-8")
    assert "'reportar.js'" in sw
    assert "patitas-pwa-v1'" not in sw  # versión nueva: los teléfonos bajan la interfaz nueva


def test_video_opcional_en_el_formulario_y_blob_solo_local():
    """#125: el video se elige en el formulario; la CSP admite blob: (archivos del propio
    navegador) para leer su duración y mostrar la tira, pero ningún servidor externo."""
    c = TestClient(crear_app(RepositorioEnMemoria(), RepositorioCuposEnMemoria(Refugio("D", 40)),
                             repositorio_usuarios=RepositorioUsuariosEnMemoria(),
                             emisor_tokens=EmisorTokens("secreto-de-pruebas-con-mas-de-32-car")))
    respuesta = c.get("/app/")
    assert 'id="video"' in respuesta.text and 'accept="video/mp4' in respuesta.text
    politica = respuesta.headers["Content-Security-Policy"]
    assert "img-src 'self' blob:" in politica and "media-src blob:" in politica
    # #430: lo único de fuera son las teselas del mapa, solo como imágenes.
    assert re.findall(r"https?://[^\s;]+", politica) == ["https://tile.openstreetmap.org",
                                                         "https://photon.komoot.io"]  # #528


# --- #168: sistema de diseño compartido ------------------------------------------------

def test_la_pwa_usa_el_estilo_de_los_prototipos(c):
    """#428: la PWA usa los colores y las fuentes de los prototipos (/diseno/patitas.css)."""
    html = c.get("/app/").text
    assert re.search(r'<body class="p pwa"', html)
    assert html.index("/diseno/patitas.css") < html.index("estilos.css")
    assert "/diseno/sistema.css" not in html


def test_el_service_worker_guarda_la_hoja_compartida_para_abrir_sin_senal():
    sw = (CARPETA_PWA / "sw.js").read_text(encoding="utf-8")
    assert "'/diseno/patitas.css'" in sw
    for archivo in ("'pasos.js'", "'sonido.js'", "'reportar.js'", "'piloto.js'"):
        assert archivo in sw, archivo


def test_la_pwa_valida_que_la_descripcion_tenga_palabras():
    js = (CARPETA_PWA / "reportar.js").read_text(encoding="utf-8")
    assert "Describe con palabras qué le pasa al animal." in js
    assert "MIN_PALABRAS = 4" in js and "VOCALES_MIN = 0.30" in js and "VOCALES_MAX = 0.70" in js


# --- #298: rediseño con el sistema visual nuevo -----------------------------------------

def test_la_pwa_usa_las_fuentes_locales_tambien_sin_senal(c):
    sw = (CARPETA_PWA / "sw.js").read_text(encoding="utf-8")
    for recurso in ("/diseno/fuentes/fredoka-latin-wght-normal.woff2",
                    "/diseno/fuentes/nunito-latin-wght-normal.woff2"):
        assert f"'{recurso}'" in sw, recurso
        assert c.get(recurso).status_code == 200
    assert int(re.search(r"patitas-pwa-v(\d+)'", sw).group(1)) >= 12  # #428
    assert "url.pathname.startsWith('/diseno/')" in sw


def test_estilo_propio_de_la_pwa_igual_al_prototipo():
    css = (CARPETA_PWA / "estilos.css").read_text(encoding="utf-8")
    # La pestaña actual se marca con fondo invertido, no solo con color.
    actual = r'\.pestanas a\[aria-current="page"\] \{[^}]*background: var\(--p-tinta\)'
    assert re.search(actual, css)
    # Botones con sombra dura que se hunden al tocarlos; computador desde 900 px.
    assert ".hunde:active:not(:disabled) { translate: 2px 2px;" in css
    assert "@media (min-width: 900px)" in css
    assert "@media (prefers-reduced-motion: reduce)" in css
    assert "data:" not in css  # la CSP no admite imágenes data:


def test_los_enlaces_con_forma_de_boton_no_toman_el_color_de_enlace():
    """#298: «Reportar otra emergencia» es un <a class="ds-btn">; la regla general de enlaces
    no debe ganarle al botón (antes salía en verde)."""
    css = (CARPETA_PWA.parent / "diseno" / "sistema.css").read_text(encoding="utf-8")
    assert ":where(.ds) a {" in css and not re.search(r"^\.ds a \{", css, re.M)


# --- H-1, H-2 y arranque en frío de Render ---

def _seccion(html: str, id_: str) -> str:
    """Hasta el </section> que la cierra (#506: «Estado del reporte» tiene secciones adentro)."""
    inicio = html.index(f'id="{id_}"')
    abiertas, i = 1, inicio
    while abiertas:
        i = min(j for j in (html.find("<section", i + 1), html.find("</section>", i + 1)) if j >= 0)
        abiertas += -1 if html.startswith("</section>", i) else 1
    return html[inicio:i]


def test_h1_gracias_por_avisar_dice_que_hacer_mientras_llega_ayuda(c):
    gracias = _seccion(c.get("/app/").text, "pantalla-codigo")
    assert "Mientras llega ayuda" in gracias and gracias.count("<li>") == 3
    assert "iguales para todos los reportes" in gracias


def test_h1_los_consejos_no_dependen_de_la_prioridad_rn14(c):
    """RN-14: el ciudadano nunca ve la prioridad. Los consejos son texto fijo del HTML y
    ningún script de la PWA lee la prioridad para elegirlos."""
    gracias = _seccion(c.get("/app/").text, "pantalla-codigo").lower()
    for palabra in ("prioridad", "crítica", "critica", "urgente", "grave"):
        assert palabra not in gracias
    for archivo in ("app.js", "reportar.js", "video.js"):
        js = (CARPETA_PWA / archivo).read_text(encoding="utf-8")
        assert "prioridad" not in js and "mientras-llega" not in js


def test_h2_el_aviso_sin_conexion_arranca_oculto_y_depende_de_navigator_online(c):
    html = c.get("/app/").text
    assert 'id="aviso-sin-conexion" role="status" hidden' in html
    js = (CARPETA_PWA / "app.js").read_text(encoding="utf-8")
    assert "$('aviso-sin-conexion').hidden = navigator.onLine !== false" in js
    assert "'offline', pintarConexion" in js and "'online', pintarConexion" in js


def test_si_el_servidor_tarda_la_pwa_dice_que_esta_despertando():
    app = (CARPETA_PWA / "app.js").read_text(encoding="utf-8")
    reportar = (CARPETA_PWA / "reportar.js").read_text(encoding="utf-8")
    assert "El servidor está despertando" in app and "avisarSiTarda" in app
    assert "window.Patitas.avisarSiTarda" in reportar and "Tu reporte no se pierde" in reportar


def test_el_service_worker_solo_borra_sus_propias_caches():
    """#555: el panel del personal guarda su caché («patitas-panel-…») en el mismo sitio."""
    sw = (CARPETA_PWA / "sw.js").read_text(encoding="utf-8")
    assert "nombre.startsWith('patitas-pwa-') && nombre !== VERSION" in sw


def test_el_service_worker_cambia_de_version_para_que_llegue_la_pantalla_nueva():
    sw = (CARPETA_PWA / "sw.js").read_text(encoding="utf-8")
    assert "patitas-pwa-v28" in sw  # #553
    assert "'barrios.js', 'barrios.json'" in sw  # sin señal también sugiere barrios




# --- #428: reportar en 4 pasos, igual al prototipo ---

def test_reportar_en_cuatro_pasos_con_barra_y_lista(c):
    html = c.get("/app/").text
    pasos = re.findall(r'<div class="paso" data-paso="(\d)"', html)
    assert pasos == ["1", "2", "3", "4"]
    assert re.search(r'data-paso="2"[^>]*hidden', html)  # se ve un paso a la vez
    assert html.count('class="paso-boton" data-ir=') == 4  # lista de pasos en el computador
    assert html.count("<span class=\"progreso-barra\">") == 4  # barra en el celular
    assert 'id="paso-siguiente"' in html and 'aria-label="Paso anterior"' in html
    assert re.search(r'<button type="submit"[^>]*id="enviar"', html)


def test_paso_1_botones_rapidos_y_contador_del_minimo(c):
    html = c.get("/app/").text
    assert html.count('class="sintoma" aria-pressed="false" data-frase=') == 6
    js = (CARPETA_PWA / "reportar.js").read_text(encoding="utf-8")
    assert "'Faltan ' + falta + ' caracteres (mínimo ' + MIN_CARACTERES + ')'" in js
    pasos = (CARPETA_PWA / "pasos.js").read_text(encoding="utf-8")
    assert "innerHTML" not in pasos and "textContent" in pasos


def test_pasos_valida_con_las_mismas_reglas_y_no_cambia_el_envio():
    pasos = (CARPETA_PWA / "pasos.js").read_text(encoding="utf-8")
    for regla in ("reporte.validarDescripcion(", "reporte.validarUbicacion(",
                  "reporte.validarContacto("):
        assert regla in pasos, regla
    assert "fetch(" not in pasos  # el envío sigue solo en reportar.js (cola, piloto, video)


def test_528_el_autocompletado_no_inserta_html_y_envia_el_barrio_no_la_comuna():
    js = (CARPETA_PWA / "barrios.js").read_text(encoding="utf-8")
    assert "innerHTML" not in js and "textContent" in js
    assert "aria-activedescendant" in js and "'Escape'" in js and "'ArrowDown'" in js
    assert "ESPERA_MS = 600" in js and "CERCA_M = 1000" in js and "MAXIMO = 6" in js
    reportar = (CARPETA_PWA / "reportar.js").read_text(encoding="utf-8")
    assert "datos.barrio = $('barrio').value" in reportar and "datos.comuna" not in reportar
    datos = json.loads((CARPETA_PWA / "barrios.json").read_text(encoding="utf-8"))
    assert datos["atribucion"] == "© OpenStreetMap contributors, ODbL"
    assert len(datos["barrios"]) > 100
    for b in datos["barrios"]:  # tal como vienen de OSM, dentro del área metropolitana
        assert b["n"] and b["m"] in {"Cúcuta", "Villa del Rosario", "Los Patios", "El Zulia"}
        assert 7.7 < b["lat"] < 8.3 and -72.7 < b["lon"] < -72.3


def test_gracias_con_codigo_grande_copiar_y_sello(c):
    gracias = _seccion(c.get("/app/").text, "pantalla-codigo")
    assert 'class="sello-huella"' in gracias and 'id="copiar"' in gracias
    assert 'class="big mono" id="codigo-grande"' in gracias
    app = (CARPETA_PWA / "app.js").read_text(encoding="utf-8")
    assert "navigator.clipboard.writeText(codigo)" in app


def test_sonidos_suaves_con_interruptor_y_sin_musica(c):
    html = c.get("/app/").text
    boton = r'<button[^>]*id="sonido"[^>]*aria-label="Sonidos al tocar" aria-pressed='
    assert re.search(boton, html)
    sonido = (CARPETA_PWA / "sonido.js").read_text(encoding="utf-8")
    assert "setInterval" not in sonido and "musica" not in sonido.lower()  # nada en bucle
    assert "localStorage" in sonido and "try {" in sonido


def test_los_sonidos_de_la_pwa_y_del_panel_son_los_mismos():
    """Las recetas comunes (pop, siguiente, atrás) no se separan entre la PWA y el panel."""
    sonido = (CARPETA_PWA / "sonido.js").read_text(encoding="utf-8")
    panel = (CARPETA_PWA.parents[1] / "panel" / "src" / "sonido.ts").read_text(encoding="utf-8")
    for nombre, frecuencias in (("pop", "560"), ("siguiente", "523, 784"), ("atras", "659, 440")):
        assert re.search(rf'case "{nombre}": return [^;]*{frecuencias}', panel), nombre
        pwa = re.search(rf"{nombre}: \[(.*?)\],\n", sonido, re.S).group(1)
        assert all(f in pwa for f in frecuencias.split(", ")), nombre


def test_un_solo_inicio_la_app_abre_en_reportar_y_la_consulta_sin_prioridad(c):
    # #452: la portada vieja de /app/ ya no existe; «Inicio» y el logo llevan a la principal.
    html = c.get("/app/").text
    assert 'id="pantalla-inicio"' not in html and "no debería esperar" not in html
    assert '<a class="marca" href="/">' in html and '<a href="/" class="solo-pc">Inicio</a>' in html
    assert 'href="#inicio"' not in html
    app = (CARPETA_PWA / "app.js").read_text(encoding="utf-8")
    assert "mostrarPantalla('inicio')" not in app and "fotosDeLaPortada" not in app
    assert '<img src="fotos/reportar-perrito.jpg"' in html  # #528: foto fija, sin el catálogo
    estado = _seccion(html, "pantalla-estado").lower()
    assert "prioridad" not in estado  # RN-14: el ciudadano nunca ve la prioridad


# --- #430: mapa con Leaflet y OpenStreetMap ---

def test_el_mapa_solo_abre_las_teselas_de_osm_como_imagen(c):
    politica = c.get("/app/").headers["content-security-policy"]
    directivas = dict(d.strip().split(" ", 1) for d in politica.split(";"))
    assert "https://tile.openstreetmap.org" in directivas["img-src"]
    for otra in ("script-src", "style-src", "connect-src", "default-src"):
        assert "openstreetmap" not in directivas[otra], otra


def test_las_teselas_envian_el_origen_y_la_pagina_sigue_sin_referer(c):
    # OSM bloquea (403, «Access blocked») las teselas que llegan sin Referer (arreglos, parte D).
    assert c.get("/app/").headers["referrer-policy"] == "no-referrer"
    politica = "referrerPolicy: 'strict-origin-when-cross-origin'"
    assert politica in (CARPETA_PWA / "mapa.js").read_text(encoding="utf-8")
    panel = CARPETA_PWA.parents[1] / "panel" / "src" / "MiniMapa.tsx"
    assert 'referrerPolicy: "strict-origin-when-cross-origin"' in panel.read_text(encoding="utf-8")


def test_leaflet_va_dentro_del_repositorio_con_su_licencia(c):
    carpeta = CARPETA_PWA / "vendor" / "leaflet"
    assert "BSD" in (carpeta / "LICENSE").read_text(encoding="utf-8")
    html = c.get("/app/").text
    assert 'src="vendor/leaflet/leaflet.js"' in html and 'href="vendor/leaflet/leaflet.css"' in html
    assert c.get("/app/vendor/leaflet/leaflet.js").status_code == 200
    mapa = (CARPETA_PWA / "mapa.js").read_text(encoding="utf-8")
    assert "© <a href=\"https://www.openstreetmap.org/copyright\">OpenStreetMap</a>" in mapa


def test_el_mapa_usa_los_mismos_campos_y_nunca_bloquea_el_envio():
    mapa = (CARPETA_PWA / "mapa.js").read_text(encoding="utf-8")
    assert "window.PatitasReporte.ponerUbicacion(" in mapa  # latitud y longitud de siempre
    assert "fetch(" not in mapa and "submit" not in mapa and "innerHTML" not in mapa
    assert "sinMapa(" in mapa and "navigator.onLine === false" in mapa  # sin red, sin mapa
    sw = (CARPETA_PWA / "sw.js").read_text(encoding="utf-8")
    assert "openstreetmap" not in sw  # las teselas no se guardan en el teléfono


def test_consultar_es_publico_y_no_muestra_mapa_ni_direccion(c):
    """#498 (decisión del autor): el mapa SOLO aparece mientras el rescatista va en camino (lo
    pinta seguimiento-mapa.js con lo que manda el servidor); la dirección nunca."""
    estado = _seccion(c.get("/app/").text, "pantalla-estado")
    assert "direccion" not in estado.lower()
    assert 'id="estado-mapa" role="region" aria-label="Mapa del rescate en camino" hidden' in estado
    js = (CARPETA_PWA / "app.js").read_text(encoding="utf-8")
    assert "leaflet" not in js.lower() and "L.map" not in js  # el mapa vive en su propio archivo
    assert "datos.rescatista && seguimiento && seguimiento.mostrar(datos.rescatista)" in js
    # #500: si la respuesta llega antes que los scripts del mapa, se pinta al cargar la página.
    assert "window.addEventListener('load', () => mostrarMapa(datos), { once: true });" in js


def test_mapa_del_rescate_en_marco_con_franja_y_sin_animacion_si_se_reduce():
    """#498: marco (3 px, 28 px, sombra dura), franja con «aprox.», «¡Está llegando!» a menos de
    300 m, demostración marcada y las teselas de mapa.js (la única con la URL de OSM)."""
    css = (CARPETA_PWA / "estilos.css").read_text(encoding="utf-8")
    marco = re.search(r"\.estado-mapa \{[^}]*\}", css).group(0)
    assert "border: 3px solid #2B2340" in marco and "border-radius: 28px" in marco
    assert "box-shadow: 5px 5px 0 #2B2340" in marco and "height: 260px" in marco
    assert "width: 420px; height: 520px;" in css
    js = (CARPETA_PWA / "seguimiento-mapa.js").read_text(encoding="utf-8")
    assert "' · llega en unos ' + r.minutos + ' min (aprox.)'" in js
    assert "const LLEGANDO_M = 300;" in js and "'¡Está llegando!'" in js
    assert "sinMovimiento.matches" in js and "window.PatitasTeselas" in js
    assert "dashArray" in js and "Recorrido de demostración" in c_html()


def c_html():
    return (CARPETA_PWA / "index.html").read_text(encoding="utf-8")


def test_reportar_en_computador_tiene_panel_de_ayuda_que_el_telefono_oculta(c):
    # Arreglos, parte D: pasos · formulario · foto real con «Un veterinario revisa tu reporte» y
    # «Mientras llega la ayuda» (3 consejos). En el teléfono el panel derecho no se ve.
    html = c.get("/app/").text
    panel = html[html.index('<aside class="reportar-ayuda solo-pc"'):]
    panel = panel[:panel.index("</aside>")]
    assert "fotos/reportar-perrito.webp" in panel and "Un veterinario revisa tu reporte" in panel
    assert "Mientras llega la ayuda" in panel and panel.count("<li>") == 3
    css = (CARPETA_PWA / "estilos.css").read_text(encoding="utf-8")
    assert ".reportar-ayuda { display: none; }" in css
    tres = css[css.index("@media (min-width: 1024px)"):]
    assert '"titulo cuerpo ayuda"' in tres and "max-width: 1280px" in tres
    assert "grid-template-rows: auto 1fr" in css  # sin el hueco entre el título y los pasos


# --- #490: ilustración según el estado en «Estado del reporte» ---

ETAPAS_490 = ["0-espera", "1-recibido", "2-revisado", "3-rescate", "4-cerrado"]


def _tamano_jpg(ruta: Path) -> tuple[int, int]:
    """Ancho y alto del marcador SOF del JPEG (sin Pillow, que no está en las dependencias)."""
    datos, i = ruta.read_bytes(), 2
    while datos[i] == 0xFF:
        marcador, largo = datos[i + 1], int.from_bytes(datos[i + 2:i + 4], "big")
        if marcador in (0xC0, 0xC2):
            alto, ancho = (int.from_bytes(datos[j:j + 2], "big") for j in (i + 5, i + 7))
            return ancho, alto
        i += 2 + largo
    raise AssertionError(f"{ruta.name} no es un JPEG")


def test_cada_estado_tiene_su_imagen_en_webp_con_respaldo_jpg_sin_agrandar():
    app = (CARPETA_PWA / "app.js").read_text(encoding="utf-8")
    for etapa in ETAPAS_490:
        webp, jpg = (CARPETA_PWA / "fotos" / f"consultar-{etapa}.{ext}" for ext in ("webp", "jpg"))
        assert webp.read_bytes()[8:12] == b"WEBP"
        ancho, alto = _tamano_jpg(jpg)
        assert ancho <= 736  # su tamaño real: las originales miden 736 px o menos de ancho
        assert f"'consultar-{etapa}', {ancho}, {alto}" in app  # lo que declara el <img>


def test_la_ilustracion_es_decorativa_y_no_toca_la_linea_de_tiempo(c):
    marco = _seccion(c.get("/app/").text, "pantalla-estado")
    figura = marco[marco.index('<figure class="estado-ilu"'):marco.index("</figure>")]
    assert 'aria-hidden="true"' in figura
    # #494: una sola foto, sin marco ni copia difuminada detrás.
    assert figura.count("<img ") == figura.count('alt=""') == figura.count('loading="lazy"') == 1
    assert figura.count('type="image/webp"') == 1
    assert '<ol class="tl" id="res-pasos"></ol>' in marco
    app = (CARPETA_PWA / "app.js").read_text(encoding="utf-8")
    # #506: título y frase por estado (sin pastilla).
    for titulo, frase in [("Consulta tu reporte",
                           "Tu código está en el mensaje que recibiste al reportar."),
                          ("Recibimos tu reporte", "Pronto un veterinario lo revisará."),
                          ("Un veterinario lo revisó", "Ya sabemos qué tan urgente es."),
                          ("El rescate va en camino", "Va directo hacia el lugar del reporte."),
                          ("El rescatista llegó", "Está con el animal en este momento."),
                          ("¡Lo atendimos!", "El animal ya está en buenas manos."),
                          ("¡Caso cerrado!", "Gracias por ayudar. ¡Hiciste la diferencia!"),
                          ("Caso cerrado", "No pudimos verificar el reporte.")]:
        assert f"'{titulo}', '{frase}'" in app
    # Error o código inexistente: la de espera y sin mapa.
    assert "if (esError) {  // código que no existe" in app
    assert "mostrarEtapa('espera');\n      mostrarMapa(null);" in app


def test_las_fotos_webp_se_sirven_como_image_webp(c):
    """#492: sin el tipo registrado, la imagen del servidor de Linux salía como octet-stream."""
    respuesta = c.get("/app/fotos/consultar-0-espera.webp")
    assert respuesta.status_code == 200
    assert respuesta.headers["content-type"] == "image/webp"


def test_la_ilustracion_va_sin_marco_con_desvanecido_suave_y_texto_abajo():
    """#494 / #506: como docs/prototipo/consultar-imagen-fundida.html."""
    css = (CARPETA_PWA / "estilos.css").read_text(encoding="utf-8")
    ilu = re.search(r"\.estado-ilu \{[^}]*\}", css).group(0)
    foto = re.search(r"\.estado-foto \{[^}]*\}", css).group(0)
    for prohibido in ("border", "box-shadow", "background", "blur"):
        assert prohibido not in ilu and prohibido not in foto
    assert "max-width: 100%; max-height: 280px; width: auto; height: auto" in foto  # celular
    assert "mask-composite: intersect" in foto and "-webkit-mask-composite: source-in" in foto
    assert "rgba(0,0,0,.25) 7%, rgba(0,0,0,.7) 15%, #000 24%, #000 76%" in foto
    assert "rgba(0,0,0,.4) 6%, #000 16%, #000 70%, rgba(0,0,0,.6) 84%" in foto
    assert "transition: opacity .4s ease" in foto
    assert ".estado-etiqueta" not in css  # sin la pastilla amarilla
    texto = re.search(r"\.estado-texto \{[^}]*\}", css).group(0)
    assert "margin-top: -28px" in texto  # montado sobre el desvanecido
    assert "max-width: 380px" in texto
    assert "transition: opacity .4s ease" in texto
    pc = css.split("/* #490 / #506: en computador", 1)[1]
    assert "grid-template-columns: minmax(0, 5fr) minmax(0, 6fr)" in pc
    assert "column-gap: 24px; align-items: center" in pc
    assert "width: min(1200px, 100%); min-height: calc(100vh - 122px)" in pc
    assert ".estado-foto { max-height: 600px; }" in pc


def test_antes_de_consultar_se_ven_los_6_pasos_y_el_boton_para_reportar(c):
    """#506: la tarjeta vacía con la ruta y «Hacer un reporte»."""
    marco = _seccion(c.get("/app/").text, "pantalla-estado")
    vacia = marco[marco.index('<section id="estado-vacia"'):marco.index('<section id="resultado"')]
    assert "Así vas a seguir tu reporte" in vacia
    pasos = re.findall(r'<li><b class="h">(\d)</b>([^<]+)</li>', vacia)
    assert pasos == [("1", "Recibido"), ("2", "Revisado por el veterinario"),
                     ("3", "Rescatista en camino"), ("4", "Llegó al lugar"), ("5", "Atendido"),
                     ("6", "Cerrado")]
    assert "¿No tienes código? Te lo damos al enviar un reporte." in vacia
    assert 'href="#reportar">Hacer un reporte</a>' in vacia


def test_foto_opcional_reducida_y_sin_exif_con_la_clave_del_reporte(c):
    """#504: un input de cámara; el canvas la reduce a 1280 px y ~200 KB (y le quita el EXIF);
    se sube con la misma clave del reporte, como el video."""
    html = c.get("/app/").text
    assert '<input type="file" id="foto" accept="image/*" capture="environment" hidden>' in html
    js = (CARPETA_PWA / "reportar.js").read_text(encoding="utf-8")
    assert "const LADO_MAXIMO = 1280;" in js and "const PESO_OBJETIVO = 200 * 1024;" in js
    assert "createImageBitmap(archivo, { imageOrientation: 'from-image' })" in js
    assert "'/foto'" in js and "'Idempotency-Key': clave" in js


def test_532_la_zona_de_la_pwa_es_la_misma_del_servidor():
    from app import config

    js = (CARPETA_PWA / "reportar.js").read_text(encoding="utf-8")
    a = config.AREA_ATENCION
    assert (f"const AREA = {{ sur: {a['sur']:.2f}, norte: {a['norte']:.2f}, "
            f"oeste: {a['oeste']:.2f}, este: {a['este']:.2f} }};") in js
    barrios = (CARPETA_PWA / "barrios.js").read_text(encoding="utf-8")
    assert f"bbox={a['oeste']},{a['sur']:.2f},{a['este']},{a['norte']:.2f}" in barrios  # Photon


def test_532_paso_3_foto_o_video_obligatorio_y_texto_de_los_pasos(c):
    html = c.get("/app/").text
    assert "Los tres primeros son obligatorios; el aviso es opcional." in html
    assert "Solo el primero y el segundo" not in html and "Saltar este paso" not in html
    assert 'id="titulo-paso-3" tabindex="-1">Foto o video</h2>' in html
    pasos = (CARPETA_PWA / "pasos.js").read_text(encoding="utf-8")
    assert "if (n === 3) return reporte.validarEvidencia(enfocar);" in pasos
    assert "$('paso-siguiente').disabled = Boolean(falta);" in pasos


def test_532_el_detector_corre_en_el_telefono_sin_cdn_ni_html_con_datos(c):
    js = (CARPETA_PWA / "detector.js").read_text(encoding="utf-8")
    assert "innerHTML" not in js and "http" not in js  # nada de fuera: todo en vendor/
    assert "vendor/tfjs/tf.es2017.min.js" in js and "vendor/coco-ssd/modelo/model.json" in js
    assert "const UMBRAL = 0.5;" in js and "const LADO_ANALISIS = 320;" in js
    assert "const LENTO_MS = 300;" in js and "const INTERVALO_MS = 400;" in js
    for archivo in ("tfjs/tf.es2017.min.js", "coco-ssd/coco-ssd.min.js",
                    "coco-ssd/modelo/model.json"):
        assert c.get(f"/app/vendor/{archivo}").status_code == 200, archivo
    for carpeta in ("tfjs", "coco-ssd"):
        vendor = CARPETA_PWA / "vendor" / carpeta
        assert "Apache License" in (vendor / "LICENSE").read_text(encoding="utf-8")
        texto = next(vendor.glob("*.min.js")).read_text(encoding="utf-8")
        assert "eval(" not in texto and "new Function" not in texto  # la CSP no admite eval
    html = c.get("/app/").text
    assert 'src="detector.js"' in html and 'id="detector-estado"' in html
    assert "@media (prefers-reduced-motion: reduce) { .analizando .escaner { animation: none;" in (
        CARPETA_PWA / "estilos.css").read_text(encoding="utf-8")
