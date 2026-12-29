import "server-only";

import fs from "node:fs";
import path from "node:path";
import PDFDocument from "pdfkit";
import type { AcademicOfferItem, AcademicOfferSummary } from "@/domain/academic-offer";
import type { AuthorityDirectoryItem } from "@/domain/authorities-directory";
import type { HierarchicalOfferBlock } from "@/server/services/list-reports-service";
import type { StaticInstitutionMap } from "@/server/services/static-map-service";
import { NO_DATA, summarizeInstitutions, type InstitutionDirectoryItem, type InstitutionView } from "@/domain/institutions";
import { MANAGEMENT_MARKER_COLORS, clusterMarkerColor, managementMarkerKind } from "@/domain/map-marker-style";
import { reportDate } from "./report-utils";

const BLUE = "#155FA4";
const DARK_BLUE = "#123E68";
const TURQUOISE = "#087F8C";
const LIGHT = "#F3F7F8";
const LINE = "#D5E1E5";
const MUTED = "#5C6F79";
const ORANGE = "#DC6B22";
const SOURCE = "Fuente: Sistema de Información de Educación Superior No Universitaria. Dirección de Educación Superior No Universitaria. Ministerio de Educación de Tucumán.";

function assetPath(...segments: string[]): string {
  return path.join(process.cwd(), ...segments);
}

const PDF_FONT_REGULAR = "Helvetica";
const PDF_FONT_BOLD = "Helvetica-Bold";

type PdfStage = "inicio" | "carga de datos" | "selección de fuente" | "creación del documento" | "generación del buffer" | "respuesta";

export function logPdfStage(report: string, stage: PdfStage, details: Record<string, string | number> = {}): void {
  console.info("[SIES PDF]", { report, stage, ...details });
}

function collectPdf(report: string, render: (doc: PDFKit.PDFDocument) => void, options: PDFKit.PDFDocumentOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    logPdfStage(report, "selección de fuente", { font: PDF_FONT_REGULAR });
    const doc = new PDFDocument({ ...options, font: PDF_FONT_REGULAR, bufferPages: true, info: { Title: "SIES", Author: "Dirección de Educación Superior No Universitaria" } });
    logPdfStage(report, "creación del documento");
    const chunks: Buffer[] = [];
    doc.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    doc.on("error", reject);
    doc.on("end", () => {
      const body = Buffer.concat(chunks);
      logPdfStage(report, "generación del buffer", { bytes: body.length });
      resolve(body);
    });
    doc.font(PDF_FONT_REGULAR);
    render(doc);
    addPageFooters(doc);
    doc.end();
  });
}

function brandHeader(doc: PDFKit.PDFDocument, compact = false): number {
  const margin = doc.page.margins.left;
  const logo = assetPath("public", "brand", "logo-desnu.png");
  doc.font(PDF_FONT_BOLD).fillColor(DARK_BLUE).fontSize(compact ? 12 : 15).text("SIES", margin, 24);
  doc.font(PDF_FONT_REGULAR).fillColor(MUTED).fontSize(compact ? 7 : 8.5)
    .text("Sistema de Información de Educación Superior No Universitaria", margin, compact ? 40 : 44, { width: 320 });
  if (fs.existsSync(logo)) doc.image(logo, doc.page.width - margin - (compact ? 170 : 205), 18, { fit: [compact ? 170 : 205, compact ? 44 : 54], align: "right" });
  const lineY = compact ? 68 : 78;
  doc.moveTo(margin, lineY).lineTo(doc.page.width - margin, lineY).lineWidth(1.4).strokeColor(TURQUOISE).stroke();
  return lineY + 10;
}

function addPageFooters(doc: PDFKit.PDFDocument): void {
  const range = doc.bufferedPageRange();
  for (let index = range.start; index < range.start + range.count; index += 1) {
    doc.switchToPage(index);
    const y = doc.page.height - 31;
    const originalBottomMargin = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    const contentWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const pageNumberWidth = 90;
    const footerGap = 16;
    doc.moveTo(doc.page.margins.left, y - 7).lineTo(doc.page.width - doc.page.margins.right, y - 7).lineWidth(.5).strokeColor(LINE).stroke();
    doc.font(PDF_FONT_REGULAR).fontSize(6.4).fillColor(MUTED).text(SOURCE, doc.page.margins.left, y, { width: contentWidth - pageNumberWidth - footerGap, height: 10, lineBreak: false });
    doc.text(`Página ${index + 1} de ${range.count}`, doc.page.width - doc.page.margins.right - pageNumberWidth, y, { width: pageNumberWidth, height: 10, align: "right", lineBreak: false });
    doc.page.margins.bottom = originalBottomMargin;
  }
}

type ListColumn = { key: keyof InstitutionDirectoryItem; label: string; width: number };

const LIST_COLUMNS: ListColumn[] = [
  { key: "name", label: "Institución o sede", width: 205 }, { key: "cue", label: "CUE", width: 67 },
  { key: "management", label: "Gestión", width: 58 }, { key: "zone", label: "Zona", width: 40 },
  { key: "locality", label: "Localidad", width: 100 },
  { key: "department", label: "Departamento", width: 85 }, { key: "siteType", label: "Tipo de sede", width: 88 },
  { key: "baseTrainingType", label: "Formación institucional", width: 130 },
] as const;

