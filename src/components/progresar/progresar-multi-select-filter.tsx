"use client";

import { useEffect, useId, useRef, useState } from "react";
import { normalizeForMatch } from "@/domain/institutions";

const OPEN_EVENT = "sies:progresar-filter-open";

interface ProgresarMultiSelectFilterProps {
  name: string;
  label: string;
  value: string[];
  options: string[];
}

export function ProgresarMultiSelectFilter({ name, label, value, options }: ProgresarMultiSelectFilterProps) {
  const id = useId();
  const panelId = `progresar-filter-${id.replaceAll(":", "")}`;
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(() => value.flatMap((item) => {
    const option = options.find((candidate) => normalizeForMatch(candidate) === normalizeForMatch(item));
    return option ? [option] : [];
  }));
  const summary = selected.length === 0 ? "Todos" : selected.length === 1 ? selected[0] : `${selected.length} seleccionadas`;

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeWithKeyboard = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    const closeForAnotherFilter = (event: Event) => {
      if ((event as CustomEvent<{ id: string }>).detail.id !== id) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeWithKeyboard);
    window.addEventListener(OPEN_EVENT, closeForAnotherFilter);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeWithKeyboard);
      window.removeEventListener(OPEN_EVENT, closeForAnotherFilter);
    };
  }, [id, open]);

  const togglePanel = () => {
    const next = !open;
    if (next) window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: { id } }));
    setOpen(next);
  };
  const toggleOption = (option: string) => {
    setSelected((current) => current.includes(option)
      ? current.filter((item) => item !== option)
      : [...current, option]);
  };
  const closePanel = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  return <div ref={rootRef} className="multiSelectFilter progresarMultiSelectFilter">
    <span id={`${panelId}-label`} className="multiSelectLabel">{label}</span>
    <button
      ref={buttonRef}
      type="button"
      className="progresarDropdownButton"
      aria-expanded={open}
      aria-controls={panelId}
      aria-labelledby={`${panelId}-label ${panelId}-summary`}
      onClick={togglePanel}
    >
      <span id={`${panelId}-summary`}>{summary}</span><span aria-hidden="true">⌄</span>
    </button>
    <fieldset id={panelId} aria-labelledby={`${panelId}-label`} hidden={!open}>
      <legend className="visuallyHidden">{label}</legend>
      <label>
        <input type="checkbox" checked={selected.length === 0} onChange={() => setSelected([])} />
        <span>Todos</span>
      </label>
      {options.map((option) => <label key={option}>
        <input type="checkbox" name={name} value={option} checked={selected.includes(option)} onChange={() => toggleOption(option)} />
        <span>{option}</span>
      </label>)}
      <button type="button" className="progresarDropdownDone" onClick={closePanel}>Listo</button>
    </fieldset>
  </div>;
}
