// #557: mientras una carga falla, las tarjetas no muestran 0 ni «—» como si fueran datos reales.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Actividad, ResumenCola, TuSemana } from "./ColaLado";
import { resumenCola } from "./panelVet";

const nada = () => {};
const resumen = resumenCola([]);
const numeros = (html: string) => [...html.matchAll(/<b>([^<]*)<\/b>/g)].map((m) => m[1]);

describe("tarjetas del veterinario en error (#557)", () => {
  it("el resumen con la carga fallida pide «Reintentar» y no muestra ceros", () => {
    const html = renderToStaticMarkup(
      <ResumenCola resumen={resumen} revisadosHoy={null} alRevisar={nada} error alReintentar={nada} />);
    expect(html).toContain("No se pudo cargar el resumen del turno.");
    expect(html).toContain("Reintentar");
    expect(numeros(html)).toEqual([]);
    expect(html).not.toContain("—");
  });

  it("«Tu semana» y «Actividad reciente» en error piden «Reintentar», sin «—»", () => {
    for (const html of [renderToStaticMarkup(<TuSemana semana="error" />),
                        renderToStaticMarkup(<Actividad eventos="error" />)]) {
      expect(html).toContain("Reintentar");
      expect(html).toContain('role="alert"');
      expect(html).not.toContain("—");
    }
  });

  it("mientras cargan dicen «Cargando…», no «—»", () => {
    expect(renderToStaticMarkup(<TuSemana semana={null} />)).toContain("Cargando…");
    expect(renderToStaticMarkup(<Actividad eventos={null} />)).toContain("Cargando…");
  });

  it("«Revisados hoy» sin dato no se ve resaltada; solo Críticos o Atrasados con algo", () => {
    const html = renderToStaticMarkup(
      <ResumenCola resumen={{ ...resumen, criticos: 2 }} revisadosHoy={null} alRevisar={nada} />);
    const tarjetas = [...html.matchAll(/vet-kpi--(\w+)/g)].map((m) => m[1]);
    expect(tarjetas).toEqual(["calma", "alerta", "calma", "calma"]);
  });
});
