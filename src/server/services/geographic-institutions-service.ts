import "server-only";

import { mapTerritoryFilter, type MapQuery } from "@/domain/geographic-offers";
import { validateInstitutionCoordinates, type LocatedInstitution, type UnlocatedInstitution } from "@/domain/geography";
import { createInstitutionDirectoryRows, filterAndSortInstitutions, queryInstitutions } from "@/domain/institutions";
import { getInstitutions } from "@/server/repositories/institutions-repository";

export async function getGeographicInstitutions(query: MapQuery) {
  const master = await getInstitutions();
  const directory = createInstitutionDirectoryRows(master.rows);
  const { department, locality, siteType, ...otherFilters } = query;
  const matchesTerritory = mapTerritoryFilter({ department, locality, siteType });
  const filteredDirectory = filterAndSortInstitutions(directory.filter(matchesTerritory), otherFilters);
  const selected = new Set(filteredDirectory);
  const located: LocatedInstitution[] = [];
  const unlocated: UnlocatedInstitution[] = [];

  master.rows.forEach((row, index) => {
    const institution = directory[index];
    if (!selected.has(institution)) return;
    const validation = validateInstitutionCoordinates(row.latitud_sede, row.longitud_sede);
    if (validation.valid) {
      located.push({ ...institution, latitude: validation.latitude, longitude: validation.longitude });
      return;
    }

    const record = {
      ...institution,
      coordinateIssue: validation.issue,
      rawLatitude: validation.rawLatitude,
      rawLongitude: validation.rawLongitude,
    } satisfies UnlocatedInstitution;
    unlocated.push(record);

    if (validation.issue !== "missing") {
      console.warn("[SIES] Coordenadas institucionales no utilizables", {
        sheet: "MAESTRA_INSTITUCIONES",
        rowIdentifier: row.cue_anexo || `fila-${index + 2}`,
        rowNumber: index + 2,
        institution: row.nombre_establecimiento,
        latitude: validation.rawLatitude,
        longitude: validation.rawLongitude,
        reason: validation.issue,
      });
    }
  });

  return {
    total: filteredDirectory.length,
    located,
    unlocated,
    anomalies: unlocated.filter((institution) => institution.coordinateIssue === "outside_tucuman_range"),
    invalidCoordinates: unlocated.filter((institution) => institution.coordinateIssue === "invalid"),
    filters: queryInstitutions(directory, { pageSize: 5 }).filters,
  };
}