const MAP_OFFER_COLUMNS: ListColumn[] = [
  { key: "name", label: "Unidad de dictado", width: 230 }, { key: "cue", label: "CUE", width: 67 },
  { key: "management", label: "Gestión", width: 58 }, { key: "locality", label: "Localidad", width: 105 },
  { key: "siteType", label: "Tipo de sede", width: 88 }, { key: "baseTrainingType", label: "Tipo de oferta / carreras", width: 225 },
] as const;

function listTableHeader(doc: PDFKit.PDFDocument, y: number, columns: ListColumn[] = LIST_COLUMNS, lastColumnLabel?: string): number {
  let x = doc.page.margins.left;
  doc.font(PDF_FONT_BOLD).fontSize(7).fillColor("#FFFFFF");
  columns.forEach((column, index) => {
    doc.rect(x, y, column.width, 23).fill(DARK_BLUE);
    doc.fillColor("#FFFFFF").text(index === columns.length - 1 && lastColumnLabel ? lastColumnLabel : column.label, x + 4, y + 6, { width: column.width - 8, height: 15 });
    x += column.width;
  });
  return y + 23;
}

type InstitutionSummary = ReturnType<typeof summarizeInstitutions>;

function drawInstitutionSummary(doc: PDFKit.PDFDocument, y: number, summary: InstitutionSummary): number {
  const { left, right } = doc.page.margins;
  const width = doc.page.width - left - right;
  const groups: Array<Array<[string, number]>> = [
    [["Total de unidades", summary.total], ["Estatales", summary.state], ["Privadas", summary.private],
      ["Sedes", summary.sites], ["Anexos", summary.annexes], ["Extensiones áulicas", summary.extensions]],
    [["Docentes", summary.teaching], ["Técnicas", summary.technical], ["Mixtas", summary.mixed],
      ["Artística no superior", summary.arts]],
  ];
  doc.font(PDF_FONT_BOLD).fontSize(10).fillColor(DARK_BLUE).text("Resumen de la consulta", left, y);
  y += 16;
  for (const group of groups) {
    const gap = 6;
    const w = (width - gap * (group.length - 1)) / group.length;
    group.forEach(([label, value], index) => {
      const x = left + index * (w + gap);
      doc.lineWidth(0.5).roundedRect(x, y, w, 36, 3).fillAndStroke("#F7FAFB", LINE);
      doc.rect(x + 2, y, w - 4, 2).fill(TURQUOISE);
      doc.font(PDF_FONT_BOLD).fontSize(7.5).fillColor(MUTED)
        .text(label.toLocaleUpperCase("es-AR"), x + 7, y + 6, { width: w - 14 });
      doc.fontSize(14).fillColor(DARK_BLUE).text(value.toLocaleString("es-AR"), x + 7, y + 16, { width: w - 14 });
    });
    y += 42;
  }
  return y + 4;
}

function listPageHeader(doc: PDFKit.PDFDocument, metadata: { year: string; filters: string[] }, summary?: InstitutionSummary): number {
  let y = brandHeader(doc, !summary);
  doc.font(PDF_FONT_BOLD).fillColor(DARK_BLUE).fontSize(summary ? 17 : 11).text("Listado de instituciones y sedes", doc.page.margins.left, y);
  y += summary ? 27 : 20;
  if (summary) {
    const filters = metadata.filters.length ? metadata.filters.join(" · ") : "Sin filtros";
    doc.font(PDF_FONT_REGULAR).fillColor(MUTED).fontSize(8)
      .text(`Fecha de generación: ${reportDate()}   |   Año de referencia: ${metadata.year || NO_DATA}   |   Registros: ${summary.total}`, doc.page.margins.left, y)
      .text(`Filtros aplicados: ${filters}`, doc.page.margins.left, y + 13, { width: doc.page.width - doc.page.margins.left - doc.page.margins.right });
    y = drawInstitutionSummary(doc, doc.y + 8, summary);
  }
  return listTableHeader(doc, y);
}

export function createInstitutionsPdf(rows: InstitutionDirectoryItem[], metadata: { year: string; filters: string[] }): Promise<Buffer> {
  return collectPdf("instituciones", (doc) => {
    let y = listPageHeader(doc, metadata, summarizeInstitutions(rows));
    rows.forEach((row, index) => {
      doc.font(PDF_FONT_REGULAR).fontSize(7.2);
      const values = LIST_COLUMNS.map((column) => row[column.key] || (column.key === "zone" ? "—" : NO_DATA));
      const heights = values.map((value, columnIndex) => doc.heightOfString(value, { width: LIST_COLUMNS[columnIndex].width - 8 }));
      const height = Math.max(21, Math.max(...heights) + 9);
      if (y + height > doc.page.height - 48) {
        doc.addPage({ size: "A4", layout: "landscape", margins: { top: 18, bottom: 42, left: 34, right: 34 } });
        y = listPageHeader(doc, metadata);
        doc.font(PDF_FONT_REGULAR).fontSize(7.2);
      }
      let x = doc.page.margins.left;
      for (let columnIndex = 0; columnIndex < LIST_COLUMNS.length; columnIndex += 1) {
        const column = LIST_COLUMNS[columnIndex];
        doc.rect(x, y, column.width, height).fill(index % 2 ? "#FFFFFF" : LIGHT).strokeColor(LINE).lineWidth(.35).stroke();
        doc.fillColor("#18313F").text(values[columnIndex], x + 4, y + 5, { width: column.width - 8, height: height - 8, ellipsis: true });
        x += column.width;
      }
      y += height;
    });
  }, { size: "A4", layout: "landscape", margins: { top: 18, bottom: 42, left: 34, right: 34 } });
}

