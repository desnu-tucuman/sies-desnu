import type { Metadata } from "next";
import Link from "next/link";
import { ProgresarMapLoader } from "@/components/progresar/progresar-map-loader";
import { ProgresarMultiSelectFilter } from "@/components/progresar/progresar-multi-select-filter";
import { EmptyState } from "@/components/ui";
import {
  formatProgresarNumber,
  progresarIndicatorLabel,
  progresarQueryFromParams,
  type ProgresarNumericField,
  type ProgresarRecord,
} from "@/domain/progresar";
import { toUrlSearchParams, type SearchParamsRecord } from "@/domain/url-params";
import { getProgresarDataset } from "@/server/services/progresar-service";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Becas Progresar · Tucumán | SIES",
  robots: {
    index: false,
    follow: false,
  },
};

function queryNumber(value?: number): string { return value === undefined ? "" : String(value); }

function RangeFilter({ field, label, minimum, maximum }: { field: ProgresarNumericField; label: string; minimum?: number; maximum?: number }) {
  return <fieldset className="progresarRange"><legend>{label}</legend>
    <label><span>Mínimo</span><input type="number" step="any" name={`${field}Min`} defaultValue={queryNumber(minimum)} /></label>
    <label><span>Máximo</span><input type="number" step="any" name={`${field}Max`} defaultValue={queryNumber(maximum)} /></label>
  </fieldset>;
}

function displayNumber(value: number | null, raw: string): string {
  if (value !== null) return formatProgresarNumber(value);
  return raw || "Sin dato";
}

function RecordRows({ records }: { records: ProgresarRecord[] }) {
  return <>{records.map((record) => <tr key={record.id}>
    <td>{record.institution || "Sin dato"}</td><td>{record.cueAnnex || "Sin dato"}</td>
    <td className="number">{displayNumber(record.total, record.totalRaw)}</td><td className="number">{displayNumber(record.rejected, record.rejectedRaw)}</td>
    <td className="number">{displayNumber(record.accepted, record.acceptedRaw)}</td><td className="number">{displayNumber(record.pending, record.pendingRaw)}</td>
    <td>{record.status || "Sin dato"}</td><td>{record.call || "Sin dato"}</td><td>{record.certification || "Sin dato"}</td>
    <td>{record.department || "Sin dato"}</td><td>{record.locality || "Sin dato"}</td>
    <td className="number">{displayNumber(record.longitude, record.longitudeRaw)}</td><td className="number">{displayNumber(record.latitude, record.latitudeRaw)}</td>
  </tr>)}</>;
}

