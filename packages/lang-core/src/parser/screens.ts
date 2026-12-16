// ─────────────────────────────────────────────────────────────────────────────
// Screens — `@Outlet(home)`, `@Go(detail, {id: 7})`, `@Back()`
// ─────────────────────────────────────────────────────────────────────────────

import { walkAST, type ASTNode } from "./ast";
import { isReservedCall, RESERVED_CALLS } from "./builtins";
import type { ProgramScreens } from "./types";

/** The state variable naming the current screen, e.g. `$screen == "orders"`. */
export const SCREEN_STATE = "$screen";

type Syms = ReadonlyMap<string, ASTNode>;

/** The statement a screen argument names: `detail`, or leniently `"detail"`. */
export function screenName(arg: ASTNode | undefined): string | undefined {
  return arg?.k === "Ref" ? arg.n : arg?.k === "Str" ? arg.v : undefined;
}

/** A statement that can be a screen: anything but a state variable, Query or Mutation. */
export function isScreen(name: string, syms: Syms): boolean {
  const expr = syms.get(name);
  return !!expr && !name.startsWith("$") && !(expr.k === "Comp" && isReservedCall(expr.name));
}

/**
 * In `$screen == orders`, the `orders` node: there it means the screen's name, not its content.
 * Undefined for any other node.
 */
export function comparedScreen(node: ASTNode, syms: Syms): (ASTNode & { k: "Ref" }) | undefined {
  if (node.k !== "BinOp" || (node.op !== "==" && node.op !== "!=")) return undefined;
  const { left, right } = node;
  const other =
    left.k === "StateRef" && left.n === SCREEN_STATE
      ? right
      : right.k === "StateRef" && right.n === SCREEN_STATE
        ? left
        : undefined;
  return other?.k === "Ref" && isScreen(other.n, syms) ? other : undefined;
}

/** The screens the entry reaches, through statements and other screens. Undefined without any. */
export function findScreens(entry: string, syms: Syms): ProgramScreens | undefined {
  let home: string | undefined;
  const targets = new Set<string>();
  const seen = new Set([entry]);
  for (const name of seen) {
    const expr = syms.get(name);
    if (!expr) continue;
    walkAST(expr, (node) => {
      if (node.k === "Ref") seen.add(node.n);
      if (node.k !== "Comp" || (node.name !== "Outlet" && node.name !== "Go")) return;
      const target = screenName(node.args[0]);
      if (target === undefined || !isScreen(target, syms)) return;
      seen.add(target);
      if (node.name === "Go") targets.add(target);
      else home ??= target;
    });
  }
  if (home === undefined && targets.size === 0) return undefined;
  const outlet = home !== undefined;
  const first = home ?? entry;
  targets.delete(first);
  // The page around an outlet is not a screen: opening it shows the first one.
  targets.delete(entry);
  return { home: first, names: [first, ...targets], outlet };
}

/** The queries an expression's value reads, through statements, but not through a screen. */
function queriesOf(start: string, syms: Syms): Set<string> {
  const queries = new Set<string>();
  const seen = new Set([start]);
  for (const name of seen) {
    const expr = syms.get(name);
    if (!expr) continue;
    if (expr.k === "Comp" && expr.name === RESERVED_CALLS.Query) queries.add(name);
    const skipped = new Set<ASTNode>();
    walkAST(expr, (node) => {
      if (skipped.has(node)) return;
      const compared = comparedScreen(node, syms);
      if (compared) skipped.add(compared);
      if (node.k === "Ref") seen.add(node.n);
      if (node.k !== "Comp") return;
      const arg = node.args[0];
      if (!arg) return;
      if (node.name === "Outlet" || node.name === "Go") skipped.add(arg);
      // Refreshing a query does not show it.
      if (node.name === "Run" && arg.k === "Ref") {
        const target = syms.get(arg.n);
        if (target?.k === "Comp" && target.name === RESERVED_CALLS.Query) skipped.add(arg);
      }
    });
  }
  return queries;
}

/**
 * The screens that read each query, for queries only screens read. A query the page around the
 * outlet reads, or nothing reads, is left out: it runs on load.
 */
export function screensByQuery(
  entry: string,
  screens: ProgramScreens,
  syms: Syms,
): Map<string, string[]> {
  const readers = new Map<string, string[]>();
  for (const screen of screens.names) {
    for (const query of queriesOf(screen, syms)) {
      readers.set(query, [...(readers.get(query) ?? []), screen]);
    }
  }
  if (screens.outlet) for (const query of queriesOf(entry, syms)) readers.delete(query);
  return readers;
}