export function createMapInstitutionsPdf(
  rows: InstitutionDirectoryItem[],
  metadata: {
    filters: string[]; total: number; located: number; unlocated: number; map: StaticInstitutionMap;
    mode?: "institutions" | "offer"; offerColumnLabel?: string; searchTitle?: string;
    departmentCount?: number; stateCount?: number; privateCount?: number;
  },
): Promise<Buffer> {
  return collectPdf("mapa-institucional", (doc) => {
    const columns = metadata.mode === "offer" ? MAP_OFFER_COLUMNS : LIST_COLUMNS;
    const drawMap = (y: number) => {
      const { map } = metadata;
      const availableWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
      const scale = Math.min(availableWidth / map.viewport.width, 390 / map.viewport.height, 1);
      const displayWidth = map.viewport.width * scale;
      const displayHeight = map.viewport.height * scale;
      const x = doc.page.margins.left + (availableWidth - displayWidth) / 2;
      doc.save().rect(x, y, displayWidth, displayHeight).clip();
      for (const tile of map.tiles) doc.image(tile.body, x + tile.x * scale, y + tile.y * scale, { width: tile.width * scale, height: tile.height * scale });
      for (const cluster of map.clusters) {
        const markerX = x + cluster.x * scale; const markerY = y + cluster.y * scale;
        if (cluster.items.length > 1) {
          const color = clusterMarkerColor(cluster.items.map((item) => item.management));
          doc.circle(markerX, markerY, 14).fillAndStroke(color, "#FFFFFF").lineWidth(3);
          doc.font(PDF_FONT_BOLD).fillColor("#FFFFFF").fontSize(8).text(String(cluster.items.length), markerX - 12, markerY - 4, { width: 24, align: "center" });
        } else {
          const color = MANAGEMENT_MARKER_COLORS[managementMarkerKind(cluster.items[0].management)];
          doc.circle(markerX, markerY, 7).fillAndStroke(color, "#FFFFFF").lineWidth(2);
        }
      }
      if (metadata.mode === "offer") {
        const legendX = x + 9; const legendY = y + 9;
        doc.roundedRect(legendX, legendY, 126, 25, 4).fillOpacity(.92).fill("#FFFFFF").fillOpacity(1);
        const legendItem = (itemX: number, color: string, label: string) => {
          doc.circle(itemX, legendY + 12.5, 5).fillAndStroke(color, "#FFFFFF").lineWidth(1.5);
          doc.font(PDF_FONT_BOLD).fillColor(DARK_BLUE).fontSize(7).text(label, itemX + 8, legendY + 9, { width: 48 });
        };
        legendItem(legendX + 10, MANAGEMENT_MARKER_COLORS.state, "Estatal");
        legendItem(legendX + 70, MANAGEMENT_MARKER_COLORS.private, "Privado");
      }
      doc.restore();
      const attributionWidth = 180;
      doc.rect(x + displayWidth - attributionWidth, y + displayHeight - 15, attributionWidth, 15).fillOpacity(.88).fill("#FFFFFF").fillOpacity(1);
      doc.font(PDF_FONT_REGULAR).fillColor("#364A54").fontSize(6.3).text(map.attribution, x + displayWidth - attributionWidth + 5, y + displayHeight - 11, { width: attributionWidth - 10, align: "right" });
      doc.rect(x, y, displayWidth, displayHeight).lineWidth(.6).strokeColor(LINE).stroke();
      return y + displayHeight + 12;
    };
    function pageHeader(first: boolean): number {
      let y = brandHeader(doc, !first);
      const searchedOffer = first && metadata.mode === "offer" && Boolean(metadata.searchTitle?.trim());
      const searchTitle = metadata.searchTitle?.trim().toLocaleLowerCase("es-AR") ?? "";
      const formattedSearchTitle = searchTitle ? `${searchTitle[0].toLocaleUpperCase("es-AR")}${searchTitle.slice(1)}` : "";
      const genericTitle = metadata.mode === "offer" ? "SIES · Mapa de oferta 2026" : "SIES · Mapa institucional";
      doc.font(PDF_FONT_BOLD).fillColor(DARK_BLUE).fontSize(first ? 17 : 11)
        .text(searchedOffer ? `Oferta 2026 · ${formattedSearchTitle}` : genericTitle, doc.page.margins.left, y);
      y += first ? 24 : 20;
      if (first) {
        if (searchedOffer) {
          const departments = metadata.departmentCount ?? 0;
          const departmentLabel = departments === 1 ? "departamento" : "departamentos";
          doc.font(PDF_FONT_BOLD).fillColor(TURQUOISE).fontSize(10)
            .text(`${metadata.total} unidades de dictado en ${departments} ${departmentLabel}`, doc.page.margins.left, y);
          y += 16;
          doc.font(PDF_FONT_BOLD).fillColor(DARK_BLUE).fontSize(8.5)
            .text(`${metadata.total} unidades · ${metadata.stateCount ?? 0} estatales / ${metadata.privateCount ?? 0} privadas · ${departments} ${departmentLabel}`, doc.page.margins.left, y);
          y += 15;
          doc.font(PDF_FONT_REGULAR).fillColor(MUTED).fontSize(7.3)
            .text(
              `Fecha de generación: ${reportDate()}   ·   Filtros aplicados: ${metadata.filters.length ? metadata.filters.join(" · ") : "Sin filtros"}`,
              doc.page.margins.left,
              y,
              { width: doc.page.width - 68 },
            );
          y += 17;
        } else {
          doc.font(PDF_FONT_REGULAR).fillColor(MUTED).fontSize(8)
            .text(`Fecha de generación: ${reportDate()}   |   ${metadata.mode === "offer" ? "Unidades de dictado" : "Instituciones"}: ${metadata.total}   |   ${metadata.mode === "offer" ? "Unidades ubicadas" : "Ubicadas"}: ${metadata.located}   |   Sin coordenadas: ${metadata.unlocated}`, doc.page.margins.left, y)
            .text(`Filtros aplicados: ${metadata.filters.length ? metadata.filters.join(" · ") : "Sin filtros"}`, doc.page.margins.left, y + 13, { width: doc.page.width - 68 });
          y += 35;
        }
        y = drawMap(y);
        if (y + 66 > doc.page.height - 48) {
          doc.addPage({ size: "A4", layout: "landscape", margins: { top: 18, bottom: 42, left: 34, right: 34 } });
          return pageHeader(false);
        }
      }
      return listTableHeader(doc, y, columns, metadata.mode === "offer" ? metadata.offerColumnLabel : undefined);
    }
    let y = pageHeader(true);
    const rowHeight = (row: InstitutionDirectoryItem) => {
      doc.font(PDF_FONT_REGULAR).fontSize(7.2);
      const values = columns.map((column) => row[column.key] || (column.key === "zone" ? "—" : NO_DATA));
      return Math.max(21, Math.max(...values.map((value, columnIndex) => doc.heightOfString(value, { width: columns[columnIndex].width - 8 }))) + 9);
    };
    const addTablePage = () => {
      doc.addPage({ size: "A4", layout: "landscape", margins: { top: 18, bottom: 42, left: 34, right: 34 } });
      y = pageHeader(false);
    };
    const drawRow = (row: InstitutionDirectoryItem, index: number, height: number) => {
      doc.font(PDF_FONT_REGULAR).fontSize(7.2);
      const values = columns.map((column) => row[column.key] || (column.key === "zone" ? "—" : NO_DATA));
      let x = doc.page.margins.left;
      columns.forEach((column, columnIndex) => {
        doc.rect(x, y, column.width, height).fill(index % 2 ? "#FFFFFF" : LIGHT).strokeColor(LINE).lineWidth(.35).stroke();
        doc.fillColor("#18313F").text(values[columnIndex], x + 4, y + 5, { width: column.width - 8, height: height - 8, ellipsis: true });
        x += column.width;
      });
      y += height;
    };
    const drawDepartmentHeader = (department: string, count: number) => {
      const label = `${(department || NO_DATA).toUpperCase()} · ${count} ${count === 1 ? "unidad de dictado" : "unidades de dictado"}`;
      doc.rect(doc.page.margins.left, y, 773, 22).fill(TURQUOISE);
      doc.font(PDF_FONT_BOLD).fillColor("#FFFFFF").fontSize(8.2).text(label, doc.page.margins.left + 7, y + 6, { width: 759, height: 13 });
      y += 22;
    };

    if (metadata.mode === "offer") {
      const groups = new Map<string, InstitutionDirectoryItem[]>();
      for (const row of rows) groups.set(row.department || NO_DATA, [...(groups.get(row.department || NO_DATA) ?? []), row]);
      let rowIndex = 0;
      for (const [department, groupRows] of groups) {
        const firstHeight = rowHeight(groupRows[0]);
        if (y + 22 + firstHeight > doc.page.height - 48) addTablePage();
        drawDepartmentHeader(department, groupRows.length);
        for (const row of groupRows) {
          const height = rowHeight(row);
          if (y + height > doc.page.height - 48) { addTablePage(); drawDepartmentHeader(department, groupRows.length); }
          drawRow(row, rowIndex, height); rowIndex += 1;
        }
      }
    } else {
      rows.forEach((row, index) => {
        const height = rowHeight(row);
        if (y + height > doc.page.height - 48) addTablePage();
        drawRow(row, index, height);
      });
    }
  }, { size: "A4", layout: "landscape", margins: { top: 18, bottom: 42, left: 34, right: 34 } });
}

