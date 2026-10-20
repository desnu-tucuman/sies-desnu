"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { activeNavigationHref, NAVIGATION_SECTIONS } from "./site-navigation";

export function SiteHeader() {
  const activeHref = activeNavigationHref(usePathname());
  const navigationRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const revealActiveSection = () => {
      const navigation = navigationRef.current;
      const activeLink = navigation?.querySelector<HTMLElement>('[aria-current="page"]');
      if (!navigation || !activeLink || navigation.scrollWidth <= navigation.clientWidth) return;

      const navigationRect = navigation.getBoundingClientRect();
      const linkRect = activeLink.getBoundingClientRect();
      navigation.scrollTo({
        left: navigation.scrollLeft + linkRect.left - navigationRect.left - (navigationRect.width - linkRect.width) / 2,
        behavior: "auto",
      });
    };

    revealActiveSection();
    window.addEventListener("resize", revealActiveSection);
    return () => window.removeEventListener("resize", revealActiveSection);
  }, [activeHref]);

  return (
    <header className="siteHeader">
      <div className="navInner">
        <Link className="brand" href="/" aria-label="SIES, inicio"><Image src="/brand/logo-desnu.png" alt="Ministerio de Educación, Dirección de Educación Superior No Universitaria, Gobierno de Tucumán" width={2048} height={536} priority /></Link>
        <nav ref={navigationRef} aria-label="Navegación principal">
          {NAVIGATION_SECTIONS.map(({ href, label }) => {
            const active = href === activeHref;
            return <Link key={href} className={`navSectionLink${active ? " navSectionActive" : ""}${href === "/responde" ? " respondsNavLink" : ""}`} href={href} aria-current={active ? "page" : undefined}>{label}</Link>;
          })}
        </nav>
      </div>
    </header>
  );
}
