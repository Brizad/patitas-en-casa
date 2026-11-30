// #528: «Barrio o dirección» con autocompletado de barrios (OpenStreetMap, sin señal también) y de
// direcciones (Photon, simulado aquí con page.route), el pin en el mapa y el envío sin comuna.
import { expect, test } from "@playwright/test";
import { FOTO } from "./reportar-comun.mjs";

const CAOBOS = { latitud: 7.88296, longitud: -72.49514 }; // de app/pwa/barrios.json
const DESCRIPCION = "Perrito herido en la pata, cojea mucho y no se deja tocar";

async function alPaso2(page) {
  await page.goto("/app/#reportar");
  await page.locator("#descripcion").fill(DESCRIPCION);
  await page.getByRole("button", { name: "Siguiente" }).click();
  await expect(page.getByRole("heading", { name: "¿Dónde está?" })).toBeVisible();
  return page.getByRole("combobox", { name: "Referencia (opcional)" });
}

for (const ancho of [1440, 390]) {
  test.describe(`${ancho} px`, () => {
    test.use({ viewport: { width: ancho, height: 900 } });

    test("«caobos» y «CAOBOS» sugieren Los Caobos; con el teclado se elige y el pin va allá", async ({ page }) => {
      const campo = await alPaso2(page);
      await expect(page.getByText("Un barrio o una referencia. Si eliges una sugerencia, movemos el pin allí.")).toBeVisible();
      await expect(page.getByText(/Comuna/)).toHaveCount(0); // sin comunas
      for (const texto of ["caobos", "CAOBOS"]) {
        await campo.fill(texto);
        await expect(campo).toHaveAttribute("aria-expanded", "true");
        await expect(page.getByRole("option").first()).toHaveText("Los Caobos · Cúcuta");
      }
      expect(await page.getByRole("option").count()).toBeLessThanOrEqual(6);
      await campo.press("ArrowDown");
      await expect(campo).toHaveAttribute("aria-activedescendant", "sugerencia-0");
      await campo.press("Enter");
      await expect(campo).toHaveValue("Los Caobos, Cúcuta");
      await expect(campo).toHaveAttribute("aria-expanded", "false");
      await expect(page.locator("#barrio")).toHaveValue("Los Caobos");
      expect(await page.evaluate(() => window.PatitasReporte.ubicacion())).toEqual(CAOBOS);
      if (ancho > 900) await expect(page.locator(".leaflet-marker-icon")).toHaveCount(1); // el pin
      const opcion = await page.evaluate(() => document.activeElement?.id);
      expect(opcion).toBe("direccion"); // el foco sigue en el campo
      await campo.fill("caobos");
      await campo.press("Escape");
      await expect(page.getByRole("listbox")).toBeHidden();
    });
  });
}

test("el GPS llena el barrio más cercano; lo escrito a mano no se borra", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: CAOBOS.latitud + 0.001, longitude: CAOBOS.longitud });
  const campo = await alPaso2(page);
  await page.locator("#usar-gps").click();
  await expect(campo).toHaveValue("Los Caobos, Cúcuta");
  await expect(page.locator("#barrio")).toHaveValue("Los Caobos");
  await campo.fill("Frente a la panadería");
  await page.locator("#usar-gps").click();
  await expect(page.locator("#gps-titulo")).toHaveText("Ubicación tomada");
  await expect(campo).toHaveValue("Frente a la panadería");
});

test("sin red sigue sugiriendo barrios", async ({ page, context }) => {
  const campo = await alPaso2(page);
  await page.waitForLoadState("networkidle"); // barrios.json ya cargó (y queda en la caché de la app)
  await context.setOffline(true);
  await campo.fill("caobos");
  await expect(page.getByRole("option").first()).toHaveText("Los Caobos · Cúcuta");
  await context.setOffline(false);
});

test("una dirección que no es barrio se busca en Photon; si falla, no hay error", async ({ page }) => {
  let pedidos = 0;
  await page.route("https://photon.komoot.io/**", (r) => {
    pedidos += 1;
    const url = new URL(r.request().url());
    expect(url.searchParams.get("bbox")).toBe("-72.62,7.72,-72.38,8.30");
    expect(url.searchParams.get("limit")).toBe("5");
    return r.fulfill({ json: { features: [{ geometry: { coordinates: [-72.5, 7.89] },
      properties: { street: "Calle 10", housenumber: "4-50", district: "Centro", city: "Cúcuta" } }] } });
  });
  const campo = await alPaso2(page);
  await campo.pressSequentially("calle 10 4-50", { delay: 30 });
  const opcion = page.getByRole("option", { name: /Calle 10 4-50/ });
  await expect(opcion).toBeVisible();
  expect(pedidos).toBe(1); // una sola consulta al dejar de escribir (600 ms)
  await opcion.click();
  expect(await page.evaluate(() => window.PatitasReporte.ubicacion())).toEqual({ latitud: 7.89, longitud: -72.5 });

  await page.unroute("https://photon.komoot.io/**");
  await page.route("https://photon.komoot.io/**", (r) => r.abort());
  await campo.fill("");
  await campo.pressSequentially("carrera 99 sin numero", { delay: 20 });
  await page.waitForTimeout(900);
  await expect(page.getByRole("listbox")).toBeHidden();
  await expect(page.locator("#error-ubicacion")).toBeHidden(); // sin error a la vista
  await expect(campo).toHaveValue("carrera 99 sin numero"); // se guarda el texto tal cual
});

test("el reporte se envía con el barrio y sin comuna", async ({ page }) => {
  const campo = await alPaso2(page);
  await campo.fill("caobos");
  await page.getByRole("option", { name: "Los Caobos · Cúcuta" }).click();
  await page.getByRole("button", { name: "Siguiente" }).click();
  await page.locator("#foto").setInputFiles(FOTO); // #532: foto o video obligatorio
  await expect(page.locator("#info-foto")).toContainText("Foto lista");
  await page.getByRole("button", { name: "Siguiente" }).click();
  await expect(page.locator("#resumen")).toContainText("Los Caobos, Cúcuta");
  const envio = page.waitForRequest((r) => r.url().endsWith("/reportes") && r.method() === "POST");
  await page.getByRole("button", { name: "Enviar reporte" }).click();
  const cuerpo = (await envio).postDataJSON();
  expect(cuerpo).toMatchObject({ barrio: "Los Caobos", latitud: CAOBOS.latitud, longitud: CAOBOS.longitud,
    con_foto: true });
  expect(cuerpo).not.toHaveProperty("comuna");
  await expect(page.locator("#codigo-grande")).toBeVisible();
});