const OFFER_COLUMNS = [
  { key: "title", label: "Título", width: 150 }, { key: "institution", label: "Institución o sede", width: 140 },
  { key: "management", label: "Gestión", width: 50 }, { key: "locality", label: "Localidad", width: 70 },
  { key: "department", label: "Departamento", width: 70 }, { key: "careerType", label: "Tipo carrera", width: 65 },
  { key: "trainingType", label: "Formación", width: 65 }, { key: "enrollment", label: "Matrícula", width: 48 },
  { key: "entrants", label: "Ingresantes", width: 48 }, { key: "graduates", label: "Egresados", width: 48 },
] as const;

function offerTableHeader(doc: PDFKit.PDFDocument, y: number): number {
  let x = doc.page.margins.left;
  doc.font(PDF_FONT_BOLD).fontSize(6.4).fillColor("#FFFFFF");
  for (const column of OFFER_COLUMNS) {
    doc.rect(x, y, column.width, 25).fill(DARK_BLUE);
    doc.fillColor("#FFFFFF").text(column.label, x + 3, y + 6, { width: column.width - 6, height: 16 });
    x += column.width;
  }
  return y + 25;
}

const OFFER_SUMMARY_ITEMS: Array<[keyof AcademicOfferSummary, string]> = [
  ["institutions", "Instituciones"], ["offers", "Ofertas"], ["careers", "Carreras"],
  ["enrollment", "Matrícula"], ["entrants", "Ingresantes"], ["graduates", "Egresados"],
];
const offerSummaryFormatter = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 });

