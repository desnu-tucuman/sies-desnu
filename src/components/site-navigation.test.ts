import { describe, expect, it } from "vitest";
import { activeNavigationHref, NAVIGATION_SECTIONS } from "./site-navigation";

describe("estado activo de la navegación principal", () => {
  it("activa una sola sección para la ruta principal o una ruta interna", () => {
    for (const { href } of NAVIGATION_SECTIONS) {
      expect(activeNavigationHref(href)).toBe(href);
      expect(activeNavigationHref(`${href}/detalle`)).toBe(href);
      expect(NAVIGATION_SECTIONS.filter((section) => section.href === activeNavigationHref(`${href}/detalle`))).toHaveLength(1);
    }
  });

  it("no activa secciones ajenas ni coincidencias parciales", () => {
    expect(activeNavigationHref("/")).toBeUndefined();
    expect(activeNavigationHref("/becas-progresar")).toBeUndefined();
    expect(activeNavigationHref("/mapa-extra")).toBeUndefined();
  });
});
