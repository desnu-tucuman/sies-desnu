"use client";

import { useEffect, useMemo, useRef } from "react";
import L from "leaflet";
import { MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import MarkerClusterGroup from "react-leaflet-cluster";
import { TUCUMAN_CENTER } from "@/domain/geography";
import { getBoundsForGeographicResults, getMapViewportStrategy } from "@/domain/map-viewport";
import {
  formatProgresarNumber,
  progresarIndicatorLabel,
  type ProgresarIndicator,
  type ProgresarRecord,
  type ProgresarSchool,
} from "@/domain/progresar";

const MARKER_COLOR = "#087F8C";
const ZERO_COLOR = "#71838C";

function indicatorValue(school: ProgresarSchool, indicator: ProgresarIndicator): number {
  return school[indicator];
}

function markerSize(value: number, maximum: number): number {
  if (value <= 0 || maximum <= 0) return 18;
  return Math.round(18 + Math.sqrt(value / maximum) * 22);
}

function markerIcon(value: number, maximum: number): L.DivIcon {
  const size = markerSize(value, maximum);
  const color = value > 0 ? MARKER_COLOR : ZERO_COLOR;
  return L.divIcon({
    className: "progresarMapMarker",
    html: `<span style="width:${size}px;height:${size}px;background:${color}"></span>`,
    iconSize: [size, size], iconAnchor: [size / 2, size / 2], popupAnchor: [0, -(size / 2 + 4)],
  });
}

function clusterIcon(cluster: L.MarkerCluster): L.DivIcon {
  const count = cluster.getChildCount();
  const size = count < 10 ? 38 : count < 100 ? 44 : 50;
  return L.divIcon({
    className: "sies-map-cluster progresarMapCluster",
    html: `<div><span>${count}</span></div>`,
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

function FitResults({ schools }: { schools: ProgresarSchool[] }) {
  const map = useMap();
  useEffect(() => { fitSchools(map, schools, false); }, [map, schools]);
  return null;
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

export default function ProgresarMap({ schools, indicator }: { schools: ProgresarSchool[]; indicator: ProgresarIndicator }) {
  const mapRef = useRef<L.Map | null>(null);
  const maximum = Math.max(0, ...schools.map((school) => indicatorValue(school, indicator)));
  const positiveValues = schools.map((school) => indicatorValue(school, indicator)).filter((value) => value > 0).sort((a, b) => a - b);
  const middle = positiveValues.length ? positiveValues[Math.floor((positiveValues.length - 1) / 2)] : 0;
  const layerKey = useMemo(() => schools.map((school) => `${school.id}:${school.latitude}:${school.longitude}:${indicatorValue(school, indicator)}`).join("|"), [schools, indicator]);
  const label = progresarIndicatorLabel(indicator);
  return <div className="progresarMapShell">
    <MapContainer ref={mapRef} center={TUCUMAN_CENTER} zoom={8} className="institutionMap progresarMap" scrollWheelZoom>
      <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <FitResults schools={schools} />
      <MarkerClusterGroup key={layerKey} chunkedLoading maxClusterRadius={42} showCoverageOnHover={false} spiderfyOnMaxZoom zoomToBoundsOnClick iconCreateFunction={clusterIcon}>
        {schools.map((school) => <Marker key={school.id} position={[school.latitude, school.longitude]} icon={markerIcon(indicatorValue(school, indicator), maximum)} title={`${school.institution} · ${label}: ${formatProgresarNumber(indicatorValue(school, indicator))}`}>
          <Popup minWidth={280} maxWidth={720} autoPanPadding={[36, 36]}><SchoolPopup school={school} /></Popup>
        </Marker>)}
      </MarkerClusterGroup>
    </MapContainer>
    <button type="button" className="progresarFitButton" onClick={() => mapRef.current && fitSchools(mapRef.current, schools, true)}>Encuadrar resultados</button>
    <div className="progresarMapLegend" aria-label={`Escala de ${label}`}><strong>Tamaño · {label}</strong><span><i className="legendZero" />0</span>{middle > 0 ? <span><i style={{ width: markerSize(middle, maximum), height: markerSize(middle, maximum) }} />{formatProgresarNumber(middle)}</span> : null}{maximum > 0 ? <span><i style={{ width: markerSize(maximum, maximum), height: markerSize(maximum, maximum) }} />{formatProgresarNumber(maximum)}</span> : null}</div>
  </div>;
}
