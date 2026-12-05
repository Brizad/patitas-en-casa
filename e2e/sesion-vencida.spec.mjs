// #557: una sesión vencida vuelve a la entrada con un mensaje claro (nunca «Correo o contraseña
// incorrectos.») y, dos minutos antes, «Seguir conectado» la renueva. El CI arranca la API con el
// modo demostración y PATITAS_DEMO_CONTRASENA.
import { expect, test } from "@playwright/test";

const CLAVE = process.env.PATITAS_DEMO_CONTRASENA;
const MENSAJE = "Tu sesión se cerró por seguridad después de un rato sin uso. Vuelve a entrar.";

test.skip(!CLAVE, "Falta PATITAS_DEMO_CONTRASENA (ver docs/aprende/e2e.md).");

/** Un token con la hora de vencer en el pasado: el servidor lo rechaza con 401. */
function tokenVencido() {
  const base64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const hace = Math.floor(Date.now() / 1000) - 3600;
  return `${base64({ alg: "HS256", typ: "JWT" })}.${base64({
    sub: "veterinaria@demo.patitas.co", rol: "veterinario", iss: "patitas-en-casa", iat: hace, exp: hace + 1800,
  })}.firma`;
}

async function entrarComoVet(page) {
  await page.goto("/panel/");
  await page.getByLabel("Correo").fill("veterinaria@demo.patitas.co");
  await page.getByLabel("Contraseña").fill(CLAVE);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Cola de triaje" })).toBeVisible();
}

test("con el token vencido, la siguiente carga vuelve a la entrada con el mensaje nuevo", async ({ page }) => {
  await entrarComoVet(page);
  // Desde aquí cada llamada lleva un token vencido, como si hubieran pasado los 30 minutos.
  await page.route("**/*", (ruta) => {
    const cabeceras = ruta.request().headers();
    if (cabeceras.authorization) cabeceras.authorization = `Bearer ${tokenVencido()}`;
    return ruta.continue({ headers: cabeceras });
  });
  // Pide otra carga. Si una carga en curso (la primera o la automática) ya recibió el 401, la
  // sesión pudo cerrarse antes: por eso no se espera al botón y se reintenta hasta ver la entrada.
  await expect(async () => {
    await page.evaluate(() => [...document.querySelectorAll("button")]
      .find((b) => b.textContent.includes("Actualizar") && !b.disabled)?.click());
    await expect(page.getByRole("heading", { name: /Hola de nuevo/ })).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });
  await expect(page.getByRole("status").filter({ hasText: MENSAJE })).toBeVisible();
  await expect(page.getByText("Correo o contraseña incorrectos.")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Salir" })).toHaveCount(0);
});

test("dos minutos antes avisa; «Seguir conectado» renueva y, si no, se cierra sola", async ({ page }) => {
  await page.clock.install();
  await entrarComoVet(page);

  await page.clock.fastForward("28:05");
  const aviso = page.getByRole("status").filter({ hasText: "Tu sesión está por cerrarse" });
  await expect(aviso).toBeVisible();
  const renovada = page.waitForResponse((r) => r.url().endsWith("/auth/renovar"));
  await page.getByRole("button", { name: "Seguir conectado" }).click();
  expect((await renovada).status()).toBe(200);
  await expect(aviso).toHaveCount(0);

  // Sin tocar nada, la sesión renovada también vence: vuelve a la entrada sola.
  await page.clock.fastForward("30:10");
  await expect(page.getByRole("heading", { name: /Hola de nuevo/ })).toBeVisible();
  await expect(page.getByText(MENSAJE)).toBeVisible();
});
