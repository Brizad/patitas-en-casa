// Cambio de rol en modo demostración (#545): se entra una vez como veterinaria de demo y se salta
// a otras cuentas de demo sin contraseña. El CI arranca la API con PATITAS_DEMO_ACTIVA=true.
import { expect, test } from "@playwright/test";

const CLAVE = process.env.PATITAS_DEMO_CONTRASENA;

test.skip(!CLAVE, "Falta PATITAS_DEMO_CONTRASENA (ver docs/aprende/e2e.md).");

async function cambiarA(page, rol) {
  const boton = page.getByRole("button", { name: "Cambiar de rol" });
  await boton.click();
  await expect(boton).toHaveAttribute("aria-expanded", "true");
  await page.getByRole("menuitem", { name: rol }).click();
}

test("veterinaria → rescatista → coordinador, sin cerrar sesión", async ({ page }) => {
  await page.goto("/panel/");
  await page.getByLabel("Correo").fill("veterinaria@demo.patitas.co");
  await page.getByLabel("Contraseña").fill(CLAVE);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByText("MODO DEMOSTRACIÓN")).toBeVisible();

  // El menú abre y cierra con el teclado; Escape devuelve el foco al botón.
  const boton = page.getByRole("button", { name: "Cambiar de rol" });
  await boton.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: /Veterinario/ })).toBeFocused();
  await expect(page.getByText("Estás aquí")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(boton).toHaveAttribute("aria-expanded", "false");
  await expect(boton).toBeFocused();

  await cambiarA(page, /Rescatista/);
  await expect(page.getByRole("heading", { name: "Ofertas de rescate" })).toBeVisible();

  await cambiarA(page, /Coordinador/);
  await expect(page.getByRole("heading", { name: "Refugio", level: 1 })).toBeVisible();
});
