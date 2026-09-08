import { normalizeForMatch, safeText } from "./institutions";

export type GeoJsonPosition = [number, number];

export interface ProgresarDepartmentFeature {
  type: "Feature";
  properties: {
    nombre: string;
    codigo: string;
  };
  geometry: {
    type: "MultiPolygon";
    coordinates: GeoJsonPosition[][][];
  };
}

export interface ProgresarDepartmentCollection {
  type: "FeatureCollection";
  name?: string;
  features: ProgresarDepartmentFeature[];
}

export interface ProgresarDepartmentBounds {
  south: number;
  west: number;
  north: number;
  east: number;
}

export interface ProgresarDepartmentNameComparison {
  unmatchedGeoJson: string[];
  unmatchedRecords: string[];
}

function isPosition(value: unknown): value is GeoJsonPosition {
  if (!Array.isArray(value) || value.length < 2) return false;
  const longitude = Number(value[0]);
  const latitude = Number(value[1]);
  return Number.isFinite(longitude) && Number.isFinite(latitude) &&
    longitude >= -180 && longitude <= 180 && latitude >= -90 && latitude <= 90;
}

function isMultiPolygonCoordinates(value: unknown): value is GeoJsonPosition[][][] {
  return Array.isArray(value) && value.length > 0 && value.every((polygon) =>
    Array.isArray(polygon) && polygon.length > 0 && polygon.every((ring) =>
      Array.isArray(ring) && ring.length >= 4 && ring.every(isPosition)));
}

export function parseProgresarDepartmentGeoJson(value: unknown): ProgresarDepartmentCollection {
  if (!value || typeof value !== "object") throw new Error("El archivo de departamentos no contiene un objeto GeoJSON.");
  const source = value as { type?: unknown; name?: unknown; features?: unknown };
  if (source.type !== "FeatureCollection" || !Array.isArray(source.features)) {
    throw new Error("El archivo de departamentos debe ser una colección GeoJSON.");
  }

  const seenNames = new Set<string>();
  const features = source.features.map((item, index): ProgresarDepartmentFeature => {
    if (!item || typeof item !== "object") throw new Error(`Departamento GeoJSON inválido en la posición ${index + 1}.`);
    const feature = item as { type?: unknown; properties?: unknown; geometry?: unknown };
    const properties = feature.properties as { nombre?: unknown; codigo?: unknown } | null;
    const geometry = feature.geometry as { type?: unknown; coordinates?: unknown } | null;
    const nombre = safeText(properties?.nombre);
    const codigo = safeText(properties?.codigo);
    const normalizedName = normalizeForMatch(nombre);

    if (feature.type !== "Feature" || !nombre || !codigo) {
      throw new Error(`El departamento GeoJSON ${index + 1} no tiene nombre y código válidos.`);
    }
    if (seenNames.has(normalizedName)) throw new Error(`Nombre departamental duplicado en GeoJSON: ${nombre}.`);
    if (geometry?.type !== "MultiPolygon" || !isMultiPolygonCoordinates(geometry.coordinates)) {
      throw new Error(`La geometría de ${nombre} no es un MultiPolygon válido.`);
    }
    seenNames.add(normalizedName);
    return {
      type: "Feature",
      properties: { nombre, codigo },
      geometry: { type: "MultiPolygon", coordinates: geometry.coordinates },
    };
  });

  return {
    type: "FeatureCollection",
    name: safeText(source.name) || undefined,
    features,
  };
}

export function compareProgresarDepartmentNames(
  features: ProgresarDepartmentFeature[],
  recordDepartmentNames: string[],
): ProgresarDepartmentNameComparison {
  const geoNames = new Map(features.map((feature) => [normalizeForMatch(feature.properties.nombre), feature.properties.nombre]));
  const recordNames = new Map(recordDepartmentNames.filter(Boolean).map((name) => [normalizeForMatch(name), name]));
  return {
    unmatchedGeoJson: [...geoNames].filter(([key]) => !recordNames.has(key)).map(([, name]) => name),
    unmatchedRecords: [...recordNames].filter(([key]) => !geoNames.has(key)).map(([, name]) => name),
  };
}

export function selectProgresarDepartmentFeatures(
  features: ProgresarDepartmentFeature[],
  selectedDepartmentNames: string[],
): { matched: ProgresarDepartmentFeature[]; unmatched: string[] } {
  if (!selectedDepartmentNames.length) return { matched: features, unmatched: [] };
  const byName = new Map(features.map((feature) => [normalizeForMatch(feature.properties.nombre), feature]));
  const matched: ProgresarDepartmentFeature[] = [];
  const unmatched: string[] = [];
  const seen = new Set<string>();
  for (const name of selectedDepartmentNames) {
    const key = normalizeForMatch(name);
    const feature = byName.get(key);
    if (!feature) unmatched.push(name);
    else if (!seen.has(key)) {
      seen.add(key);
      matched.push(feature);
    }
  }
  return { matched, unmatched };
}

export function getBoundsForProgresarDepartments(
  features: ProgresarDepartmentFeature[],
): ProgresarDepartmentBounds | null {
  if (!features.length) return null;
  let south = Number.POSITIVE_INFINITY;
  let west = Number.POSITIVE_INFINITY;
  let north = Number.NEGATIVE_INFINITY;
  let east = Number.NEGATIVE_INFINITY;
  for (const feature of features) {
    for (const polygon of feature.geometry.coordinates) {
      for (const ring of polygon) {
        for (const [longitude, latitude] of ring) {
          south = Math.min(south, latitude);
          west = Math.min(west, longitude);
          north = Math.max(north, latitude);
          east = Math.max(east, longitude);
        }
      }
    }
  }
  return Number.isFinite(south) && Number.isFinite(west) && Number.isFinite(north) && Number.isFinite(east)
    ? { south, west, north, east }
    : null;
}

export function progresarDepartmentSelectionKey(names: string[]): string {
  return names.map(normalizeForMatch).filter(Boolean).sort().join("|") || "__ALL_TUCUMAN__";
}
