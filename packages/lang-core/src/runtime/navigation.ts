// ─────────────────────────────────────────────────────────────────────────────
// Screen navigation over the store. The current screen is `$screen`, so it persists and restores
// with the rest of the state, and the history is undo entries in `$back`.
// ─────────────────────────────────────────────────────────────────────────────

import { SCREEN_STATE } from "../parser/screens";
import type { ParseResult, QueryStatementInfo } from "../parser/types";
import type { Store } from "./store";

/** The history: one entry per `@Go`, holding the state it replaced. Null when there is none. */
const HISTORY_STATE = "$back";
const MAX_HISTORY = 50;

type Undo = Record<string, unknown>;

const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);

/**
 * The value of a form field, which is stored as `{ value, componentType }`. A record that also has
 * other fields is data whose field happens to be called "value".
 */
export function unwrapFieldValue(v: unknown): unknown {
  if (!isObject(v) || !("value" in v)) return v;
  return Object.keys(v).every((key) => key === "value" || key === "componentType") ? v["value"] : v;
}

const historyOf = (store: Store): Undo[] => {
  const history = store.get(HISTORY_STATE);
  return Array.isArray(history) ? history.filter(isObject) : [];
};

/** The screen on show: `$screen`, or the home screen when it names none. */
export function currentScreen(result: ParseResult, store: Store): string | undefined {
  const { screens } = result;
  if (!screens) return undefined;
  const name = unwrapFieldValue(store.get(SCREEN_STATE));
  return typeof name === "string" && screens.names.includes(name) ? name : screens.home;
}

/** `@Go(order, {id: 7})`: open `order` and set `$id`. Opening the screen on show does nothing. */
export function goToScreen(store: Store, screen: string, params?: unknown): void {
  const next: Record<string, unknown> = { [SCREEN_STATE]: screen };
  if (isObject(params)) {
    for (const [key, value] of Object.entries(params)) next[`$${key.replace(/^\$/, "")}`] = value;
  }
  const keys = Object.keys(next);
  if (keys.every((key) => Object.is(unwrapFieldValue(store.get(key)), next[key]))) return;
  const undo: Undo = Object.fromEntries(keys.map((key) => [key, store.get(key) ?? null]));
  store.set(HISTORY_STATE, [...historyOf(store), undo].slice(-MAX_HISTORY));
  // The screen last: a render in between shows the old screen, not the new one with old params.
  for (const key of keys.slice(1)) store.set(key, next[key]);
  store.set(SCREEN_STATE, screen);
}

/** `@Back()`: undo the last `@Go`. Without one (a restored screen) it opens the home screen. */
export function goBack(store: Store, result: ParseResult | null): void {
  const history = historyOf(store);
  const undo = history.pop();
  if (!undo) {
    const start = result?.stateDeclarations[SCREEN_STATE] ?? null;
    if (result?.screens) store.set(SCREEN_STATE, start, { pristine: true });
    return;
  }
  store.set(HISTORY_STATE, history.length > 0 ? history : null);
  const { [SCREEN_STATE]: screen, ...params } = undo;
  store.set(SCREEN_STATE, screen);
  for (const [key, value] of Object.entries(params)) store.set(key, value);
}

/**
 * Whether a query runs now: it is read outside the screens, or by the screen on show. The query
 * manager starts the others when their screen opens, and pauses them when it closes.
 */
export function isQueryActive(
  result: ParseResult | null,
  store: Store,
): (query: QueryStatementInfo) => boolean {
  const screen = result ? currentScreen(result, store) : undefined;
  return (query) => !query.screens || (screen !== undefined && query.screens.includes(screen));
}
