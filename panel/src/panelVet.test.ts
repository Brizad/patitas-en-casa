import { describe, expect, it } from "vitest";
import type { ReporteEnCola } from "./api";
import {
  Semana, barrasCalidad, casosAbiertos, estadoTarjeta, pinesDelTurno, semanaVacia, barrasSemana, esperaCorta, etiquetaDeteccion, fechaDeHoy, filtrarCola, momentoCorto, nombreCorto, resumenCola, textoMinutos,
  tituloEvento,
} from "./panelVet";

// Domingo 29 de noviembre de 2026, 3:00 p. m. en Colombia.
const AHORA = Date.parse("2026-11-29T20:00:00Z");
const caso = (codigo: string, extra: Partial<ReporteEnCola> = {}): ReporteEnCola => ({
  codigo, prioridad: "alta", estado: "pendiente", confianza: 0.7, evidencias: [], version_modelo: null,
  posibles_duplicados: [], descripcion: "Perro herido en la vía", creado_en: "2026-11-29T19:00:00Z",
  video_segundos: null, nivel: "alta", atrasado: false, especie: "perro", estado_animal: null, foto: null,
  ubicacion: { latitud: null, longitud: null, direccion: null, comuna: null }, ...extra });

describe("panel del veterinario (#522)", () => {
  it("las tarjetas de arriba cuentan la cola real", () => {
    const cola = [
      caso("A", { nivel: "urgente" }),
      caso("B", { creado_en: "2026-11-28T12:00:00Z" }), // ayer
      caso("C", { nivel: "urgente", atrasado: true, creado_en: "2026-11-20T12:00:00Z" }),
    ];
    expect(resumenCola(cola, AHORA)).toEqual({ porRevisar: 2, nuevosHoy: 1, criticos: 1, atrasados: 1 });
    expect(resumenCola([], AHORA)).toEqual({ porRevisar: 0, nuevosHoy: 0, criticos: 0, atrasados: 0 });
  });

  it("el buscador encuentra por código o barrio, sin importar tildes ni mayúsculas", () => {
    const cola = [caso("35RU6CG0", { ubicacion: { latitud: null, longitud: null, direccion: "Calle 10, Atalaya", comuna: 5 } }),
      caso("V4QFW451")];
    expect(filtrarCola(cola, "35ru").map((r) => r.codigo)).toEqual(["35RU6CG0"]);
    expect(filtrarCola(cola, "comuna 5").map((r) => r.codigo)).toEqual(["35RU6CG0"]);
    expect(filtrarCola(cola, "ATALAYÁ").map((r) => r.codigo)).toEqual(["35RU6CG0"]);
    expect(filtrarCola(cola, "  ")).toHaveLength(2);
    expect(filtrarCola(cola, "caobos")).toEqual([]);
    // #528: los reportes nuevos traen el barrio (sin comuna) y también se encuentran por él.
    const nuevo = caso("N3W0B4RR", { ubicacion: { latitud: 7.88, longitud: -72.49, direccion: null, comuna: null,
      barrio: "Los Caobos" } });
    expect(filtrarCola([...cola, nuevo], "caobos").map((r) => r.codigo)).toEqual(["N3W0B4RR"]);
  });

  it("fecha, saludo y tiempos con su formato", () => {
    expect(fechaDeHoy(AHORA)).toBe("Domingo 29 de noviembre");
    expect(nombreCorto("Ana Pérez")).toBe("Ana");
    expect(nombreCorto("Dra. Ana Pérez")).toBe("Dra. Ana");
    expect(esperaCorta("2026-11-29T19:48:00Z", AHORA)).toBe("12 min");
    expect(momentoCorto("2026-11-29T14:41:00Z", AHORA)).toMatch(/^hoy · 9:41\sa\.\s?m\.$/);
    expect(momentoCorto("2026-11-27T14:41:00Z", AHORA)).toMatch(/^27 nov · 9:41/);
    expect(esperaCorta("2026-11-29T13:00:00Z", AHORA)).toBe("7 h");
    expect(esperaCorta("2026-11-26T20:00:00Z", AHORA)).toBe("3 d");
    expect([textoMinutos(null), textoMinutos(18), textoMinutos(80), textoMinutos(120)])
      .toEqual(["—", "18 min", "1 h 20 min", "2 h"]);
  });

  it("la semana: de lunes a domingo, hoy marcado y los días que no han llegado sin número", () => {
    const s: Semana = { hoy: "2026-11-27", total: 9, revisados_hoy: 4, tiempo_medio_minutos: 18,
      dias: ["23", "24", "25", "26", "27", "28", "29"].map((d, i) => ({ fecha: `2026-11-${d}`, revisados: [3, 0, 2, 0, 4, 0, 0][i] })) };
    const barras = barrasSemana(s);
    expect(barras.map((b) => b.dia)).toEqual(["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"]);
    expect(barras.filter((b) => b.hoy).map((b) => b.dia)).toEqual(["Vie"]);
    expect(barras.filter((b) => b.futuro).map((b) => b.dia)).toEqual(["Sáb", "Dom"]);
    expect(barras[4].alto).toBe(92); // el día con más
    expect(barras[1].alto).toBe(6); // cero: un mínimo para que se vea la barra
    expect(barras.reduce((n, b) => n + b.valor, 0)).toBe(s.total); // coincide con el total
  });

  it("el informe dice cuántas fotos trae, solo si las trae", () => {
    const e = { tipo: "informe" as const, codigo: "X", fecha: "", detalle: "Andrés", fotos: 2 };
    expect(tituloEvento(e)).toBe("Informe con 2 fotos");
    expect(tituloEvento({ ...e, fotos: 0 })).toBe("Informe de rescate");
  });
});

