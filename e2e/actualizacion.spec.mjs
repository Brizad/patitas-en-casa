// #532: la versión nueva del service worker toma el control sola y la página se recarga UNA vez
// (nunca en bucle); con un reporte a medias, en vez de recargar avisa «Hay una versión nueva».
// Aquí el service worker sí se permite (playwright.config lo bloquea en las demás pruebas).
import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "allow" });

const cambio = (page) => page.evaluate(() => navigator.serviceWorker.dispatchEvent(new Event("controllerchange")));

test("la versión nueva reemplaza a la vieja sin recargar en bucle", async ({ page }) => {
  let cargas = 0;
  page.on("load", () => { cargas += 1; });
  await page.goto("/app/#reportar");
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 30_000 });
  await page.waitForTimeout(1500);
  expect(cargas).toBe(1); // la primera instalación no recarga

  await page.reload(); // ahora hay una versión que la controla
  await expect.poll(() => cargas).toBe(2);
  const recarga = page.waitForEvent("load");
  await cambio(page);
  await cambio(page).catch(() => {}); // un segundo aviso no vuelve a recargar
  await recarga;
  await page.waitForTimeout(2000);
  expect(cargas).toBe(3); // una sola recarga

  await page.locator("#descripcion").fill("Perrito herido en la pata, cojea mucho");
  await cambio(page);
  await expect(page.locator("#aviso-version")).toBeVisible();
  await page.waitForTimeout(1000);
  expect(cargas).toBe(3); // con un reporte a medias no recarga sola
  await page.getByRole("button", { name: "Actualizar" }).click();
  await expect.poll(() => cargas).toBe(4);
});
