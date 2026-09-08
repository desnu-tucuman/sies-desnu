import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  compareProgresarDepartmentNames,
  getBoundsForProgresarDepartments,
  parseProgresarDepartmentGeoJson,
  selectProgresarDepartmentFeatures,
} from "./progresar-departments";

const data = parseProgresarDepartmentGeoJson(JSON.parse(readFileSync(
  resolve(process.cwd(), "public/geo/departamentos-tucuman.geojson"),
  "utf8",
)));

const sheetNames = [
  "BURRUYACU", "CAPITAL", "CHICLIGASTA", "CRUZ ALTA", "FAMAILLA", "GRANEROS",
  "JUAN B ALBERDI", "LA COCHA", "LEALES", "LULES", "MONTEROS", "RIO CHICO",
  "SIMOCA", "TAFI DEL VALLE", "TAFI VIEJO", "TRANCAS", "YERBA BUENA",
];

describe("límites departamentales de Becas Progresar", () => {
  it("conserva los 17 MultiPolygon y sólo los atributos públicos necesarios", () => {
    expect(data.features).toHaveLength(17);
    expect(data.features.every((feature) => feature.geometry.type === "MultiPolygon")).toBe(true);
    expect(data.features.every((feature) => Object.keys(feature.properties).sort().join(",") === "codigo,nombre")).toBe(true);
  });

  it("mantiene coordenadas en el rango geográfico de Tucumán", () => {
    expect(getBoundsForProgresarDepartments(data.features)).toEqual({
      west: -66.181009,
      south: -28.015792,
      east: -64.483146,
      north: -26.059075,
    });
    const rings = data.features.flatMap((feature) => feature.geometry.coordinates.flatMap((polygon) => polygon));
    expect(rings.reduce((total, ring) => total + ring.length, 0)).toBe(22_928);
    expect(rings.every((ring) => JSON.stringify(ring[0]) === JSON.stringify(ring.at(-1)))).toBe(true);
  });

  it("relaciona exactamente los 17 nombres de BECAS_PROGRESAR mediante normalización", () => {
    expect(compareProgresarDepartmentNames(data.features, sheetNames)).toEqual({
      unmatchedGeoJson: [],
      unmatchedRecords: [],
    });
    expect(selectProgresarDepartmentFeatures(data.features, ["Juan B. Alberdi", "TAFI DEL VALLE"]).matched)
      .toEqual(expect.arrayContaining([
        expect.objectContaining({ properties: expect.objectContaining({ nombre: "Juan B. Alberdi" }) }),
        expect.objectContaining({ properties: expect.objectContaining({ nombre: "Tafí del Valle" }) }),
      ]));
  });

  it("informa nombres sin correspondencia sin aproximarlos", () => {
    expect(selectProgresarDepartmentFeatures(data.features, ["Departamento inexistente"]).unmatched)
      .toEqual(["Departamento inexistente"]);
  });

  it("calcula la extensión conjunta de una selección múltiple", () => {
    const selected = selectProgresarDepartmentFeatures(data.features, ["CAPITAL", "TAFI VIEJO"]);
    const selectedBounds = getBoundsForProgresarDepartments(selected.matched);
    const generalBounds = getBoundsForProgresarDepartments(data.features);
    expect(selected.matched).toHaveLength(2);
    expect(selectedBounds).not.toEqual(generalBounds);
    expect(selectedBounds?.north).toBeGreaterThan(selectedBounds?.south ?? 0);
  });
});