describe("#532: lo que vio el detector del teléfono", () => {
  it("la etiqueta de la cola", () => {
    expect(etiquetaDeteccion({ animal: "perro", confianza: 0.87, cajas: [], video: null }))
      .toEqual({ texto: "✓ Perro detectado (87 %)", bien: true });
    expect(etiquetaDeteccion({ animal: "gato", confianza: 0.6, cajas: [], video: null })?.texto)
      .toBe("✓ Gato detectado (60 %)");
    expect(etiquetaDeteccion({ animal: "ninguno", confianza: 0.2, cajas: [], video: null }))
      .toEqual({ texto: "⚠ Sin animal detectado", bien: false });
    expect(etiquetaDeteccion({ animal: "sin_analizar", confianza: null, cajas: [], video: null })).toBeNull();
    expect(etiquetaDeteccion(null)).toBeNull(); // reportes de antes: nada inventado
  });

  it("las barras de calidad del video, solo si hubo video", () => {
    expect(barrasCalidad({ animal: "perro", confianza: 0.9, cajas: [], video: null })).toEqual([]);
    expect(barrasCalidad({ animal: "perro", confianza: 0.9, cajas: [],
      video: { visible: 0.83, luz: 0.8, nitidez: 1, duracion: 0.4 } }).map((b) => b.valor)).toEqual([83, 80, 100, 40]);
  });
});

describe("panel del veterinario más claro (#546)", () => {
  it("se resalta solo la tarjeta con algo que atender; las que están en 0 se ven suaves", () => {
    expect(estadoTarjeta(9, true)).toBe("alerta"); // atrasados o críticos
    expect(estadoTarjeta(0, true)).toBe("calma");
    expect(estadoTarjeta(4, false)).toBe("normal"); // por revisar: no es una alarma
    expect(estadoTarjeta(0, false)).toBe("calma");
    expect(estadoTarjeta(null, false)).toBe("calma"); // #557: sin dato, tenue, nunca resaltada
  });

  it("una semana sin revisiones muestra el mensaje amable, no barras en cero", () => {
    const semana: Semana = { dias: [], hoy: "2026-12-03", total: 0, revisados_hoy: 0, tiempo_medio_minutos: null };
    expect(semanaVacia(semana)).toBe(true);
    expect(semanaVacia({ ...semana, total: 2 })).toBe(false);
  });
});

describe("mapa del turno (#546)", () => {
  it("un pin por caso abierto con punto, del color de su prioridad", () => {
    const punto = { latitud: 7.89, longitud: -72.5, direccion: null, comuna: null };
    const pines = pinesDelTurno([
      caso("A", { prioridad: "critica", ubicacion: punto }),
      caso("B", { prioridad: "baja", ubicacion: { ...punto, latitud: 7.9 } }),
      caso("C"), // sin punto (reportes viejos): no va al mapa
    ]);
    expect(pines).toEqual([
      { codigo: "A", prioridad: "critica", color: "#D93B3B", latitud: 7.89, longitud: -72.5 },
      { codigo: "B", prioridad: "baja", color: "#5BBF7A", latitud: 7.9, longitud: -72.5 },
    ]);
  });

  it("cuenta los casos abiertos en español", () => {
    expect(casosAbiertos(1)).toBe("1 caso abierto");
    expect(casosAbiertos(9)).toBe("9 casos abiertos");
    expect(casosAbiertos(0)).toBe("No hay casos abiertos");
  });
});
