"""Barrios de Cúcuta y su área metropolitana desde OpenStreetMap (#528).

Genera UNA VEZ `app/pwa/barrios.json`, el archivo estático del autocompletado de «Reportar»: los
lugares con place=neighbourhood, suburb o quarter dentro de los municipios de Cúcuta, Villa del
Rosario, Los Patios y El Zulia, con su nombre, municipio y coordenadas del centro (tal como los
trae OpenStreetMap: no se inventa ni se corrige ninguno). Volver a correrlo actualiza la lista:

    python -m scripts.geo.barrios_osm

Datos © OpenStreetMap contributors, licencia ODbL (https://www.openstreetmap.org/copyright). La
atribución va dentro del archivo y en el mapa de la PWA.
"""
from __future__ import annotations

import json
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from datetime import UTC, datetime
from pathlib import Path

OVERPASS = "https://overpass-api.de/api/interpreter"
DESTINO = Path(__file__).resolve().parents[2] / "app" / "pwa" / "barrios.json"
ATRIBUCION = "© OpenStreetMap contributors, ODbL"
# Nombre del municipio en OpenStreetMap (límite administrativo de nivel 6 en Colombia) → el que se
# muestra en la sugerencia («Caobos · Cúcuta»).
MUNICIPIOS = {"San José de Cúcuta": "Cúcuta", "Cúcuta": "Cúcuta",
              "Villa del Rosario": "Villa del Rosario", "Los Patios": "Los Patios",
              "El Zulia": "El Zulia"}


def consulta(nombre: str) -> str:
    return f"""[out:json][timeout:90];
rel["boundary"="administrative"]["admin_level"="6"]["name"="{nombre}"];
map_to_area->.m;
nwr["place"~"^(neighbourhood|suburb|quarter)$"]["name"](area.m);
out center tags;"""


def pedir(texto: str, intentos: int = 4) -> dict:
    """Overpass a veces responde 429/502/504 por carga: se reintenta con espera creciente."""
    cuerpo = urllib.parse.urlencode({"data": texto}).encode()
    solicitud = urllib.request.Request(OVERPASS, cuerpo,
                                       {"User-Agent": "patitas-barrios-script/1.0"})
    for intento in range(intentos):
        try:
            with urllib.request.urlopen(solicitud, timeout=120) as respuesta:
                return json.load(respuesta)
        except urllib.error.HTTPError as error:
            if error.code not in (429, 502, 503, 504) or intento == intentos - 1:
                raise
            time.sleep(15 * (intento + 1))
    raise RuntimeError("Overpass no respondió")


def clave(texto: str) -> str:
    """Para comparar sin tildes ni mayúsculas (como el autocompletado)."""
    sin = unicodedata.normalize("NFD", texto)
    return "".join(c for c in sin if unicodedata.category(c) != "Mn").casefold().strip()


def barrios_de(elementos: list[dict], municipio: str) -> list[dict]:
    salida = []
    for e in elementos:
        punto = e.get("center") or e
        if "lat" not in punto or "lon" not in punto:
            continue
        salida.append({"n": e["tags"]["name"].strip(), "m": municipio,
                       "lat": round(punto["lat"], 5), "lon": round(punto["lon"], 5)})
    return salida


def generar() -> dict:
    todos: dict[tuple[str, str], dict] = {}
    for nombre_osm, municipio in MUNICIPIOS.items():
        elementos = pedir(consulta(nombre_osm))["elements"]
        for barrio in barrios_de(elementos, municipio):
            todos.setdefault((clave(barrio["n"]), municipio), barrio)  # un nombre por municipio
        time.sleep(2)  # Overpass es un servicio compartido: sin ráfagas
    barrios = sorted(todos.values(),
                     key=lambda b: (b["m"] != "Cúcuta", clave(b["m"]), clave(b["n"])))
    return {"atribucion": ATRIBUCION, "fuente": "https://www.openstreetmap.org/copyright",
            "generado": datetime.now(UTC).date().isoformat(), "barrios": barrios}


def main() -> None:
    datos = generar()
    DESTINO.write_text(json.dumps(datos, ensure_ascii=False, separators=(",", ":")) + "\n",
                       encoding="utf-8", newline="\n")
    por_municipio: dict[str, int] = {}
    for b in datos["barrios"]:
        por_municipio[b["m"]] = por_municipio.get(b["m"], 0) + 1
    print(f"{len(datos['barrios'])} barrios en {DESTINO.name}: {por_municipio}")


if __name__ == "__main__":
    main()
