"use client";

import dynamic from "next/dynamic";
import type { ProgresarIndicator, ProgresarSchool } from "@/domain/progresar";

const ProgresarMap = dynamic(() => import("./progresar-map"), {
  ssr: false,
  loading: () => <div className="mapLoading" role="status">Cargando mapa de Becas Progresar…</div>,
});

export function ProgresarMapLoader({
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
  return <ProgresarMap
    schools={schools}
    indicator={indicator}
    selectedDepartments={selectedDepartments}
    availableDepartments={availableDepartments}
  />;
}