function drawOfferSummary(doc: PDFKit.PDFDocument, y: number, summary: AcademicOfferSummary): number {
  const availableWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const gap = 6;
  const cardWidth = (availableWidth - gap * (OFFER_SUMMARY_ITEMS.length - 1)) / OFFER_SUMMARY_ITEMS.length;
  OFFER_SUMMARY_ITEMS.forEach(([key, label], index) => {
    const x = doc.page.margins.left + index * (cardWidth + gap);
    doc.roundedRect(x, y, cardWidth, 34, 4).fillAndStroke("#F7FAFB", LINE);
    doc.font(PDF_FONT_BOLD).fillColor(MUTED).fontSize(5.8).text(label.toLocaleUpperCase("es-AR"), x + 7, y + 6, { width: cardWidth - 14 });
    doc.font(PDF_FONT_BOLD).fillColor(DARK_BLUE).fontSize(12).text(offerSummaryFormatter.format(summary[key]), x + 7, y + 16, { width: cardWidth - 14 });
  });
  return y + 42;
}

function offerPageHeader(doc: PDFKit.PDFDocument, first: boolean, metadata: { year: string; filters: string[]; count: number; summary: AcademicOfferSummary }): number {
  let y = brandHeader(doc, !first);
  doc.font(PDF_FONT_BOLD).fillColor(DARK_BLUE).fontSize(first ? 17 : 11).text("Listado de oferta académica", doc.page.margins.left, y);
  y += first ? 27 : 20;
  if (first) {
    const filters = metadata.filters.length ? metadata.filters.join(" · ") : "Sin filtros";
    doc.font(PDF_FONT_REGULAR).fillColor(MUTED).fontSize(8)
      .text(`Fecha de generación: ${reportDate()}   |   Año de referencia: ${metadata.year}   |   Registros: ${metadata.count}`, doc.page.margins.left, y)
      .text(`Filtros aplicados: ${filters}`, doc.page.margins.left, y + 13, { width: doc.page.width - doc.page.margins.left - doc.page.margins.right });
    y += 35;
    y = drawOfferSummary(doc, y, metadata.summary);
  }
  return offerTableHeader(doc, y);
}

export function createAcademicOffersPdf(rows: AcademicOfferItem[], metadata: { year: string; filters: string[]; summary: AcademicOfferSummary }): Promise<Buffer> {
  return collectPdf("oferta-academica", (doc) => {
    let y = offerPageHeader(doc, true, { ...metadata, count: rows.length });
    rows.forEach((row, index) => {
      doc.font(PDF_FONT_REGULAR).fontSize(6.7);
      const values = OFFER_COLUMNS.map((column) => row[column.key] || NO_DATA);
      const heights = values.map((item, columnIndex) => doc.heightOfString(item, { width: OFFER_COLUMNS[columnIndex].width - 6 }));
      const height = Math.max(21, Math.min(42, Math.max(...heights) + 8));
      if (y + height > doc.page.height - 48) {
        doc.addPage({ size: "A4", layout: "landscape", margins: { top: 18, bottom: 42, left: 34, right: 34 } });
        y = offerPageHeader(doc, false, { ...metadata, count: rows.length });
      }
      let x = doc.page.margins.left;
      OFFER_COLUMNS.forEach((column, columnIndex) => {
        doc.rect(x, y, column.width, height).fill(index % 2 ? "#FFFFFF" : LIGHT).strokeColor(LINE).lineWidth(.35).stroke();
        doc.fillColor("#18313F").text(values[columnIndex], x + 3, y + 4, { width: column.width - 6, height: height - 7, ellipsis: true });
        x += column.width;
      });
      y += height;
    });
  }, { size: "A4", layout: "landscape", margins: { top: 18, bottom: 42, left: 34, right: 34 } });
}

