"""El panel del personal (#64) se sirve en /panel/ solo si está compilado, con CSP estricta."""
import json
from pathlib import Path

from fastapi.testclient import TestClient

import app.api.main as principal
from app.cupos.repositorio import RepositorioCuposEnMemoria
from app.dominio.modelos import Refugio
from app.reportes.repositorio import RepositorioEnMemoria
from app.seguridad.tokens import EmisorTokens
from app.usuarios.repositorio import RepositorioUsuariosEnMemoria


def cliente():
    return TestClient(principal.crear_app(
        RepositorioEnMemoria(), RepositorioCuposEnMemoria(Refugio("Refugio demo", 40)),
        repositorio_usuarios=RepositorioUsuariosEnMemoria(),
        emisor_tokens=EmisorTokens("secreto-de-pruebas-con-mas-de-32-caracteres")))


def test_panel_compilado_se_sirve_con_politica_de_seguridad(tmp_path, monkeypatch):
    (tmp_path / "index.html").write_text("<!doctype html><div id='raiz'></div>")
    monkeypatch.setattr(principal, "CARPETA_PANEL", tmp_path)
    respuesta = cliente().get("/panel/")
    assert respuesta.status_code == 200 and "raiz" in respuesta.text
    assert "script-src 'self'" in respuesta.headers["Content-Security-Policy"]


def test_sin_compilar_el_panel_no_existe(tmp_path, monkeypatch):
    monkeypatch.setattr(principal, "CARPETA_PANEL", tmp_path / "no-existe")
    assert cliente().get("/panel/").status_code == 404


# --- #555: «Patitas Personal», app aparte de la PWA ciudadana --------------------------------

RAIZ = Path(__file__).resolve().parents[1]
MANIFIESTO_PANEL = RAIZ / "panel" / "public" / "manifest.webmanifest"


def test_el_panel_tiene_su_propio_manifiesto_con_alcance_panel():
    panel = json.loads(MANIFIESTO_PANEL.read_text(encoding="utf-8"))
    assert panel["name"] == "Patitas Personal"
    assert panel["id"] == panel["start_url"] == panel["scope"] == "/panel/"
    assert panel["display"] == "standalone"
    assert all((MANIFIESTO_PANEL.parent / i["src"]).exists() for i in panel["icons"])
    pwa = json.loads((RAIZ / "app" / "pwa" / "manifest.webmanifest").read_text(encoding="utf-8"))
    assert pwa["scope"] == "/app/" and pwa["name"] != panel["name"]  # no se mezclan


def test_el_manifiesto_del_panel_se_sirve_como_manifiesto(tmp_path, monkeypatch):
    (tmp_path / "index.html").write_text("<!doctype html><div id='raiz'></div>")
    (tmp_path / "manifest.webmanifest").write_text(MANIFIESTO_PANEL.read_text(encoding="utf-8"),
                                                   encoding="utf-8")
    monkeypatch.setattr(principal, "CARPETA_PANEL", tmp_path)
    respuesta = cliente().get("/panel/manifest.webmanifest")
    assert respuesta.status_code == 200
    assert respuesta.headers["content-type"].startswith("application/manifest+json")
    assert "manifest-src 'self'" in respuesta.headers["Content-Security-Policy"]


def test_la_pagina_del_panel_enlaza_su_manifiesto_y_no_el_de_la_pwa():
    html = (RAIZ / "panel" / "index.html").read_text(encoding="utf-8")
    assert '<link rel="manifest" href="/panel/manifest.webmanifest" />' in html
    assert "/app/manifest.webmanifest" not in html
