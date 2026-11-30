# Detector de perro o gato en el teléfono (#532)

En «Reportar», el paso «Foto o video» revisa si en lo que se adjunta aparece un perro o un gato.
Es una **ayuda** para el ciudadano (le avisa si conviene tomar otra foto) y para el veterinario
(ve si el reporte trae un animal). Nunca bloquea el envío ni decide la prioridad.

## Qué modelo es

- **COCO-SSD**, versión `lite_mobilenet_v2` (SSDLite + MobileNet v2), entrenado por Google con el
  conjunto COCO (80 clases). De sus clases solo se usan `dog` → perro y `cat` → gato.
- Corre con **TensorFlow.js** 4.22 en el navegador (WebGL si el teléfono lo tiene; si no, CPU).
- Licencia Apache-2.0 (`app/pwa/vendor/tfjs/LICENSE` y `app/pwa/vendor/coco-ssd/LICENSE`).
- Los pesos originales (float32) pesan 18 MB. `scripts/ia/cuantizar_coco_ssd.py` los pasa a
  **uint8** con el formato de cuantización que TensorFlow.js ya sabe leer: quedan en 4,5 MB
  (`app/pwa/vendor/coco-ssd/modelo/`). Se probó con una foto real de un perro (`max.jpg`): lo
  detecta con el recuadro sobre el animal.

## Dónde corre y qué se envía

- **Todo corre en el teléfono.** La foto y el video no se envían a Google ni a ningún tercero para
  esto: los archivos del modelo están en el repositorio y se sirven desde `/app/vendor/` (la CSP
  solo admite scripts del propio sitio). No hay CDN.
- Se cargan **solo al llegar al paso 3** («Preparando el detector…»). Si no cargan (sin señal la
  primera vez, un navegador viejo), el reporte va con `animal_detectado = sin_analizar`.
- Al reporte solo viaja el **resultado**: el animal detectado (perro, gato, ninguno o
  sin_analizar), la confianza máxima, los recuadros de la foto (en proporción, de 0 a 1) y, para
  el video, el % de cuadros con el animal y tres notas de calidad (luz, nitidez y duración, de 0
  a 1). La foto y el video se suben como siempre (#504, #125), solo para el personal del refugio.

## Cómo decide

| Qué | Regla |
|-----|-------|
| «Vemos un perro/gato» | Clase `dog` o `cat` con confianza ≥ 0,5. |
| Foto | Se analiza una copia de 640 px como máximo; recuadro lila (#7A5AF8, 3 px, esquinas redondeadas) con «Perro 87 %». |
| Video | Mientras se reproduce, un cuadro cada ~0,4 s, reducido a 320 px. Si el teléfono tarda más de 300 ms por cuadro, analiza menos seguido. |
| Animal visible | % de los cuadros analizados con un perro o gato (≥ 40 % para «sirve»). |
| Luz | Brillo medio (0–255) del cuadro en 96 px; bien entre 50 y 210. |
| Nitidez | Varianza del Laplaciano del cuadro en gris, en 96 px; bien desde 40 («Se ve movido, intenta quieto»). |
| Duración | Bien desde 3 s; la nota llega a 1 a los 10 s. |

Con todo en rango: «✓ Este video sirve». Si no, consejos concretos («Está muy oscuro», «El animal
casi no aparece»…). Igual se puede enviar así.

## Límites que hay que conocer

- El modelo se equivoca: puede no ver un animal escondido o de noche, o confundir otro animal.
  Por eso es un aviso, no una regla, y la decisión sigue siendo del veterinario (RN-06).
- El resultado lo calcula el teléfono: alguien que manipule la app podría mandar otro. El
  veterinario siempre ve la foto o el video reales.
- El análisis de puntos del cuerpo (DeepLabCut, #125) es otra cosa: lo hace el trabajador local
  con el video, después.
