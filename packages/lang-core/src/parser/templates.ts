// ─────────────────────────────────────────────────────────────────────────────
// Templates — `Kpi(label, value) = Card([...])`, expanded at each call
// ─────────────────────────────────────────────────────────────────────────────

import type { ASTNode } from "./ast";
import type { ValidationIssue } from "./validation";

export interface Template {
  params: string[];
  expr: ASTNode;
}

/** A problem found while expanding one statement, reported if the program reaches it. */
export interface TemplateIssue {
  template: string;
  issue: ValidationIssue;
}

export interface Expansion {
  /** The same node when the statement calls no template. */
  expr: ASTNode;
  used: Set<string>;
  issues: TemplateIssue[];
}

/**
 * Nodes one program may expand to. Templates that call each other twice double at every level, so
 * a short program could otherwise grow without bound.
 */
const MAX_NODES = 50_000;

type Env = ReadonlyMap<string, ASTNode>;
const NO_ENV: Env = new Map();
const NO_STACK: ReadonlySet<string> = new Set();

/** The name an `@Each` binds: `"r"` or `r`. */
function loopName(node: ASTNode & { k: "Comp" }): string | undefined {
  if (node.name !== "Each" || node.args.length < 3) return undefined;
  const arg = node.args[1]!;
  return arg.k === "Ref" ? arg.n : arg.k === "Str" ? arg.v : undefined;
}

/**
 * Expands template calls, one expander per parse. A call's arguments replace the parameters in a
 * copy of the body, so the rest of the parser only ever sees library components.
 *
 * - Arguments keep the meaning they have where the call is written. Loop variables in a body are
 *   renamed (`r~1`, a name no program can write), so they never capture one in an argument.
 * - A body that calls its own name means the library component of that name, if there is one:
 *   `Card(t) = Card([Title(t)])` wraps the library's Card.
 */
export function createTemplateExpander(
  templates: ReadonlyMap<string, Template>,
  isComponent: (name: string) => boolean,
): (expr: ASTNode) => Expansion {
  let nodes = 0;
  let loops = 0;
  let full = false;

  return (expr) => {
    const used = new Set<string>();
    const issues: TemplateIssue[] = [];

    /** `env` holds the parameters in scope. Outside a body, an unchanged node is returned as is. */
    function walk(
      node: ASTNode,
      env: Env,
      stack: ReadonlySet<string>,
      locals: ReadonlySet<string>,
    ): ASTNode {
      const inBody = stack.size > 0;
      if (inBody) nodes++;
      const go = (n: ASTNode) => walk(n, env, stack, locals);
      const list = (els: ASTNode[]) => {
        const next = els.map(go);
        return inBody || next.some((n, i) => n !== els[i]) ? next : els;
      };

      switch (node.k) {
        case "Ref": {
          const value = env.get(node.n);
          if (value) return copy(value);
          return inBody && !locals.has(node.n) ? { ...node, top: true } : node;
        }
        case "StateRef": {
          const value = env.get(node.n);
          return value ? copy(value) : node;
        }
        case "Comp":
          return walkCall(node, env, stack, locals);
        case "Arr": {
          const els = list(node.els);
          return els === node.els ? node : { ...node, els };
        }
        case "Obj": {
          const values = list(node.entries.map(([, v]) => v));
          if (!inBody && values.every((v, i) => v === node.entries[i]![1])) return node;
          return { ...node, entries: node.entries.map(([k], i) => [k, values[i]!]) };
        }
        case "BinOp": {
          const [left, right] = [go(node.left), go(node.right)];
          return left === node.left && right === node.right ? node : { ...node, left, right };
        }
        case "UnaryOp": {
          const operand = go(node.operand);
          return operand === node.operand ? node : { ...node, operand };
        }
        case "Ternary": {
          const [cond, then, other] = [go(node.cond), go(node.then), go(node.else)];
          return cond === node.cond && then === node.then && other === node.else
            ? node
            : { ...node, cond, then, else: other };
        }
        case "Member": {
          const obj = go(node.obj);
          return obj === node.obj ? node : { ...node, obj };
        }
        case "Index": {
          const [obj, index] = [go(node.obj), go(node.index)];
          return obj === node.obj && index === node.index ? node : { ...node, obj, index };
        }
        case "Assign": {
          const value = go(node.value);
          return value === node.value ? node : { ...node, value };
        }
        default:
          return node;
      }
    }

    function walkCall(
      node: ASTNode & { k: "Comp" },
      env: Env,
      stack: ReadonlySet<string>,
      locals: ReadonlySet<string>,
    ): ASTNode {
      const inBody = stack.size > 0;
      const loop = inBody ? loopName(node) : undefined;
      if (loop !== undefined) {
        const name = `${loop}~${++loops}`;
        const inner = new Map(env).set(loop, { k: "Ref", n: name });
        const scope = new Set(locals).add(name);
        return {
          ...node,
          args: node.args.map((arg, i) =>
            i === 0
              ? walk(arg, env, stack, locals)
              : i === 1
                ? { k: "Str", v: name }
                : walk(arg, inner, stack, scope),
          ),
        };
      }

      const args = node.args.map((arg) => walk(arg, env, stack, locals));
      const template = node.fn ? undefined : templates.get(node.name);
      if (template && !(stack.has(node.name) && isComponent(node.name))) {
        if (stack.has(node.name)) return fail(node.name, "self");
        if (full || nodes > MAX_NODES) {
          if (!full) fail(node.name, "size");
          full = true;
          return { k: "Null" };
        }
        used.add(node.name);
        const { params } = template;
        if (args.length > params.length) {
          issues.push({
            template: node.name,
            issue: { code: "excess-args", declared: params.length, got: args.length },
          });
        }
        return walk(
          template.expr,
          new Map(params.map((p, i) => [p, args[i] ?? { k: "Null" }])),
          new Set(stack).add(node.name),
          new Set(),
        );
      }
      return inBody || args.some((a, i) => a !== node.args[i]) ? { ...node, args } : node;
    }

    function fail(template: string, reason: "self" | "size"): ASTNode {
      issues.push({ template, issue: { code: "template-recursion", reason } });
      return { k: "Null" };
    }

    /** A parameter may be used several times. Each use is its own node: component ids are stamped. */
    function copy(node: ASTNode): ASTNode {
      nodes++;
      switch (node.k) {
        case "Comp":
          return { ...node, args: node.args.map(copy) };
        case "Arr":
          return { ...node, els: node.els.map(copy) };
        case "Obj":
          return { ...node, entries: node.entries.map(([k, v]) => [k, copy(v)]) };
        case "BinOp":
          return { ...node, left: copy(node.left), right: copy(node.right) };
        case "UnaryOp":
          return { ...node, operand: copy(node.operand) };
        case "Ternary":
          return {
            ...node,
            cond: copy(node.cond),
            then: copy(node.then),
            else: copy(node.else),
          };
        case "Member":
          return { ...node, obj: copy(node.obj) };
        case "Index":
          return { ...node, obj: copy(node.obj), index: copy(node.index) };
        case "Assign":
          return { ...node, value: copy(node.value) };
        default:
          return { ...node };
      }
    }

    return { expr: walk(expr, NO_ENV, NO_STACK, NO_STACK), used, issues };
  };
}
