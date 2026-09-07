import { beforeEach, describe, expect, it, vi } from "vitest";
import { progresarQueryFromParams, type ProgresarIndicators } from "../../domain/progresar";

const { mockedTable } = vi.hoisted(() => ({ mockedTable: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/domain/progresar", async () => import("../../domain/progresar"));
vi.mock("@/server/repositories/progresar-repository", () => ({ getProgresarTable: mockedTable }));

import { getProgresarDataset } from "./progresar-service";

function row(overrides: Record<string, string> = {}) {
  return {
    Institución: "Escuela Capital", CUEANEXO: "900000001", Total: "10", Rechazados: "2", Aceptados: "5", Pendientes: "3",
    Estado: "Certificados", Convocatoria: "Primera", Certificacion: "Segunda", DEPARTAMENTO_NOMBRE: "CAPITAL",
    LOCALIDAD_NOMBRE: "SAN MIGUEL DE TUCUMÁN", LONGITUD: "-65.21", LATITUD: "-26.82", ...overrides,
  };
}

const rows = [
  row(),
  row({ Estado: "Sin certificación", Convocatoria: "Segunda", Certificacion: "Primera", Pendientes: "0", Total: "4", Rechazados: "0", Aceptados: "4" }),
  row({ Institución: "Escuela Concepción", CUEANEXO: "900000002", DEPARTAMENTO_NOMBRE: "CHICLIGASTA", LOCALIDAD_NOMBRE: "CONCEPCIÓN", Estado: "Certificados", Pendientes: "2", LONGITUD: "-65.59", LATITUD: "-27.34" }),
];

function expectConsistentDataset(dataset: Awaited<ReturnType<typeof getProgresarDataset>>, indicators: ProgresarIndicators) {
  expect(dataset.indicators).toEqual(indicators);
  expect(dataset.filteredRecords).toHaveLength(indicators.records);
  expect(dataset.schools).toHaveLength(indicators.establishments);
  expect(dataset.schools.flatMap((school) => school.records)).toHaveLength(indicators.records);
}

describe("servicio de Becas Progresar", () => {
  beforeEach(() => {
    mockedTable.mockResolvedValue({ sheet: "BECAS_PROGRESAR", headers: [], rows });
  });

  it.each([
    ["departamento", "department=CAPITAL", { establishments: 1, records: 2, total: 14, accepted: 9, rejected: 2, pending: 3 }],
    ["localidad", "locality=CONCEPCION", { establishments: 1, records: 1, total: 10, accepted: 5, rejected: 2, pending: 2 }],
    ["estado", "status=Certificados", { establishments: 2, records: 2, total: 20, accepted: 10, rejected: 4, pending: 5 }],
    ["convocatoria y certificación", "call=Primera&certification=Segunda", { establishments: 2, records: 2, total: 20, accepted: 10, rejected: 4, pending: 5 }],
    ["pendientes mínimo", "pendingMin=1", { establishments: 2, records: 2, total: 20, accepted: 10, rejected: 4, pending: 5 }],
    ["pendientes máximo cero", "pendingMax=0", { establishments: 1, records: 1, total: 4, accepted: 4, rejected: 0, pending: 0 }],
    ["sin resultados", "department=CAPITAL&locality=CONCEPCION", { establishments: 0, records: 0, total: 0, accepted: 0, rejected: 0, pending: 0 }],
  ])("mantiene un único universo filtrado para %s", async (_name, params, expected) => {
    const dataset = await getProgresarDataset(progresarQueryFromParams(new URLSearchParams(params)));
    expectConsistentDataset(dataset, expected as ProgresarIndicators);
  });
});
