// RN-09 (#558): antes de publicar, el coordinador ve qué requisitos de salud se cumplen y cuáles
// faltan; «Publicar» queda deshabilitado con el motivo. En la demo, Michi (en tratamiento, sin
// esterilizar ni concepto) no cumple. El CI arranca la API con PATITAS_DEMO_CONTRASENA.
import { expect, test } from "@playwright/test";

const CLAVE = process.env.PATITAS_DEMO_CONTRASENA;

test.skip(!CLAVE, "Falta PATITAS_DEMO_CONTRASENA (ver docs/aprende/e2e.md).");

test("el coordinador ve el requisito que falta y no puede publicar a Michi", async ({ page }) => {
  await page.goto("/panel/");
  await page.getByLabel("Correo").fill("coordinador@demo.patitas.co");
  await page.getByLabel("Contraseña").fill(CLAVE);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.getByRole("button", { name: "Adopciones" }).click();

  const formulario = page.locator("form", { has: page.getByRole("heading", { name: "Publicar para adopción" }) });
  await formulario.getByRole("combobox", { name: "Animal", exact: true }).selectOption({ label: "Michi (gato)" });
  const lista = formulario.getByRole("list", { name: "Requisitos de salud para publicar" });
  await expect(lista.getByRole("listitem").filter({ hasText: "Concepto «apto» del veterinario" }))
    .toContainText("falta");
  await expect(lista.getByRole("listitem").filter({ hasText: "Vacunación al día" }))
    .toContainText("cumple");
  await expect(page.getByText(/No se puede publicar todavía: .*falta el concepto “apto” del veterinario/))
    .toBeVisible();
  await expect(formulario.getByRole("button", { name: "Publicar", exact: true })).toBeDisabled();
});
