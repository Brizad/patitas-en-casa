// #553: en el celular las pestañas «Reportar / Consultar» de la PWA no respondían al toque: main (mismo
// z-index que la barra y después en el DOM) las tapaba. Aquí se tocan de verdad a 360 px y se revisa
// que en la portada y en la entrada del panel nada tape lo que se puede tocar.
import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });

// Lo que el dedo toca en el centro de cada control visible es ese control (o algo suyo).
const tapados = (page) => page.evaluate(() => [...document.querySelectorAll("a, button, input, select, textarea")]
  .filter((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight
      && getComputedStyle(el).visibility !== "hidden";
  })
  .filter((el) => {
    const r = el.getBoundingClientRect();
    const arriba = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return !(el === arriba || el.contains(arriba));
  })
  .map((el) => `${el.tagName} «${(el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 30)}»`));

test("tocar «Consultar» muestra el estado y «Reportar» vuelve", async ({ page }) => {
  await page.goto("/app/#reportar");
  const pestanas = page.getByRole("navigation", { name: "Pantallas" });
  await expect(page.locator("#pantalla-reportar")).toBeVisible();
  expect(await tapados(page)).toEqual([]);

  await pestanas.getByRole("link", { name: "Consultar" }).tap();
  await expect(page.locator("#pantalla-estado")).toBeVisible();
  await expect(page.locator("#pantalla-reportar")).toBeHidden();
  await expect(pestanas.getByRole("link", { name: "Consultar" })).toHaveAttribute("aria-current", "page");
  await expect(page).toHaveURL(/#estado$/);

  await pestanas.getByRole("link", { name: "Reportar" }).tap();
  await expect(page.locator("#pantalla-reportar")).toBeVisible();
  await expect(page.locator("#pantalla-estado")).toBeHidden();
  await expect(pestanas.getByRole("link", { name: "Reportar" })).toHaveAttribute("aria-current", "page");
});

for (const [ruta, listo] of [["/", "#contenido"], ["/panel/", "button:has-text(\"Entrar\")"]]) {
  test(`a 360 px nada tapa lo que se puede tocar en ${ruta}`, async ({ page }) => {
    await page.goto(ruta);
    await page.locator(listo).first().waitFor();
    expect(await tapados(page)).toEqual([]);
  });
}
