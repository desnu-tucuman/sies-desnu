import "server-only";

import {
  createProgresarRecords,
  filterProgresarRecords,
  groupProgresarSchools,
  progresarFilterOptions,
  summarizeProgresarRecords,
  type ProgresarQuery,
} from "@/domain/progresar";
import { getProgresarTable } from "@/server/repositories/progresar-repository";

export async function getProgresarDataset(query: ProgresarQuery) {
  const table = await getProgresarTable();
  const parsed = createProgresarRecords(table.rows);
  const filteredRecords = filterProgresarRecords(parsed.records, query);
  const grouped = groupProgresarSchools(filteredRecords);
  const filteredRows = new Set(filteredRecords.map((record) => record.rowNumber));
  const issues = parsed.issues.filter((issue) => filteredRows.has(issue.rowNumber));
  if (issues.length || grouped.conflicts.length) {
    console.warn("[Becas Progresar] Registros con observaciones", {
      records: filteredRecords.length,
      dataIssues: issues.length,
      coordinateConflicts: grouped.conflicts.length,
    });
  }
  return {
    sheet: table.sheet,
    sourceRows: parsed.records.length,
    filteredRecords,
    indicators: summarizeProgresarRecords(filteredRecords),
    schools: grouped.schools,
    conflicts: grouped.conflicts,
    issues,
    filters: progresarFilterOptions(parsed.records, query.departments),
  };
}
