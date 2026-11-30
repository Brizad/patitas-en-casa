"""Pesos de COCO-SSD (lite_mobilenet_v2) cuantizados a uint8 para la PWA (#532).

El detector de perros y gatos de «Reportar» corre en el teléfono con TensorFlow.js. Los pesos
originales (float32, de Google, licencia Apache-2.0) pesan 18 MB: demasiado para datos móviles.
Este script los pasa a uint8 con el formato de cuantización que TensorFlow.js ya sabe leer
(«quantization»: min, scale y dtype en el manifiesto), así quedan en ~4,5 MB. Los int32 no cambian.

    python -m scripts.ia.cuantizar_coco_ssd CARPETA_ORIGEN app/pwa/vendor/coco-ssd

CARPETA_ORIGEN tiene model.json y los group1-shardNof5 descargados de
https://storage.googleapis.com/tfjs-models/savedmodel/ssdlite_mobilenet_v2/ (solo se hace una vez;
la PWA nunca los pide a Google).
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np

TAM_TROZO = 4 * 1024 * 1024  # como los originales: trozos de 4 MB


def cuantizar(origen: Path, destino: Path) -> tuple[int, int]:
    modelo = json.loads((origen / "model.json").read_text(encoding="utf-8"))
    grupos = modelo["weightsManifest"]
    datos = b"".join((origen / p).read_bytes() for g in grupos for p in g["paths"])
    salida, pesos, posicion = bytearray(), [], 0
    for peso in (w for g in grupos for w in g["weights"]):
        cuantos = int(np.prod(peso["shape"])) if peso["shape"] else 1
        trozo = datos[posicion:posicion + cuantos * 4]
        posicion += cuantos * 4
        if peso["dtype"] != "float32":
            salida += trozo
            pesos.append(peso)
            continue
        valores = np.frombuffer(trozo, dtype="<f4")
        minimo, maximo = float(valores.min()), float(valores.max())
        escala = (maximo - minimo) / 255 or 1.0
        enteros = np.round((valores - minimo) / escala).clip(0, 255).astype(np.uint8)
        salida += enteros.tobytes()
        pesos.append({**peso, "quantization": {"min": minimo, "scale": escala, "dtype": "uint8",
                                               "original_dtype": "float32"}})
    assert posicion == len(datos), "el manifiesto no coincide con los trozos"
    destino.mkdir(parents=True, exist_ok=True)
    nombres = []
    for n, inicio in enumerate(range(0, len(salida), TAM_TROZO), start=1):
        total = -(-len(salida) // TAM_TROZO)
        nombre = f"group1-shard{n}of{total}"
        (destino / nombre).write_bytes(salida[inicio:inicio + TAM_TROZO])
        nombres.append(nombre)
    modelo["weightsManifest"] = [{"paths": nombres, "weights": pesos}]
    (destino / "model.json").write_text(json.dumps(modelo, separators=(",", ":")), encoding="utf-8")
    return len(datos), len(salida)


if __name__ == "__main__":
    antes, despues = cuantizar(Path(sys.argv[1]), Path(sys.argv[2]))
    print(f"{antes / 1e6:.1f} MB -> {despues / 1e6:.1f} MB")
