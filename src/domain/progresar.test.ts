import { describe, expect, it } from "vitest";
import {
  createProgresarRecords,
  filterProgresarRecords,
  groupProgresarSchools,
  progresarFilterOptions,
  progresarQueryFromParams,
  progresarSchoolStatusLabel,
  summarizeProgresarRecords,
} from "./progresar";

function source(overrides: Record<string, string> = {}) {
  return {
    Institución: "Escuela Capital", CUEANEXO: "900000001", Total: "10", Rechazados: "2", Aceptados: "5", Pendientes: "3",
    Estado: "Abierta", Convocatoria: "Primera", Certificacion: "Pendiente", DEPARTAMENTO_NOMBRE: "CAPITAL",
    LOCALIDAD_NOMBRE: "SAN MIGUEL DE TUCUMÁN", LONGITUD: "-65,21", LATITUD: "-26,82", ...overrides,
  };
}

describe("Becas Progresar", () => {
  it("conserva cada fila aunque sea idéntica y mantiene CUE-anexo de nueve dígitos", () => {
    const { records, issues } = createProgresarRecords([source(), source()]);
    expect(records).toHaveLength(2);
    expect(new Set(records.map((record) => record.id)).size).toBe(2);
    expect(records[0].cueAnnex).toBe("900000001");
    expect(issues).toEqual([]);
  });

  it("filtra filas antes de sumar y agrupar, con OR interno y AND entre campos", () => {
    const { records } = createProgresarRecords([
      source(),
      source({ Estado: "Cerrada", Convocatoria: "Segunda", Pendientes: "0" }),
      source({ Institución: "Escuela Sur", CUEANEXO: "900000002", DEPARTAMENTO_NOMBRE: "CHICLIGASTA", LOCALIDAD_NOMBRE: "CONCEPCIÓN", Total: "20", Aceptados: "12", Rechazados: "3", Pendientes: "5", LATITUD: "-27.34", LONGITUD: "-65.59" }),
    ]);
    const query = progresarQueryFromParams(new URLSearchParams("department=CAPITAL&department=CHICLIGASTA&status=Abierta&pendingMin=3"));
    const filtered = filterProgresarRecords(records, query);
    expect(filtered).toHaveLength(2);
    expect(summarizeProgresarRecords(filtered)).toEqual({ establishments: 2, records: 2, total: 30, accepted: 17, rejected: 5, pending: 8 });
    expect(groupProgresarSchools(filtered).schools).toHaveLength(2);
  });

  it("aplica estado y rangos por fila antes de reagrupar un mismo CUE", () => {
    const { records } = createProgresarRecords([
      source({ Estado: "Certificados", Pendientes: "4" }),
      source({ Estado: "Sin certificación", Pendientes: "0", Total: "7", Aceptados: "0", Rechazados: "0" }),
    ]);

    const unfiltered = filterProgresarRecords(records, progresarQueryFromParams(new URLSearchParams()));
    expect(unfiltered).toHaveLength(2);
    expect(summarizeProgresarRecords(unfiltered).pending).toBe(4);
    expect(groupProgresarSchools(unfiltered).schools).toEqual([
      expect.objectContaining({ cueAnnex: "900000001", pending: 4, status: "mixed", records: expect.arrayContaining(unfiltered) }),
    ]);
    expect(progresarSchoolStatusLabel(groupProgresarSchools(unfiltered).schools[0].status)).toBe("Ambos estados");

    const byStatus = filterProgresarRecords(records, progresarQueryFromParams(new URLSearchParams("status=Sin+certificaci%C3%B3n")));
    expect(byStatus).toHaveLength(1);
    expect(byStatus[0]).toEqual(expect.objectContaining({ status: "Sin certificación", pending: 0 }));
    expect(summarizeProgresarRecords(byStatus).pending).toBe(0);
    expect(groupProgresarSchools(byStatus).schools).toEqual([
      expect.objectContaining({ cueAnnex: "900000001", pending: 0, status: "uncertified", records: byStatus }),
    ]);

    const byRowRange = filterProgresarRecords(records, progresarQueryFromParams(new URLSearchParams("pendingMax=0")));
    expect(byRowRange).toEqual(byStatus);
    expect(groupProgresarSchools(byRowRange).schools).toHaveLength(1);

    const cleared = filterProgresarRecords(records, progresarQueryFromParams(new URLSearchParams()));
    expect(cleared).toEqual(unfiltered);
    expect(groupProgresarSchools(cleared).schools).toHaveLength(1);
  });

  it("asigna el color lógico después del filtro de estado", () => {
    const { records } = createProgresarRecords([
      source({ Estado: "Certificados" }),
      source({ Estado: "Sin certificación", Pendientes: "1" }),
    ]);
    expect(groupProgresarSchools(records).schools[0].status).toBe("mixed");
    const certified = filterProgresarRecords(records, progresarQueryFromParams(new URLSearchParams("status=Certificados")));
    const uncertified = filterProgresarRecords(records, progresarQueryFromParams(new URLSearchParams("status=Sin+certificaci%C3%B3n")));
    expect(groupProgresarSchools(certified).schools[0].status).toBe("certified");
    expect(groupProgresarSchools(uncertified).schools[0].status).toBe("uncertified");
  });

  it("no confunde cero con vacío en los rangos", () => {
    const { records } = createProgresarRecords([source({ Pendientes: "0" }), source({ CUEANEXO: "900000002", Pendientes: "" })]);
    const query = progresarQueryFromParams(new URLSearchParams("pendingMin=0&pendingMax=0"));
    expect(filterProgresarRecords(records, query).map((record) => record.pending)).toEqual([0]);
  });

  it("mantiene latitud y longitud en su campo y conserva los decimales", () => {
    const { records } = createProgresarRecords([source({ LONGITUD: "-65,21075", LATITUD: "-26.82125" })]);
    expect(records[0].longitude).toBe(-65.21075);
    expect(records[0].latitude).toBe(-26.82125);
  });

  it("mantiene accesibles filas repetidas y CUE distintos en una coordenada compartida", () => {
    const { records } = createProgresarRecords([
      source(),
      source(),
      source({ Institución: "Escuela vecina", CUEANEXO: "900000002" }),
    ]);
    const { schools, conflicts } = groupProgresarSchools(records);
    expect(conflicts).toEqual([]);
    expect(schools).toHaveLength(2);
    expect(schools.find((school) => school.cueAnnex === "900000001")?.records).toHaveLength(2);
    expect(new Set(schools.map((school) => `${school.latitude}:${school.longitude}`))).toHaveLength(1);
  });

  it("conserva filtros múltiples desde la URL y una URL limpia restablece la consulta", () => {
    const query = progresarQueryFromParams(new URLSearchParams(
      "department=CAPITAL&department=CHICLIGASTA&locality=CONCEPCI%C3%93N&status=Abierta&call=Primera&certification=Pendiente&pendingMin=1",
    ));
    expect(query).toEqual(expect.objectContaining({
      departments: ["CAPITAL", "CHICLIGASTA"],
      localities: ["CONCEPCIÓN"],
      statuses: ["Abierta"],
      calls: ["Primera"],
      certifications: ["Pendiente"],
      pendingMin: 1,
    }));
    expect(progresarQueryFromParams(new URLSearchParams())).toEqual(expect.objectContaining({
      departments: [], localities: [], statuses: [], calls: [], certifications: [], indicator: "pending",
    }));
  });

  it("limita localidades a los departamentos seleccionados", () => {
    const { records } = createProgresarRecords([
      source(), source({ CUEANEXO: "900000002", DEPARTAMENTO_NOMBRE: "CHICLIGASTA", LOCALIDAD_NOMBRE: "CONCEPCIÓN" }),
    ]);
    expect(progresarFilterOptions(records, ["capital"]).localities).toEqual(["SAN MIGUEL DE TUCUMÁN"]);
  });

  it("informa rangos invertidos y valores no numéricos", () => {
    const query = progresarQueryFromParams(new URLSearchParams("totalMin=20&totalMax=10&acceptedMin=abc"));
    expect(query.validationErrors).toContain("El mínimo de Total no puede ser mayor que el máximo.");
    expect(query.validationErrors).toContain("Aceptados mínimo debe ser un número válido.");
  });

  it("informa coordenadas contradictorias sin elegir una ubicación", () => {
    const { records } = createProgresarRecords([source(), source({ LATITUD: "-27", LONGITUD: "-66" })]);
    const grouped = groupProgresarSchools(records);
    expect(grouped.schools).toHaveLength(0);
    expect(grouped.conflicts).toEqual([expect.objectContaining({ cueAnnex: "900000001", coordinates: expect.any(Array) })]);
  });

  it("mantiene el estado original y reporta números o coordenadas inválidos", () => {
    const { records, issues } = createProgresarRecords([source({ Estado: "Texto original", Total: "inválido", LATITUD: "200" })]);
    expect(records[0].status).toBe("Texto original");
    expect(records[0].total).toBeNull();
    expect(issues.map((issue) => issue.field)).toEqual(expect.arrayContaining(["total", "latitude"]));
  });
});
