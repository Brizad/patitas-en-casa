// «Mapa del turno» (#546): sin reporte elegido, el recuadro central muestra los casos abiertos con un
// pin por prioridad; el pin abre el caso (también con Enter) y «Volver al mapa» lo cierra.
import { expect, test } from "@playwright/test";

const CLAVE = process.env.PATITAS_DEMO_CONTRASENA;

test.skip(!CLAVE, "Falta PATITAS_DEMO_CONTRASENA (ver docs/aprende/e2e.md).");
test.use({ viewport: { width: 1440, height: 900 } });

test("un pin del mapa abre el caso y «Volver al mapa» lo cierra", async ({ page }) => {
  await page.goto("/panel/");
  await page.getByLabel("Correo").fill("veterinaria@demo.patitas.co");
  await page.getByLabel("Contraseña").fill(CLAVE);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Mapa del turno" })).toBeVisible();
  await expect(page.locator(".vet-leyenda-n")).toContainText(/casos? abiertos?/);

  const pin = page.locator(".pin-turno").first();
  await expect(pin).toBeVisible();
  const codigo = (await pin.getAttribute("title")).split(" · ")[0];
  await pin.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#vet-detalle-titulo")).toContainText(codigo);

  await page.getByRole("button", { name: "Volver al mapa" }).click();
  await expect(page.getByRole("heading", { name: "Mapa del turno" })).toBeVisible();
});