const AUTHORITY_COLUMNS = [
  { key: "role", label: "Cargo", width: 100 }, { key: "name", label: "Autoridad", width: 120 },
  { key: "institution", label: "Institución", width: 220 }, { key: "locality", label: "Localidad", width: 80 },
  { key: "phone", label: "Teléfono", width: 85 }, { key: "email", label: "Correo", width: 151 },
] as const;

function authorityTableHeader(doc: PDFKit.PDFDocument, y: number): number {
  let x = doc.page.margins.left;
  doc.font(PDF_FONT_BOLD).fontSize(7).fillColor("#FFFFFF");
  for (const column of AUTHORITY_COLUMNS) {
    doc.rect(x, y, column.width, 24).fill(DARK_BLUE);
    doc.fillColor("#FFFFFF").text(column.label, x + 4, y + 6, { width: column.width - 8, height: 15 });
    x += column.width;
  }
  return y + 24;
}

function authorityPageHeader(doc: PDFKit.PDFDocument, first: boolean, metadata: { filters: string[]; count: number }): number {
  let y = brandHeader(doc, !first);
  doc.font(PDF_FONT_BOLD).fillColor(DARK_BLUE).fontSize(first ? 17 : 11).text("Directorio de autoridades institucionales", doc.page.margins.left, y);
  y += first ? 27 : 20;
  if (first) {
    const filters = metadata.filters.length ? metadata.filters.join(" · ") : "Sin filtros";
    doc.font(PDF_FONT_REGULAR).fillColor(MUTED).fontSize(8)
      .text(`Fecha de generación: ${reportDate()}   |   Resultados: ${metadata.count}`, doc.page.margins.left, y)
      .text(`Filtros aplicados: ${filters}`, doc.page.margins.left, y + 13, { width: doc.page.width - doc.page.margins.left - doc.page.margins.right });
    y += 35;
  }
  return authorityTableHeader(doc, y);
}

export function createAuthoritiesDirectoryPdf(rows: AuthorityDirectoryItem[], metadata: { filters: string[] }): Promise<Buffer> {
  return collectPdf("autoridades", (doc) => {
    let y = authorityPageHeader(doc, true, { ...metadata, count: rows.length });
    rows.forEach((row, index) => {
      doc.font(PDF_FONT_REGULAR).fontSize(7);
      const values = AUTHORITY_COLUMNS.map((column) => row[column.key] || NO_DATA);
      const heights = values.map((item, columnIndex) => doc.heightOfString(item, { width: AUTHORITY_COLUMNS[columnIndex].width - 8 }));
      const height = Math.max(22, Math.min(44, Math.max(...heights) + 9));
      if (y + height > doc.page.height - 48) {
        doc.addPage({ size: "A4", layout: "landscape", margins: { top: 18, bottom: 42, left: 34, right: 34 } });
        y = authorityPageHeader(doc, false, { ...metadata, count: rows.length });
      }
      let x = doc.page.margins.left;
      AUTHORITY_COLUMNS.forEach((column, columnIndex) => {
        doc.rect(x, y, column.width, height).fill(index % 2 ? "#FFFFFF" : LIGHT).strokeColor(LINE).lineWidth(.35).stroke();
        doc.fillColor("#18313F").text(values[columnIndex], x + 4, y + 5, { width: column.width - 8, height: height - 8, ellipsis: true });
        x += column.width;
      });
      y += height;
    });
  }, { size: "A4", layout: "landscape", margins: { top: 18, bottom: 42, left: 34, right: 34 } });
}

function genericListHeader(doc: PDFKit.PDFDocument, first: boolean, metadata: { title: string; year: string; filters: string[]; count: number }, columns: Array<{ label: string; width: number }>): number {
  let y = brandHeader(doc, !first);
  doc.font(PDF_FONT_BOLD).fillColor(DARK_BLUE).fontSize(first ? 16 : 10.5).text(metadata.title, doc.page.margins.left, y);
  y += first ? 26 : 19;
  if (first) {
    const year = metadata.year ? `   |   Año de referencia: ${metadata.year}` : "";
    doc.font(PDF_FONT_REGULAR).fillColor(MUTED).fontSize(8).text(`Fecha de generación: ${reportDate()}${year}   |   Registros: ${metadata.count}`, doc.page.margins.left, y)
      .text(`Filtros aplicados: ${metadata.filters.length ? metadata.filters.join(" · ") : "Sin filtros"}`, doc.page.margins.left, y + 13, { width: doc.page.width - doc.page.margins.left - doc.page.margins.right });
    y += 35;
  }
  let x = doc.page.margins.left; doc.font(PDF_FONT_BOLD).fontSize(6.5).fillColor("#FFFFFF");
  columns.forEach((column) => { doc.rect(x, y, column.width, 25).fill(DARK_BLUE); doc.fillColor("#FFFFFF").text(column.label, x + 3, y + 6, { width: column.width - 6, height: 16 }); x += column.width; });
  return y + 25;
}

