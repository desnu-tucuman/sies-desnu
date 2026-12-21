"use client";

import { useEffect, useRef, useState } from "react";
import { normalizeForMatch } from "@/domain/institutions";

interface MultiSelectFilterProps {
  name: string;
  label: string;
  value: string[];
  options: string[];
  group?: string;
}

export function MultiSelectFilter({ name, label, value, options, group }: MultiSelectFilterProps) {
  const details = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const panel = details.current;
    if (!group || !panel) return;
    const closeOutside = (event: Event) => {
      if (panel.open && event.target instanceof Node && !panel.contains(event.target)) panel.open = false;
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && panel.open) {
        panel.open = false;
        panel.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
      document.removeEventListener("keydown", escape);
    };
  }, [group]);
  const [selected, setSelected] = useState(() => value.flatMap((item) => {
    const option = options.find((candidate) => normalizeForMatch(candidate) === normalizeForMatch(item));
    return option ? [option] : [];
  }));
  const summary = selected.length === 0 ? "Todos" : selected.length === 1 ? selected[0] : `${selected.length} seleccionadas`;

  const toggle = (option: string) => {
    setSelected((current) => current.includes(option)
      ? current.filter((item) => item !== option)
      : [...current, option]);
  };

  return <div className="multiSelectFilter">
    <span className="multiSelectLabel">{label}</span>
    <details ref={details} name={group}>
      <summary><span>{summary}</span><span aria-hidden="true">⌄</span></summary>
      <fieldset>
        <legend className="visuallyHidden">{label}</legend>
        <label>
          <input type="checkbox" checked={selected.length === 0} onChange={() => setSelected([])} />
          <span>Todos</span>
        </label>
        {options.map((option) => <label key={option}>
          <input type="checkbox" name={name} value={option} checked={selected.includes(option)} onChange={() => toggle(option)} />
          <span>{option}</span>
        </label>)}
      </fieldset>
    </details>
  </div>;
}
