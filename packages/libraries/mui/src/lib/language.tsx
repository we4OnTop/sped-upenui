"use client";

import { deDE, esES, frFR } from "@mui/material/locale";
import { deDE as gridDe, esES as gridEs, frFR as gridFr } from "@mui/x-data-grid/locales";
import { createContext, useContext } from "react";
import {
  formatValue,
  isRecord,
  parseFields,
  toOptions,
  typeOf,
  type FieldSpec,
  type Option,
} from "./fields";

// What the components say by themselves, how they write numbers and dates, and what a program
// calls the keys and values of its records. AppShell sets all three for the application.

const EN = {
  back: "Back",
  next: "Next",
  cancel: "Cancel",
  close: "Close",
  menu: "Open menu",
  search: "Search",
  loading: "Loading…",
  noData: "No data yet",
  noEntries: "No entries yet",
  noMatch: "Nothing found",
  confirm: "This cannot be undone.",
  yes: "Yes",
  no: "No",
};
type Words = typeof EN;

const WORDS: Record<string, Words> = {
  en: EN,
  de: {
    back: "Zurück",
    next: "Weiter",
    cancel: "Abbrechen",
    close: "Schließen",
    menu: "Menü öffnen",
    search: "Suchen",
    loading: "Lädt …",
    noData: "Noch keine Daten",
    noEntries: "Noch keine Einträge",
    noMatch: "Nichts gefunden",
    confirm: "Das lässt sich nicht rückgängig machen.",
    yes: "Ja",
    no: "Nein",
  },
  fr: {
    back: "Retour",
    next: "Suivant",
    cancel: "Annuler",
    close: "Fermer",
    menu: "Ouvrir le menu",
    search: "Rechercher",
    loading: "Chargement…",
    noData: "Pas encore de données",
    noEntries: "Aucune entrée",
    noMatch: "Aucun résultat",
    confirm: "Cette action est irréversible.",
    yes: "Oui",
    no: "Non",
  },
  es: {
    back: "Atrás",
    next: "Siguiente",
    cancel: "Cancelar",
    close: "Cerrar",
    menu: "Abrir el menú",
    search: "Buscar",
    loading: "Cargando…",
    noData: "Aún no hay datos",
    noEntries: "Aún no hay entradas",
    noMatch: "Sin resultados",
    confirm: "Esta acción no se puede deshacer.",
    yes: "Sí",
    no: "No",
  },
};

/** The messages of the built-in rules, with # for their number. */
const RULES: Record<string, Record<string, string>> = {
  de: {
    "This field is required": "Bitte ausfüllen",
    "At least one option is required": "Bitte mindestens eine Option wählen",
    "Please enter a valid email": "Bitte eine gültige E-Mail-Adresse angeben",
    "Please enter a valid URL": "Bitte eine gültige Adresse angeben",
    "Must be a number": "Bitte eine Zahl angeben",
    "Must be at least #": "Mindestens #",
    "Must be no more than #": "Höchstens #",
    "Must be at least # characters": "Mindestens # Zeichen",
    "Must be no more than # characters": "Höchstens # Zeichen",
    "Invalid format": "Das Format stimmt nicht",
  },
  fr: {
    "This field is required": "Ce champ est obligatoire",
    "At least one option is required": "Choisissez au moins une option",
    "Please enter a valid email": "Saisissez une adresse e-mail valide",
    "Please enter a valid URL": "Saisissez une adresse valide",
    "Must be a number": "Saisissez un nombre",
    "Must be at least #": "Au moins #",
    "Must be no more than #": "Au plus #",
    "Must be at least # characters": "Au moins # caractères",
    "Must be no more than # characters": "Au plus # caractères",
    "Invalid format": "Format incorrect",
  },
  es: {
    "This field is required": "Este campo es obligatorio",
    "At least one option is required": "Elija al menos una opción",
    "Please enter a valid email": "Introduzca un correo válido",
    "Please enter a valid URL": "Introduzca una dirección válida",
    "Must be a number": "Introduzca un número",
    "Must be at least #": "Como mínimo #",
    "Must be no more than #": "Como máximo #",
    "Must be at least # characters": "Como mínimo # caracteres",
    "Must be no more than # characters": "Como máximo # caracteres",
    "Invalid format": "Formato incorrecto",
  },
};

/** The texts of MUI's own parts, e.g. the pages of a table. */
export const MUI_TEXTS: Record<string, object[]> = {
  de: [deDE, gridDe],
  fr: [frFR, gridFr],
  es: [esES, gridEs],
};

export interface Language {
  /** For Intl. Undefined follows the browser. */
  locale: string | undefined;
  /** The language of the texts, e.g. "de" for de-AT. */
  code: string;
  words: Words;
  /** What the program calls a key or a value. */
  nameOf: (text: string) => string | undefined;
  /** The message of a built-in rule. One the host wrote stays as it is. */
  message: (error: string | undefined) => string | undefined;
}

/** A language the browser does not know, like a half-streamed "d", counts as none. */
export function createLanguage(language?: unknown, labels?: unknown): Language {
  let locale: string | undefined;
  try {
    if (typeof language === "string" && language) {
      locale = Intl.DateTimeFormat.supportedLocalesOf(language)[0];
    }
  } catch {
    locale = undefined;
  }
  const code = locale?.split("-")[0] ?? "en";
  const names = isRecord(labels) ? labels : {};
  return {
    locale,
    code,
    words: WORDS[code] ?? EN,
    nameOf: (text) => {
      const name = Object.prototype.hasOwnProperty.call(names, text) ? names[text] : undefined;
      return typeof name === "string" && name ? name : undefined;
    },
    message: (error) => {
      if (!error) return error;
      const number = /-?\d+(\.\d+)?/.exec(error)?.[0];
      const pattern = number === undefined ? error : error.replace(number, "#");
      const said = RULES[code]?.[pattern];
      return said && number !== undefined
        ? said.replace("#", Number(number).toLocaleString(locale))
        : (said ?? error);
    },
  };
}

export const LanguageContext = createContext<Language>(createLanguage());
export const useLanguage = () => useContext(LanguageContext);

/** Field specs with the program's names for their keys. A label in the spec itself wins. */
export function useFields(specs: unknown): FieldSpec[] {
  const { nameOf } = useLanguage();
  return parseFields(specs).map((f) => named(f, nameOf));
}

/** The options of a choice, with the program's names for plain values. */
export function useOptions(options: unknown): Option[] {
  const { nameOf } = useLanguage();
  return toOptions(options).map((o) =>
    o.label === String(o.value) ? { ...o, label: nameOf(o.label) ?? o.label } : o,
  );
}

/** Writes values in the language of the application. */
export function useFormat() {
  const language = useLanguage();
  return (value: unknown, type?: string) => formatValue(value, type, language);
}

/** A text prop. Null, from data that has not arrived, is nothing, and a date alone reads as one. */
export function useText() {
  const format = useFormat();
  return (text: unknown): string => {
    if (text === null || text === undefined) return "";
    return isRecord(text) || /^date/.test(typeOf("", text)) ? format(text) : String(text);
  };
}

export const named = (f: FieldSpec, nameOf: Language["nameOf"]): FieldSpec => {
  const label = f.labelled ? undefined : nameOf(f.key);
  return label ? { ...f, label } : f;
};