export default async function ProgresarPage({ searchParams }: { searchParams: Promise<SearchParamsRecord> }) {
  const params = await searchParams;
  const urlParams = toUrlSearchParams(params);
  const query = progresarQueryFromParams(urlParams);
  try {
    const dataset = await getProgresarDataset(query);
    const metricItems = [
      ["Establecimientos", dataset.indicators.establishments], ["Registros", dataset.indicators.records],
      ["Total informado", dataset.indicators.total], ["Aceptados", dataset.indicators.accepted],
      ["Rechazados", dataset.indicators.rejected], ["Pendientes", dataset.indicators.pending],
    ] as const;
    return <main className="contentWidth pageTop progresarPage">
      <header className="progresarHeading"><div><p className="eyebrow">Visualización alojada en SIES</p><h1>Becas Progresar · Tucumán</h1></div><p>Convocatorias y certificación en establecimientos de nivel secundario y de jóvenes y adultos.</p></header>

      <form key={urlParams.toString()} className="filters progresarFilters" method="get" action="/becas-progresar">
        <label><span>Institución</span><input type="search" name="institution" defaultValue={query.institution} placeholder="Buscar por nombre" /></label>
        <label><span>CUE-anexo</span><input type="search" inputMode="numeric" name="cueAnnex" defaultValue={query.cueAnnex} placeholder="9 dígitos" /></label>
        <ProgresarMultiSelectFilter name="department" label="Departamento" value={query.departments} options={dataset.filters.departments} />
        <ProgresarMultiSelectFilter name="locality" label="Localidad" value={query.localities} options={dataset.filters.localities} />
        <ProgresarMultiSelectFilter name="status" label="Estado" value={query.statuses} options={dataset.filters.statuses} />
        <ProgresarMultiSelectFilter name="call" label="Convocatoria" value={query.calls} options={dataset.filters.calls} />
        <ProgresarMultiSelectFilter name="certification" label="Certificación" value={query.certifications} options={dataset.filters.certifications} />
        <label><span>Indicador del mapa</span><select name="indicator" defaultValue={query.indicator}><option value="pending">Pendientes</option><option value="total">Total</option><option value="accepted">Aceptados</option><option value="rejected">Rechazados</option></select></label>
        <details className="progresarAdvanced"><summary>Filtros avanzados</summary><div className="progresarRangeGrid">
          <RangeFilter field="total" label="Total" minimum={query.totalMin} maximum={query.totalMax} />
          <RangeFilter field="rejected" label="Rechazados" minimum={query.rejectedMin} maximum={query.rejectedMax} />
          <RangeFilter field="accepted" label="Aceptados" minimum={query.acceptedMin} maximum={query.acceptedMax} />
          <RangeFilter field="pending" label="Pendientes" minimum={query.pendingMin} maximum={query.pendingMax} />
          <RangeFilter field="longitude" label="Longitud" minimum={query.longitudeMin} maximum={query.longitudeMax} />
          <RangeFilter field="latitude" label="Latitud" minimum={query.latitudeMin} maximum={query.latitudeMax} />
        </div></details>
        <div className="filterActions progresarFilterActions"><button type="submit">Aplicar filtros</button><Link href="/becas-progresar">Limpiar filtros</Link></div>
      </form>

      {query.validationErrors.length ? <section className="progresarValidation" role="alert"><strong>Revise los rangos ingresados:</strong><ul>{query.validationErrors.map((error) => <li key={error}>{error}</li>)}</ul></section> : null}

      <section className="progresarMetrics" aria-label="Resumen de Becas Progresar">{metricItems.map(([label, value]) => <article key={label}><span>{label}</span><strong>{formatProgresarNumber(value)}</strong></article>)}</section>
      <p className="progresarClarification">Los totales suman los registros seleccionados y pueden incluir diferentes convocatorias y certificaciones; no representan necesariamente personas únicas.</p>

      {dataset.filteredRecords.length && dataset.schools.length ? <section className="mapFrame progresarMapFrame" aria-label={`Mapa de Becas Progresar por ${progresarIndicatorLabel(query.indicator)}`}><ProgresarMapLoader schools={dataset.schools} indicator={query.indicator} selectedDepartments={query.departments} availableDepartments={dataset.filters.departments} /></section> : <EmptyState>{query.validationErrors.length ? "Corrija los filtros para visualizar resultados." : "No hay establecimientos con coordenadas válidas para los filtros seleccionados."}</EmptyState>}

      {dataset.issues.length || dataset.conflicts.length ? <details className="progresarIssues"><summary>Observaciones de calidad de datos <span>{dataset.issues.length + dataset.conflicts.length}</span></summary>
        {dataset.conflicts.length ? <div><h2>Ubicaciones contradictorias</h2><ul>{dataset.conflicts.map((conflict) => <li key={conflict.cueAnnex}><strong>{conflict.cueAnnex}</strong> · {conflict.institution || "Institución sin nombre"}: {conflict.coordinates.map((coordinate) => `[${coordinate.latitude}, ${coordinate.longitude}]`).join(" / ")}</li>)}</ul></div> : null}
        {dataset.issues.length ? <div><h2>Registros con problemas</h2><div className="tableScroll"><table><thead><tr><th>Fila</th><th>CUE-anexo</th><th>Campo</th><th>Valor</th><th>Observación</th></tr></thead><tbody>{dataset.issues.map((issue, index) => <tr key={`${issue.rowNumber}-${issue.field}-${index}`}><td>{issue.rowNumber}</td><td>{issue.cueAnnex || "Sin dato"}</td><td>{issue.field}</td><td>{issue.value || "Vacío"}</td><td>{issue.reason}</td></tr>)}</tbody></table></div></div> : null}
      </details> : null}

      <details className="progresarRecords"><summary>Ver registros filtrados <span>{dataset.filteredRecords.length}</span></summary>
        <div className="tableScroll"><table className="progresarRecordsTable"><thead><tr><th>Institución</th><th>CUE-anexo</th><th>Total</th><th>Rechazados</th><th>Aceptados</th><th>Pendientes</th><th>Estado</th><th>Convocatoria</th><th>Certificación</th><th>Departamento</th><th>Localidad</th><th>Longitud</th><th>Latitud</th></tr></thead><tbody><RecordRows records={dataset.filteredRecords} /></tbody></table></div>
      </details>
      <p className="progresarSource">Fuente: hoja BECAS_PROGRESAR del archivo de datos del SIES · {dataset.sourceRows} registros leídos.</p>
    </main>;
  } catch (error) {
    const message = error instanceof Error ? error.message : "No fue posible consultar la fuente de datos.";
    return <main className="contentWidth pageTop"><section className="stateCard errorPanel" role="alert"><p className="eyebrow">Fuente no disponible</p><h1>No pudimos cargar Becas Progresar</h1><p className="errorMessage">{message}</p><Link className="button" href={`/becas-progresar${urlParams.size ? `?${urlParams}` : ""}`}>Reintentar</Link></section></main>;
  }
}