export function createGenericListPdf(columns: string[], rows: string[][], metadata: { title: string; year: string; filters: string[] }): Promise<Buffer> {
  return collectPdf("listados", (doc) => {
    const available = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const weight = (label: string) => /instituci|título|oferta|direcci/i.test(label) ? 2 : /correo|formación/i.test(label) ? 1.5 : 1;
    const weights = columns.map(weight); const totalWeight = weights.reduce((sum, item) => sum + item, 0);
    const layout = columns.map((label, index) => ({ label, width: available * weights[index] / totalWeight }));
    let y = genericListHeader(doc, true, { ...metadata, count: rows.length }, layout);
    rows.forEach((row, rowIndex) => {
      doc.font(PDF_FONT_REGULAR).fontSize(6.5);
      const values = columns.map((_, index) => row[index] || NO_DATA);
      const heights = values.map((item, index) => doc.heightOfString(item, { width: layout[index].width - 6 }));
      const height = Math.max(21, Math.min(45, Math.max(...heights) + 8));
      if (y + height > doc.page.height - 48) { doc.addPage({ size: "A3", layout: "landscape", margins: { top: 18, bottom: 42, left: 34, right: 34 } }); y = genericListHeader(doc, false, { ...metadata, count: rows.length }, layout); }
      let x = doc.page.margins.left;
      layout.forEach((column, columnIndex) => { doc.rect(x, y, column.width, height).fill(rowIndex % 2 ? "#FFFFFF" : LIGHT).strokeColor(LINE).lineWidth(.35).stroke(); doc.fillColor("#18313F").text(values[columnIndex], x + 3, y + 4, { width: column.width - 6, height: height - 7, ellipsis: true }); x += column.width; });
      y += height;
    });
  }, { size: "A3", layout: "landscape", margins: { top: 18, bottom: 42, left: 34, right: 34 } });
}

export function createHierarchicalOffersPdf(blocks: HierarchicalOfferBlock[], metadata: { title: string; year: string; filters: string[]; count: number }): Promise<Buffer> {
  return collectPdf("listados-jerarquicos", (doc) => {
    const pageHeader = (first: boolean) => {
      let y = brandHeader(doc, !first); doc.font(PDF_FONT_BOLD).fillColor(DARK_BLUE).fontSize(first ? 17 : 11).text(metadata.title, doc.page.margins.left, y); y += first ? 27 : 20;
      if (first) { doc.font(PDF_FONT_REGULAR).fillColor(MUTED).fontSize(8).text(`Fecha de generación: ${reportDate()}   |   Año de referencia: ${metadata.year}   |   Ofertas: ${metadata.count}`, doc.page.margins.left, y).text(`Filtros aplicados: ${metadata.filters.length ? metadata.filters.join(" · ") : "Sin filtros"}`, doc.page.margins.left, y + 13, { width: doc.page.width - 68 }); y += 35; }
      return y;
    };
    let y = pageHeader(true); let currentManagement = "";
    for (const block of blocks) {
      const blockHeight = 60 + block.offers.length * 12;
      const managementHeight = block.management !== currentManagement ? 31 : 0;
      if (y + managementHeight + blockHeight > doc.page.height - 50) { doc.addPage({ size: "A4", layout: "landscape", margins: { top: 18, bottom: 42, left: 34, right: 34 } }); y = pageHeader(false); currentManagement = ""; }
      if (block.management !== currentManagement) { doc.rect(doc.page.margins.left, y, doc.page.width - 68, 24).fill(DARK_BLUE); doc.font(PDF_FONT_BOLD).fillColor("#FFFFFF").fontSize(10).text(`GESTIÓN ${block.management.toUpperCase()}`, doc.page.margins.left + 8, y + 7); y += 31; currentManagement = block.management; }
      doc.rect(doc.page.margins.left, y, doc.page.width - 68, blockHeight - 8).fill(LIGHT).strokeColor(LINE).lineWidth(.5).stroke();
      doc.font(PDF_FONT_BOLD).fillColor(BLUE).fontSize(10).text(block.institution, doc.page.margins.left + 10, y + 9, { width: doc.page.width - 88 });
      doc.font(PDF_FONT_REGULAR).fillColor(MUTED).fontSize(7.5).text(`Localidad: ${block.locality || NO_DATA}   |   Departamento: ${block.department || NO_DATA}   |   Tipo de sede: ${block.siteType || NO_DATA}`, doc.page.margins.left + 10, y + 25);
      doc.font(PDF_FONT_BOLD).fillColor(TURQUOISE).fontSize(7.5).text("Oferta académica:", doc.page.margins.left + 10, y + 39); let offerY = y + 51;
      doc.font(PDF_FONT_REGULAR).fillColor("#18313F").fontSize(8); block.offers.forEach((offer) => { doc.text(`• ${offer}`, doc.page.margins.left + 18, offerY, { width: doc.page.width - 105, height: 11, ellipsis: true }); offerY += 12; });
      y += blockHeight;
    }
  }, { size: "A4", layout: "landscape", margins: { top: 18, bottom: 42, left: 34, right: 34 } });
}

function value(value?: string): string { return value?.trim() || NO_DATA; }

