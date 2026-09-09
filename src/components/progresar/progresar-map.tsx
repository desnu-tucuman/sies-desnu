"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import type { Feature, GeoJsonObject } from "geojson";
import { GeoJSON, MapContainer, Marker, Pane, Popup, TileLayer, useMap } from "react-leaflet";
import MarkerClusterGroup from "react-leaflet-cluster";
import { TUCUMAN_CENTER } from "@/domain/geography";
import { getBoundsForGeographicResults, getMapViewportStrategy } from "@/domain/map-viewport";
import { normalizeForMatch } from "@/domain/institutions";
import {
  compareProgresarDepartmentNames,
  getBoundsForProgresarDepartments,
  parseProgresarDepartmentGeoJson,
  progresarDepartmentSelectionKey,
  selectProgresarDepartmentFeatures,
  type ProgresarDepartmentCollection,
} from "@/domain/progresar-departments";
import {
  formatProgresarNumber,
  progresarIndicatorLabel,
  progresarSchoolStatusLabel,
  type ProgresarIndicator,
  type ProgresarRecord,
  type ProgresarSchool,
  type ProgresarSchoolStatus,
} from "@/domain/progresar";
import {
  mergeProgresarStatuses,
  progresarStatusBackground,
  progresarStatusClass,
} from "./progresar-map-appearance";

function indicatorValue(school: ProgresarSchool, indicator: ProgresarIndicator): number {
  return school[indicator];
}

function markerSize(value: number, maximum: number): number {
  if (value <= 0 || maximum <= 0) return 18;
  return Math.round(18 + Math.sqrt(value / maximum) * 22);
}

function markerIcon(school: ProgresarSchool, value: number, maximum: number): L.DivIcon {
  const size = markerSize(value, maximum);
  return L.divIcon({
    className: `progresarMapMarker ${progresarStatusClass(school.status)}`,
    html: `<span style="width:${size}px;height:${size}px;background:${progresarStatusBackground(school.status)}"></span>`,
    iconSize: [size, size], iconAnchor: [size / 2, size / 2], popupAnchor: [0, -(size / 2 + 4)],
  });
}

function clusterIcon(cluster: L.MarkerCluster): L.DivIcon {
  const count = cluster.getChildCount();
  const size = count < 10 ? 38 : count < 100 ? 44 : 50;
  const classes = cluster.getAllChildMarkers().map((marker) => marker.options.icon?.options.className ?? "");
  const statuses = classes.map((value): ProgresarSchoolStatus => {
    if (value.includes(progresarStatusClass("mixed"))) return "mixed";
    if (value.includes(progresarStatusClass("uncertified"))) return "uncertified";
    if (value.includes(progresarStatusClass("certified"))) return "certified";
    return "unknown";
  });
  const status = mergeProgresarStatuses(statuses);
  const label = progresarSchoolStatusLabel(status);
  return L.divIcon({
    className: `sies-map-cluster progresarMapCluster ${progresarStatusClass(status)}`,
    html: `<div aria-label="${count} establecimientos · ${label}"><span aria-hidden="true">${count}</span></div>`,
    iconSize: [size, size],
  });
}

function fitSchools(map: L.Map, schools: ProgresarSchool[], animate: boolean) {
  map.invalidateSize();
  const strategy = getMapViewportStrategy(schools.length, window.matchMedia("(max-width: 720px)").matches);
  if (strategy.kind === "empty") return map.setView(TUCUMAN_CENTER, strategy.zoom, { animate });
  if (strategy.kind === "single") return map.setView([schools[0].latitude, schools[0].longitude], strategy.zoom, { animate });
  const bounds = getBoundsForGeographicResults(schools);
  if (!bounds) return;
  map.fitBounds([[bounds.south, bounds.west], [bounds.north, bounds.east]], { padding: strategy.padding, maxZoom: strategy.maxZoom, animate });
  if (map.getZoom() < strategy.minZoom) map.setZoom(strategy.minZoom, { animate });
}

function fitDepartmentContext(
  map: L.Map,
  departments: ProgresarDepartmentCollection,
  selectedDepartments: string[],
  animate: boolean,
) {
  const selection = selectProgresarDepartmentFeatures(departments.features, selectedDepartments);
  const targetFeatures = selectedDepartments.length && selection.matched.length
    ? selection.matched
    : departments.features;
  const bounds = getBoundsForProgresarDepartments(targetFeatures);
  if (!bounds) return;
  map.invalidateSize();
  map.fitBounds([[bounds.south, bounds.west], [bounds.north, bounds.east]], {
    padding: window.matchMedia("(max-width: 720px)").matches ? [18, 18] : [30, 30],
    maxZoom: selectedDepartments.length === 1 ? 11 : 9,
    animate,
  });
}

