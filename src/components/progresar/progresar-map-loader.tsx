"use client";

import dynamic from "next/dynamic";
import type { ProgresarIndicator, ProgresarSchool } from "@/domain/progresar";

const ProgresarMap = dynamic(() => import("./progresar-map"), {
  ssr: false,
  loading: () => <div className="mapLoading" role="status">Cargando mapa de Becas Progresar…</div>,
});

export function ProgresarMapLoader({ schools, indicator }: { schools: ProgresarSchool[]; indicator: ProgresarIndicator }) {
  return <ProgresarMap schools={schools} indicator={indicator} />;
}
