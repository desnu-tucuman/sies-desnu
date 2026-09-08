import type { SheetRow } from "@/server/sheets/types";
import { compareText, normalizeForMatch, queryValues, safeText, type QueryParameterSource } from "./institutions";

export const PROGRESAR_HEADERS = [
  "Institución", "CUEANEXO", "Total", "Rechazados", "Aceptados", "Pendientes",
  "Estado", "Convocatoria", "Certificacion", "DEPARTAMENTO_NOMBRE", "LOCALIDAD_NOMBRE",
  "LONGITUD", "LATITUD",
] as const;

export type ProgresarIndicator = "pending" | "total" | "accepted" | "rejected";
export type ProgresarNumericField = "total" | "rejected" | "accepted" | "pending" | "longitude" | "latitude";
export type ProgresarSchoolStatus = "certified" | "uncertified" | "mixed" | "unknown";

export interface ProgresarRecord {
  id: string;
  rowNumber: number;
  institution: string;
  cueAnnex: string;
  total: number | null;
  totalRaw: string;
  rejected: number | null;
  rejectedRaw: string;
  accepted: number | null;
  acceptedRaw: string;
  pending: number | null;
  pendingRaw: string;
  status: string;
  call: string;
  certification: string;
  department: string;
  locality: string;
  longitude: number | null;
  longitudeRaw: string;
  latitude: number | null;
  latitudeRaw: string;
}

export interface ProgresarDataIssue {
  rowNumber: number;
  cueAnnex: string;
  field: string;
  value: string;
  reason: string;
}

export interface ProgresarQuery {
  institution?: string;
  cueAnnex?: string;
  departments: string[];
  localities: string[];
  statuses: string[];
  calls: string[];
  certifications: string[];
  totalMin?: number;
  totalMax?: number;
  rejectedMin?: number;
  rejectedMax?: number;
  acceptedMin?: number;
  acceptedMax?: number;
  pendingMin?: number;
  pendingMax?: number;
  longitudeMin?: number;
  longitudeMax?: number;
  latitudeMin?: number;
  latitudeMax?: number;
  indicator: ProgresarIndicator;
  validationErrors: string[];
}

export interface ProgresarIndicators {
  establishments: number;
  records: number;
  total: number;
  accepted: number;
  rejected: number;
  pending: number;
}

export interface ProgresarSchool {
  id: string;
  cueAnnex: string;
  institution: string;
  department: string;
  locality: string;
  latitude: number;
  longitude: number;
  total: number;
  accepted: number;
  rejected: number;
  pending: number;
  status: ProgresarSchoolStatus;
  records: ProgresarRecord[];
}

export interface ProgresarCoordinateConflict {
  cueAnnex: string;
  institution: string;
  coordinates: Array<{ latitude: number; longitude: number }>;
}

export interface ProgresarFilterOptions {
  departments: string[];
  localities: string[];
  statuses: string[];
  calls: string[];
  certifications: string[];
}

