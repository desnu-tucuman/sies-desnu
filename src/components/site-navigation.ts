export const NAVIGATION_SECTIONS = [
  { href: "/instituciones", label: "Instituciones" },
  { href: "/mapa", label: "Mapa" },
  { href: "/ofertas", label: "Ofertas" },
  { href: "/autoridades", label: "Autoridades" },
  { href: "/listados", label: "Listados" },
  { href: "/responde", label: "SIES Responde" },
] as const;

export function activeNavigationHref(pathname: string | null): string | undefined {
  return NAVIGATION_SECTIONS.find(({ href }) => pathname === href || pathname?.startsWith(`${href}/`))?.href;
}
