// #532: en «Reportar» lo que vale es el punto (GPS o pin) y hace falta una foto o un video. Las
// pruebas que envían un reporte por la PWA marcan el punto eligiendo un barrio (mueve el pin) y
// adjuntan una foto del propio repositorio.
import { fileURLToPath } from "node:url";
import { expect } from "@playwright/test";

export const FOTO = fileURLToPath(new URL("../app/pwa/fotos/reportar-perrito.jpg", import.meta.url));

/** Del paso 2 al 4: punto en Los Caobos, una referencia y la foto. */
export async function puntoYFoto(page, referencia = "Frente al parque") {
  const campo = page.getByRole("combobox", { name: "Referencia (opcional)" });
  await campo.fill("caobos");
  await page.getByRole("option", { name: "Los Caobos · Cúcuta" }).click();
  await campo.fill(referencia);
  await page.getByRole("button", { name: "Siguiente" }).click();
  await page.locator("#foto").setInputFiles(FOTO);
  await expect(page.locator("#info-foto")).toContainText("Foto lista");
  await page.getByRole("button", { name: "Siguiente" }).click();
}
