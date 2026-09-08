import type { ProgresarSchoolStatus } from "@/domain/progresar";

export const PROGRESAR_STATUS_COLORS = {
  certified: "#2563EB",
  uncertified: "#DC2626",
  unknown: "#71838C",
} as const;

export function progresarStatusBackground(status: ProgresarSchoolStatus): string {
  if (status === "certified") return PROGRESAR_STATUS_COLORS.certified;
  if (status === "uncertified") return PROGRESAR_STATUS_COLORS.uncertified;
  if (status === "mixed") {
    return `linear-gradient(90deg, ${PROGRESAR_STATUS_COLORS.uncertified} 0 50%, ${PROGRESAR_STATUS_COLORS.certified} 50% 100%)`;
  }
  return PROGRESAR_STATUS_COLORS.unknown;
}

export function progresarStatusClass(status: ProgresarSchoolStatus): string {
  return `progresarStatus${status[0].toUpperCase()}${status.slice(1)}`;
}

export function mergeProgresarStatuses(statuses: ProgresarSchoolStatus[]): ProgresarSchoolStatus {
  const hasCertified = statuses.some((status) => status === "certified" || status === "mixed");
  const hasUncertified = statuses.some((status) => status === "uncertified" || status === "mixed");
  if (hasCertified && hasUncertified) return "mixed";
  if (hasUncertified) return "uncertified";
  if (hasCertified) return "certified";
  return "unknown";
}
