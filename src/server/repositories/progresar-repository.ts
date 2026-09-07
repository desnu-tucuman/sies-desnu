import "server-only";

import { PROGRESAR_HEADERS } from "@/domain/progresar";
import { readSheetTable } from "@/server/sheets/sheets-client";
import type { SheetTable } from "@/server/sheets/types";

export const PROGRESAR_SHEET = "BECAS_PROGRESAR";

export function validateProgresarHeaderOrder(table: SheetTable): SheetTable {
  const found = table.headers.slice(0, PROGRESAR_HEADERS.length);
  const correct = PROGRESAR_HEADERS.every((header, index) => found[index] === header);
  if (!correct) {
    throw new Error(
      `La hoja ${PROGRESAR_SHEET} no respeta el orden esperado de columnas. Esperadas: ${PROGRESAR_HEADERS.join(", ")}. Encontradas: ${found.join(", ")}.`,
    );
  }
  return table;
}

export async function getProgresarTable(): Promise<SheetTable> {
  return validateProgresarHeaderOrder(await readSheetTable(PROGRESAR_SHEET, PROGRESAR_HEADERS));
}
