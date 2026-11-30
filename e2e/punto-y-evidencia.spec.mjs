// #532: el reporte necesita un punto (GPS o pin) dentro de la zona de atención y al menos una foto o
// un video. El texto de referencia no cuenta como ubicación. El límite por hora responde con un
// mensaje amable. Sin señal se guarda con la foto.
import { expect, test } from "@playwright/test";
import { FOTO } from "./reportar-comun.mjs";

const DESCRIPCION = "Perrito herido en la pata, cojea mucho y no se deja tocar";

async function alPaso2(page) {
  await page.goto("/app/#reportar");
  await page.locator("#descripcion").fill(DESCRIPCION);
  await page.getByRole("button", { name: "Siguiente" }).click();
  return page.getByRole("combobox", { name: "Referencia (opcional)" });
}

for (const ancho of [1440, 390]) {
  test(`${ancho} px: sin punto no avanza; escribir no basta; elegir un barrio sí`, async ({ page }) => {
    await page.setViewportSize({ width: ancho, height: 900 });
    const campo = await alPaso2(page);
    const siguiente = page.getByRole("button", { name: "Siguiente" });
    await expect(siguiente).toBeDisabled();
    await expect(page.locator("#falta-punto")).toHaveText("Marca en el mapa dónde está o usa tu GPS");
    await campo.fill("Frente al parque de la iglesia"); // solo texto: no es un punto
    await expect(siguiente).toBeDisabled();
    await campo.fill("caobos");
    await page.getByRole("option", { name: "Los Caobos · Cúcuta" }).click();
    await expect(siguiente).toBeEnabled();
    await expect(page.locator("#falta-punto")).toBeHidden();
  });
}

test("un punto fuera de la zona no deja seguir", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 4.711, longitude: -74.072 }); // Bogotá
  await alPaso2(page);
  await page.locator("#usar-gps").click();
  await expect(page.locator("#falta-punto")).toHaveText("Ese punto está fuera de nuestra zona de atención");
  await expect(page.getByRole("button", { name: "Siguiente" })).toBeDisabled();
});

test("sin foto ni video no pasa del paso 3; con la foto sí", async ({ page }) => {
  const campo = await alPaso2(page);
  await campo.fill("caobos");
  await page.getByRole("option", { name: "Los Caobos · Cúcuta" }).click();
  await page.getByRole("button", { name: "Siguiente" }).click();
  await expect(page.getByRole("heading", { name: "Foto o video" })).toBeVisible();
  await page.getByRole("button", { name: "Siguiente" }).click();
  await expect(page.locator("#error-evidencia")).toHaveText("Adjunta una foto o un video del animal.");
  await expect(page.getByRole("heading", { name: "Foto o video" })).toBeVisible();
  await page.locator("#foto").setInputFiles(FOTO);
  await expect(page.locator("#error-evidencia")).toBeHidden();
  await page.getByRole("button", { name: "Siguiente" }).click();
  await expect(page.getByRole("heading", { name: "¿Te avisamos cuando lo revisen?" })).toBeVisible();
  await expect(page.locator("#resumen")).toContainText("Foto");
});

test("el límite por hora se dice con un mensaje amable y lleva el identificador del teléfono", async ({ page }) => {
  let dispositivo = null;
  await page.route("**/reportes", (r) => {
    dispositivo = r.request().headers()["x-dispositivo"];
    return r.fulfill({ status: 429, json: { detail: "Ya enviaste 3 reportes en la última hora. Si es una emergencia, llama a la línea del refugio." } });
  });
  const campo = await alPaso2(page);
  await campo.fill("caobos");
  await page.getByRole("option", { name: "Los Caobos · Cúcuta" }).click();
  await page.getByRole("button", { name: "Siguiente" }).click();
  await page.locator("#foto").setInputFiles(FOTO);
  await page.getByRole("button", { name: "Siguiente" }).click();
  await page.getByRole("button", { name: "Enviar reporte" }).click();
  await expect(page.locator("#mensaje-reporte")).toContainText("Ya enviaste 3 reportes en la última hora");
  expect(dispositivo).toMatch(/^[0-9a-f]{32}$/);
  expect(await page.evaluate(() => localStorage.getItem("patitas.pendientes"))).toBeNull(); // no queda en cola
});

test("sin señal se guarda con la foto para enviarla después", async ({ page, context }) => {
  const campo = await alPaso2(page);
  await campo.fill("caobos");
  await page.getByRole("option", { name: "Los Caobos · Cúcuta" }).click();
  await page.getByRole("button", { name: "Siguiente" }).click();
  await page.locator("#foto").setInputFiles(FOTO);
  await expect(page.locator("#info-foto")).toContainText("Foto lista");
  await page.getByRole("button", { name: "Siguiente" }).click();
  await context.setOffline(true);
  await page.getByRole("button", { name: "Enviar reporte" }).click();
  await expect(page.locator("#mensaje-reporte")).toContainText("guardamos tu reporte");
  const cola = await page.evaluate(() => JSON.parse(Object.entries(localStorage)
    .find(([k]) => k.includes("pendientes"))?.[1] || "[]"));
  expect(cola).toHaveLength(1);
  expect(cola[0].foto).toMatch(/^data:image\/jpeg;base64,/);
  expect(cola[0].datos).toMatchObject({ con_foto: true, latitud: 7.88296 });
  await context.setOffline(false);
});