function parseNumber(value: unknown): number | null {
  const raw = safeText(value).replace(/\s/g, "");
  if (!raw) return null;
  let normalized = raw;
  if (raw.includes(",") && raw.includes(".")) {
    normalized = raw.lastIndexOf(",") > raw.lastIndexOf(".")
      ? raw.replace(/\./g, "").replace(",", ".")
      : raw.replace(/,/g, "");
  } else if (raw.includes(",")) {
    normalized = raw.replace(",", ".");
  }
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function numericIssue(raw: string, parsed: number | null): boolean {
  return Boolean(raw) && parsed === null;
}

export function createProgresarRecords(rows: SheetRow[]): { records: ProgresarRecord[]; issues: ProgresarDataIssue[] } {
  const issues: ProgresarDataIssue[] = [];
  const records = rows.map((row, index) => {
    const rowNumber = index + 2;
    const cueAnnex = safeText(row.CUEANEXO);
    const values = {
      total: parseNumber(row.Total), rejected: parseNumber(row.Rechazados),
      accepted: parseNumber(row.Aceptados), pending: parseNumber(row.Pendientes),
      longitude: parseNumber(row.LONGITUD), latitude: parseNumber(row.LATITUD),
    };
    const rawValues = {
      total: safeText(row.Total), rejected: safeText(row.Rechazados), accepted: safeText(row.Aceptados),
      pending: safeText(row.Pendientes), longitude: safeText(row.LONGITUD), latitude: safeText(row.LATITUD),
    };
    if (!/^\d{9}$/.test(cueAnnex)) issues.push({ rowNumber, cueAnnex, field: "CUEANEXO", value: cueAnnex, reason: "Debe contener exactamente nueve dígitos." });
    for (const field of ["total", "rejected", "accepted", "pending"] as const) {
      if (numericIssue(rawValues[field], values[field])) issues.push({ rowNumber, cueAnnex, field, value: rawValues[field], reason: "Valor numérico inválido." });
    }
    for (const field of ["longitude", "latitude"] as const) {
      const value = values[field];
      const outsideRange = value !== null && (field === "latitude" ? value < -90 || value > 90 : value < -180 || value > 180);
      if (!rawValues[field]) issues.push({ rowNumber, cueAnnex, field, value: "", reason: "Coordenada vacía." });
      else if (numericIssue(rawValues[field], value) || outsideRange) issues.push({ rowNumber, cueAnnex, field, value: rawValues[field], reason: "Coordenada inválida o fuera de rango." });
    }
    return {
      id: Buffer.from(JSON.stringify([rowNumber, ...PROGRESAR_HEADERS.map((header) => safeText(row[header]))]), "utf8").toString("base64url"),
      rowNumber,
      institution: safeText(row.Institución), cueAnnex,
      total: values.total, totalRaw: rawValues.total,
      rejected: values.rejected, rejectedRaw: rawValues.rejected,
      accepted: values.accepted, acceptedRaw: rawValues.accepted,
      pending: values.pending, pendingRaw: rawValues.pending,
      status: safeText(row.Estado), call: safeText(row.Convocatoria), certification: safeText(row.Certificacion),
      department: safeText(row.DEPARTAMENTO_NOMBRE), locality: safeText(row.LOCALIDAD_NOMBRE),
      longitude: values.longitude, longitudeRaw: rawValues.longitude,
      latitude: values.latitude, latitudeRaw: rawValues.latitude,
    };
  });
  return { records, issues };
}

function parseQueryNumber(params: QueryParameterSource, name: string, label: string, errors: string[]): number | undefined {
  const raw = safeText(params.get(name));
  if (!raw) return undefined;
  const parsed = parseNumber(raw);
  if (parsed === null) errors.push(`${label} debe ser un número válido.`);
  return parsed ?? undefined;
}

function validateRange(minimum: number | undefined, maximum: number | undefined, label: string, errors: string[]) {
  if (minimum !== undefined && maximum !== undefined && minimum > maximum) {
    errors.push(`El mínimo de ${label} no puede ser mayor que el máximo.`);
  }
}

export function progresarQueryFromParams(params: QueryParameterSource): ProgresarQuery {
  const validationErrors: string[] = [];
  const query: ProgresarQuery = {
    institution: safeText(params.get("institution")), cueAnnex: safeText(params.get("cueAnnex")),
    departments: queryValues(params, "department"), localities: queryValues(params, "locality"),
    statuses: queryValues(params, "status"), calls: queryValues(params, "call"),
    certifications: queryValues(params, "certification"),
    totalMin: parseQueryNumber(params, "totalMin", "Total mínimo", validationErrors),
    totalMax: parseQueryNumber(params, "totalMax", "Total máximo", validationErrors),
    rejectedMin: parseQueryNumber(params, "rejectedMin", "Rechazados mínimo", validationErrors),
    rejectedMax: parseQueryNumber(params, "rejectedMax", "Rechazados máximo", validationErrors),
    acceptedMin: parseQueryNumber(params, "acceptedMin", "Aceptados mínimo", validationErrors),
    acceptedMax: parseQueryNumber(params, "acceptedMax", "Aceptados máximo", validationErrors),
    pendingMin: parseQueryNumber(params, "pendingMin", "Pendientes mínimo", validationErrors),
    pendingMax: parseQueryNumber(params, "pendingMax", "Pendientes máximo", validationErrors),
    longitudeMin: parseQueryNumber(params, "longitudeMin", "Longitud mínima", validationErrors),
    longitudeMax: parseQueryNumber(params, "longitudeMax", "Longitud máxima", validationErrors),
    latitudeMin: parseQueryNumber(params, "latitudeMin", "Latitud mínima", validationErrors),
    latitudeMax: parseQueryNumber(params, "latitudeMax", "Latitud máxima", validationErrors),
    indicator: ["total", "accepted", "rejected"].includes(safeText(params.get("indicator")))
      ? safeText(params.get("indicator")) as ProgresarIndicator
      : "pending",
    validationErrors,
  };
  validateRange(query.totalMin, query.totalMax, "Total", validationErrors);
  validateRange(query.rejectedMin, query.rejectedMax, "Rechazados", validationErrors);
  validateRange(query.acceptedMin, query.acceptedMax, "Aceptados", validationErrors);
  validateRange(query.pendingMin, query.pendingMax, "Pendientes", validationErrors);
  validateRange(query.longitudeMin, query.longitudeMax, "Longitud", validationErrors);
  validateRange(query.latitudeMin, query.latitudeMax, "Latitud", validationErrors);
  return query;
}

function selected(value: string, options: string[]): boolean {
  if (!options.length) return true;
  const normalized = normalizeForMatch(value);
  return options.some((option) => normalizeForMatch(option) === normalized);
}

function within(value: number | null, minimum?: number, maximum?: number): boolean {
  if (minimum === undefined && maximum === undefined) return true;
  if (value === null) return false;
  return (minimum === undefined || value >= minimum) && (maximum === undefined || value <= maximum);
}

export function filterProgresarRecords(records: ProgresarRecord[], query: ProgresarQuery): ProgresarRecord[] {
  if (query.validationErrors.length) return [];
  const institution = normalizeForMatch(query.institution);
  const cue = safeText(query.cueAnnex);
  return records.filter((record) =>
    (!institution || normalizeForMatch(record.institution).includes(institution)) &&
    (!cue || record.cueAnnex.includes(cue)) &&
    selected(record.department, query.departments) && selected(record.locality, query.localities) &&
    selected(record.status, query.statuses) && selected(record.call, query.calls) &&
    selected(record.certification, query.certifications) &&
    within(record.total, query.totalMin, query.totalMax) &&
    within(record.rejected, query.rejectedMin, query.rejectedMax) &&
    within(record.accepted, query.acceptedMin, query.acceptedMax) &&
    within(record.pending, query.pendingMin, query.pendingMax) &&
    within(record.longitude, query.longitudeMin, query.longitudeMax) &&
    within(record.latitude, query.latitudeMin, query.latitudeMax));
}

function sum(records: ProgresarRecord[], field: "total" | "accepted" | "rejected" | "pending"): number {
  return records.reduce((result, record) => result + (record[field] ?? 0), 0);
}

export function summarizeProgresarRecords(records: ProgresarRecord[]): ProgresarIndicators {
  return {
    establishments: new Set(records.map((record) => /^\d{9}$/.test(record.cueAnnex) ? record.cueAnnex : "").filter(Boolean)).size,
    records: records.length,
    total: sum(records, "total"), accepted: sum(records, "accepted"),
    rejected: sum(records, "rejected"), pending: sum(records, "pending"),
  };
}

function originals(values: string[]): string[] {
  const distinct = new Map<string, string>();
  for (const value of values) {
    const original = safeText(value); const normalized = normalizeForMatch(original);
    if (original && !distinct.has(normalized)) distinct.set(normalized, original);
  }
  return [...distinct.values()].sort(compareText);
}

function progresarRecordStatus(value: string): Exclude<ProgresarSchoolStatus, "mixed"> {
  const normalized = normalizeForMatch(value);
  if (normalized.includes("SIN CERTIFIC")) return "uncertified";
  if (normalized.includes("CERTIFIC")) return "certified";
  return "unknown";
}

export function progresarSchoolStatus(records: ProgresarRecord[]): ProgresarSchoolStatus {
  const statuses = new Set(records.map((record) => progresarRecordStatus(record.status)));
  if (statuses.has("certified") && statuses.has("uncertified")) return "mixed";
  if (statuses.size === 1 && statuses.has("certified")) return "certified";
  if (statuses.size === 1 && statuses.has("uncertified")) return "uncertified";
  return "unknown";
}

export function progresarSchoolStatusLabel(status: ProgresarSchoolStatus): string {
  return {
    certified: "Certificados",
    uncertified: "Sin certificación",
    mixed: "Ambos estados",
    unknown: "Estado sin clasificar",
  }[status];
}

export function progresarFilterOptions(records: ProgresarRecord[], departments: string[] = []): ProgresarFilterOptions {
  const localityRows = departments.length ? records.filter((record) => selected(record.department, departments)) : records;
  return {
    departments: originals(records.map((record) => record.department)),
    localities: originals(localityRows.map((record) => record.locality)),
    statuses: originals(records.map((record) => record.status)),
    calls: originals(records.map((record) => record.call)),
    certifications: originals(records.map((record) => record.certification)),
  };
}

export function groupProgresarSchools(records: ProgresarRecord[]): {
  schools: ProgresarSchool[];
  conflicts: ProgresarCoordinateConflict[];
} {
  const byCue = new Map<string, ProgresarRecord[]>();
  for (const record of records) {
    if (!/^\d{9}$/.test(record.cueAnnex)) continue;
    const current = byCue.get(record.cueAnnex) ?? [];
    current.push(record); byCue.set(record.cueAnnex, current);
  }
  const schools: ProgresarSchool[] = [];
  const conflicts: ProgresarCoordinateConflict[] = [];
  for (const [cueAnnex, schoolRecords] of byCue) {
    const coordinates = new Map<string, { latitude: number; longitude: number }>();
    for (const record of schoolRecords) {
      if (record.latitude === null || record.longitude === null || record.latitude < -90 || record.latitude > 90 || record.longitude < -180 || record.longitude > 180) continue;
      const coordinate = { latitude: record.latitude, longitude: record.longitude };
      coordinates.set(`${record.latitude.toFixed(6)}:${record.longitude.toFixed(6)}`, coordinate);
    }
    const institution = originals(schoolRecords.map((record) => record.institution)).join(" / ");
    if (coordinates.size > 1) {
      conflicts.push({ cueAnnex, institution, coordinates: [...coordinates.values()] });
      continue;
    }
    const coordinate = [...coordinates.values()][0];
    if (!coordinate) continue;
    schools.push({
      id: cueAnnex, cueAnnex, institution,
      department: originals(schoolRecords.map((record) => record.department)).join(" / "),
      locality: originals(schoolRecords.map((record) => record.locality)).join(" / "),
      ...coordinate,
      total: sum(schoolRecords, "total"), accepted: sum(schoolRecords, "accepted"),
      rejected: sum(schoolRecords, "rejected"), pending: sum(schoolRecords, "pending"),
      status: progresarSchoolStatus(schoolRecords),
      records: schoolRecords,
    });
  }
  schools.sort((a, b) => compareText(a.institution, b.institution) || compareText(a.cueAnnex, b.cueAnnex));
  return { schools, conflicts };
}

export function progresarIndicatorLabel(indicator: ProgresarIndicator): string {
  return { pending: "Pendientes", total: "Total", accepted: "Aceptados", rejected: "Rechazados" }[indicator];
}

export function formatProgresarNumber(value: number): string {
  return new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 }).format(value);
}
