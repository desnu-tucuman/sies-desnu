import { describe, expect, it } from "vitest";
import {
  mergeProgresarStatuses,
  PROGRESAR_STATUS_COLORS,
  progresarStatusBackground,
} from "./progresar-map-appearance";

describe("apariencia del mapa de Becas Progresar", () => {
  it("usa los colores solicitados para cada estado individual", () => {
    expect(progresarStatusBackground("uncertified")).toBe("#DC2626");
    expect(progresarStatusBackground("certified")).toBe("#2563EB");
    expect(progresarStatusBackground("unknown")).toBe(PROGRESAR_STATUS_COLORS.unknown);
  });

  it("representa ambos estados con un marcador bicolor", () => {
    const background = progresarStatusBackground("mixed");
    expect(background).toContain("#DC2626");
    expect(background).toContain("#2563EB");
  });

  it("mantiene visible la presencia de filas sin certificación en grupos mixtos", () => {
    expect(mergeProgresarStatuses(["certified", "uncertified"])).toBe("mixed");
    expect(mergeProgresarStatuses(["mixed", "certified"])).toBe("mixed");
    expect(mergeProgresarStatuses(["uncertified", "uncertified"])).toBe("uncertified");
  });
});
