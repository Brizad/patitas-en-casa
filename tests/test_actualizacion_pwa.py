"""#532: la PWA se actualiza sola. La interfaz se revalida siempre y el service worker no guarda
copias viejas; la página se recarga una vez (o avisa si hay un reporte a medias)."""
from pathlib import Path

import pytest

from tests.test_decision_adopcion import en_memoria

PWA = Path(__file__).resolve().parents[1] / "app" / "pwa"


@pytest.mark.parametrize("ruta", ["/", "/app/", "/app/index.html", "/app/sw.js", "/app/app.js",
                                  "/app/reportar.js", "/app/estilos.css"])
def test_la_interfaz_se_revalida_siempre(ruta):
    respuesta = en_memoria().get(ruta)
    assert respuesta.status_code == 200
    assert respuesta.headers["cache-control"] == "no-cache", ruta  # guardable, pero con ETag


def test_las_imagenes_y_la_api_no_cambian():
    c = en_memoria()
    assert c.get("/app/fotos/reportar-perrito.jpg").headers.get("cache-control") != "no-cache"
    assert c.get("/adopciones/animales").headers["cache-control"] == "no-store"


def test_el_service_worker_no_guarda_ni_sirve_copias_viejas():
    sw = (PWA / "sw.js").read_text(encoding="utf-8")
    assert "new Request(url, { cache: 'reload' })" in sw  # instala desde el servidor
    assert "{ cache: 'no-cache'" in sw  # red primero, preguntando al servidor
    assert "self.skipWaiting()" in sw and "self.clients.claim()" in sw


def test_la_pagina_se_recarga_una_vez_o_avisa():
    app = (PWA / "app.js").read_text(encoding="utf-8")
    assert "updateViaCache: 'none'" in app and "'controllerchange'" in app
    assert "if (!habiaVersion || recargando) return;" in app  # sin bucles
    assert "reporteAMedias()" in app
    html = (PWA / "index.html").read_text(encoding="utf-8")
    assert 'id="aviso-version"' in html and 'id="actualizar-version"' in html