function DepartmentViewport({
  departments,
  selectedDepartments,
}: {
  departments: ProgresarDepartmentCollection | null;
  selectedDepartments: string[];
}) {
  const map = useMap();
  const lastSelectionKey = useRef("");
  const selectionKey = progresarDepartmentSelectionKey(selectedDepartments);
  useEffect(() => {
    if (!departments || lastSelectionKey.current === selectionKey) return;
    lastSelectionKey.current = selectionKey;
    const frame = window.requestAnimationFrame(() => fitDepartmentContext(map, departments, selectedDepartments, false));
    return () => window.cancelAnimationFrame(frame);
  }, [departments, map, selectedDepartments, selectionKey]);
  return null;
}

function DepartmentLayer({
  departments,
  selectedDepartments,
}: {
  departments: ProgresarDepartmentCollection;
  selectedDepartments: string[];
}) {
  const selected = useMemo(
    () => new Set(selectedDepartments.map(normalizeForMatch)),
    [selectedDepartments],
  );
  const hasSelection = selected.size > 0;
  const selectionKey = progresarDepartmentSelectionKey(selectedDepartments);
  const style = (feature?: Feature): L.PathOptions => {
    const isSelected = selected.has(normalizeForMatch(feature?.properties?.nombre));
    return {
      color: isSelected ? "#0B4F8A" : "#4B5563",
      weight: isSelected ? 2.5 : 1.2,
      opacity: hasSelection ? (isSelected ? 0.95 : 0.35) : 0.72,
      fillColor: isSelected ? "#087F8C" : "#64748B",
      fillOpacity: hasSelection ? (isSelected ? 0.2 : 0.025) : 0.055,
      bubblingMouseEvents: true,
    };
  };
  const bindDepartmentName = (feature: Feature, layer: L.Layer) => {
    const name = String(feature.properties?.nombre ?? "Departamento");
    layer.bindTooltip(name, {
      sticky: true,
      direction: "center",
      opacity: 0.96,
      className: "progresarDepartmentTooltip",
    });
    const touchLabel = document.createElement("strong");
    touchLabel.textContent = name;
    layer.bindPopup(touchLabel, {
      autoPan: false,
      closeButton: false,
      className: "progresarDepartmentPopup",
    });
  };
  return <Pane name="progresar-departments" style={{ zIndex: 350 }}>
    <GeoJSON
      key={selectionKey}
      data={departments as unknown as GeoJsonObject}
      style={style}
      onEachFeature={bindDepartmentName}
    />
  </Pane>;
}

function useProgresarDepartments() {
  const [departments, setDepartments] = useState<ProgresarDepartmentCollection | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetch("/geo/departamentos-tucuman.geojson", { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json() as Promise<unknown>;
      })
      .then((value) => setDepartments(parseProgresarDepartmentGeoJson(value)))
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === "AbortError") return;
        console.error("[Becas Progresar] No se pudo cargar la capa departamental", {
          reason: reason instanceof Error ? reason.message : String(reason),
        });
        setError("No se pudieron cargar los límites departamentales.");
      });
    return () => controller.abort();
  }, []);
  return { departments, error };
}

function rawNumber(record: ProgresarRecord, field: "total" | "accepted" | "rejected" | "pending"): string {
  const value = record[field];
  return value === null ? (record[`${field}Raw`] || "Sin dato") : formatProgresarNumber(value);
}

function SchoolPopup({ school }: { school: ProgresarSchool }) {
  return <div className="progresarPopup">
    <h3>{school.institution || "Institución sin nombre"}</h3>
    <p><strong>CUE-anexo:</strong> {school.cueAnnex}</p>
    <p><strong>Departamento:</strong> {school.department || "Sin dato"}</p>
    <p><strong>Localidad:</strong> {school.locality || "Sin dato"}</p>
    <p className="progresarPopupStatus"><strong>Estado:</strong> <span className={progresarStatusClass(school.status)}><i aria-hidden="true" />{progresarSchoolStatusLabel(school.status)}</span></p>
    <div className="progresarPopupTotals">
      <span>Total<strong>{formatProgresarNumber(school.total)}</strong></span>
      <span>Aceptados<strong>{formatProgresarNumber(school.accepted)}</strong></span>
      <span>Rechazados<strong>{formatProgresarNumber(school.rejected)}</strong></span>
      <span>Pendientes<strong>{formatProgresarNumber(school.pending)}</strong></span>
    </div>
    <div className="progresarPopupTable"><table><thead><tr><th>Estado</th><th>Convocatoria</th><th>Certificación</th><th>Total</th><th>Acept.</th><th>Rech.</th><th>Pend.</th></tr></thead>
      <tbody>{school.records.map((record) => <tr key={record.id}><td>{record.status || "Sin dato"}</td><td>{record.call || "Sin dato"}</td><td>{record.certification || "Sin dato"}</td><td>{rawNumber(record, "total")}</td><td>{rawNumber(record, "accepted")}</td><td>{rawNumber(record, "rejected")}</td><td>{rawNumber(record, "pending")}</td></tr>)}</tbody>
    </table></div>
  </div>;
}

