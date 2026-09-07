import { describe, expect, it, vi } from "vitest";
import { PROGRESAR_HEADERS } from "../../domain/progresar";

vi.mock("server-only", () => ({}));
vi.mock("@/domain/progresar", async () => import("../../domain/progresar"));
vi.mock("@/server/sheets/sheets-client", () => ({ readSheetTable: vi.fn() }));

import { validateProgresarHeaderOrder } from "./progresar-repository";

describe("repositorio BECAS_PROGRESAR", () => {
  it("acepta exclusivamente el orden de columnas documentado", () => {
    const table = { sheet: "BECAS_PROGRESAR", headers: [...PROGRESAR_HEADERS], rows: [] };
    expect(validateProgresarHeaderOrder(table)).toBe(table);
    expect(() => validateProgresarHeaderOrder({ ...table, headers: [PROGRESAR_HEADERS[1], PROGRESAR_HEADERS[0], ...PROGRESAR_HEADERS.slice(2)] })).toThrow("no respeta el orden esperado");
  });
});