export function createInstitutionProfilePdf(institution: InstitutionView): Promise<Buffer> {
  return collectPdf("ficha-institucional", (doc) => {
    let y = brandHeader(doc);
    const ensure = (height: number) => {
      if (y + height <= doc.page.height - 52) return;
      doc.addPage({ size: "A4", margins: { top: 18, bottom: 42, left: 40, right: 40 } });
      y = brandHeader(doc, true);
    };
    const heading = (number: string, title: string) => {
      ensure(42); doc.rect(doc.page.margins.left, y, doc.page.width - 80, 34).fill(DARK_BLUE);
      doc.font(PDF_FONT_BOLD).fontSize(14).fillColor("#9ED9DC").text(number, 48, y + 9, { width: 30 });
      doc.fillColor("#FFFFFF").fontSize(12).text(title, 82, y + 10); y += 43;
    };
    const fieldRows = (fields: Array<[string, string | undefined]>) => {
      for (let index = 0; index < fields.length; index += 2) {
        ensure(36); const pair = fields.slice(index, index + 2); const width = (doc.page.width - 80) / 2;
        pair.forEach(([label, raw], pairIndex) => {
          const x = doc.page.margins.left + pairIndex * width;
          doc.rect(x, y, width, 34).fill(index % 4 ? "#FFFFFF" : LIGHT).strokeColor(LINE).lineWidth(.4).stroke();
          doc.font(PDF_FONT_BOLD).fontSize(6.7).fillColor(MUTED).text(label.toUpperCase(), x + 7, y + 5, { width: width - 14 });
          doc.font(PDF_FONT_REGULAR).fontSize(8.5).fillColor("#18313F").text(value(raw), x + 7, y + 16, { width: width - 14, ellipsis: true });
        }); y += 34;
      }
      y += 10;
    };

    doc.font(PDF_FONT_BOLD).fontSize(17).fillColor(DARK_BLUE).text("Ficha institucional", doc.page.margins.left, y);
    y += 25; doc.font(PDF_FONT_BOLD).fontSize(15).fillColor(BLUE).text(institution.name, doc.page.margins.left, y, { width: doc.page.width - 80 });
    y += doc.heightOfString(institution.name, { width: doc.page.width - 80 }) + 14;
    heading("01", "Identidad institucional");
    fieldRows([
      ["Nombre", institution.name], ["CUE", institution.cue], ["CUI", institution.cui], ["Gestión", institution.management], ["Zona", institution.zone ?? ""],
      ["Tipo de sede", institution.siteType], ["Tipo de formación institucional", institution.baseTrainingType],
      ["Dirección", institution.address], ["Localidad", institution.locality], ["Departamento", institution.department],
      ["Teléfono", institution.phone], ["Correo electrónico", institution.email], ["Horario", institution.schedule],
      ["Edificio compartido", institution.sharedBuilding],
    ]);

    heading("02", "Autoridades");
    if (!institution.authorities.length) {
      doc.font(PDF_FONT_REGULAR).fontSize(9).fillColor(MUTED).text(NO_DATA, 48, y); y += 26;
    } else institution.authorities.forEach((authority, index) => {
      ensure(62); doc.rect(40, y, doc.page.width - 80, 54).fill(index % 2 ? "#FFFFFF" : LIGHT).strokeColor(LINE).stroke();
      doc.rect(40, y, 4, 54).fill(ORANGE);
      doc.font(PDF_FONT_BOLD).fontSize(9.5).fillColor(DARK_BLUE).text(value(authority.name), 52, y + 8, { width: 260 });
      doc.font(PDF_FONT_BOLD).fontSize(7.5).fillColor(TURQUOISE).text(value(authority.role), 52, y + 24, { width: 260 });
      doc.font(PDF_FONT_REGULAR).fontSize(7.5).fillColor(MUTED).text(`Teléfono: ${value(authority.phone)}\nCorreo: ${value(authority.email)}`, 325, y + 9, { width: 220 });
      y += 61;
    });
    y += 6;

    heading("03", "Oferta formativa");
    fieldRows([
      ["Cantidad de carreras", institution.offer?.totalCareers], ["Matrícula", institution.offer?.enrollment],
      ["Ingresantes", institution.offer?.entrants], ["Egresados", institution.offer?.graduates],
      ["Año de referencia", institution.offer?.referenceYear],
    ]);
    const lists: Array<[string, string[] | undefined]> = [
      ["Profesorados", institution.offer?.teachingDegrees], ["Tecnicaturas", institution.offer?.technicalDegrees],
      ["Otras formaciones superiores", institution.offer?.otherDegrees],
    ];
    for (const [title, items] of lists) {
      ensure(32); doc.font(PDF_FONT_BOLD).fontSize(10).fillColor(DARK_BLUE).text(title, 40, y); y += 17;
      if (!items?.length) { doc.font(PDF_FONT_REGULAR).fontSize(8.5).fillColor(MUTED).text(NO_DATA, 48, y); y += 20; continue; }
      for (const item of items) {
        const height = Math.max(18, doc.heightOfString(item, { width: 485 }) + 7); ensure(height);
        doc.circle(48, y + 5, 2).fill(TURQUOISE); doc.font(PDF_FONT_REGULAR).fontSize(8.5).fillColor("#18313F").text(item, 58, y, { width: 485 }); y += height;
      }
      y += 4;
    }
  }, { size: "A4", margins: { top: 18, bottom: 42, left: 40, right: 40 } });
}