export default function ProgresarMap({
  schools,
  indicator,
  selectedDepartments,
  availableDepartments,
}: {
  schools: ProgresarSchool[];
  indicator: ProgresarIndicator;
  selectedDepartments: string[];
  availableDepartments: string[];
}) {
  const mapRef = useRef<L.Map | null>(null);
  const [showDepartments, setShowDepartments] = useState(true);
  const { departments, error: departmentError } = useProgresarDepartments();
  const maximum = Math.max(0, ...schools.map((school) => indicatorValue(school, indicator)));
  const positiveValues = schools.map((school) => indicatorValue(school, indicator)).filter((value) => value > 0).sort((a, b) => a - b);
  const middle = positiveValues.length ? positiveValues[Math.floor((positiveValues.length - 1) / 2)] : 0;
  const layerKey = useMemo(() => schools.map((school) => `${school.id}:${school.latitude}:${school.longitude}:${indicatorValue(school, indicator)}:${school.status}`).join("|"), [schools, indicator]);
  const label = progresarIndicatorLabel(indicator);
  useEffect(() => {
    if (!departments) return;
    const comparison = compareProgresarDepartmentNames(departments.features, availableDepartments);
    const selectedMatch = selectProgresarDepartmentFeatures(departments.features, selectedDepartments);
    if (comparison.unmatchedGeoJson.length || comparison.unmatchedRecords.length || selectedMatch.unmatched.length) {
      console.warn("[Becas Progresar] Nombres departamentales sin correspondencia exacta", {
        geoJson: comparison.unmatchedGeoJson,
        records: comparison.unmatchedRecords,
        selected: selectedMatch.unmatched,
      });
    }
  }, [availableDepartments, departments, selectedDepartments]);
  return <div className="progresarMapShell">
    <div className="progresarMapControls" aria-label="Controles del mapa">
      <button type="button" className="progresarFitButton" onClick={() => {
        if (!mapRef.current) return;
        if (departments) fitDepartmentContext(mapRef.current, departments, selectedDepartments, true);
        else fitSchools(mapRef.current, schools, true);
      }}>Encuadrar resultados</button>
      <button
        type="button"
        className="progresarBoundaryToggle"
        aria-pressed={showDepartments}
        disabled={!departments}
        onClick={() => setShowDepartments((visible) => !visible)}
      ><span aria-hidden="true" />Límites departamentales</button>
      {departmentError ? <p className="progresarBoundaryError" role="status">{departmentError}</p> : null}
    </div>
    <MapContainer ref={mapRef} center={TUCUMAN_CENTER} zoom={8} className="institutionMap progresarMap" scrollWheelZoom>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <DepartmentViewport departments={departments} selectedDepartments={selectedDepartments} />
      {departments && showDepartments ? <DepartmentLayer departments={departments} selectedDepartments={selectedDepartments} /> : null}
      <MarkerClusterGroup key={layerKey} chunkedLoading maxClusterRadius={42} showCoverageOnHover={false} spiderfyOnMaxZoom zoomToBoundsOnClick iconCreateFunction={clusterIcon}>
        {schools.map((school) => <Marker key={school.id} position={[school.latitude, school.longitude]} icon={markerIcon(school, indicatorValue(school, indicator), maximum)} title={`${school.institution} · ${progresarSchoolStatusLabel(school.status)} · ${label}: ${formatProgresarNumber(indicatorValue(school, indicator))}`}>
          <Popup minWidth={280} maxWidth={720} autoPanPadding={[36, 36]}><SchoolPopup school={school} /></Popup>
        </Marker>)}
      </MarkerClusterGroup>
    </MapContainer>
    <div className="progresarMapLegend" aria-label={`Estado y escala de ${label}`}>
      <div className="progresarStatusLegend"><strong>Estado</strong><span><i className={progresarStatusClass("uncertified")} />Sin certificación</span><span><i className={progresarStatusClass("certified")} />Certificados</span><span><i className={progresarStatusClass("mixed")} />Ambos estados</span></div>
      <div className="progresarSizeLegend"><strong>Tamaño · {label}</strong><span><i />0</span>{middle > 0 ? <span><i style={{ width: markerSize(middle, maximum), height: markerSize(middle, maximum) }} />{formatProgresarNumber(middle)}</span> : null}{maximum > 0 ? <span><i style={{ width: markerSize(maximum, maximum), height: markerSize(maximum, maximum) }} />{formatProgresarNumber(maximum)}</span> : null}</div>
    </div>
    <p className="progresarMapDataAttribution">Límites departamentales: Instituto Geográfico Nacional (IGN), Argentina.</p>
  </div>;
}
