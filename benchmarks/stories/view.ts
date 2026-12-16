// Packs a generated program and the backend of the stories into one HTML file to open in a browser.
//   node stories/view.ts stories/werkhof.sonnet-5-5.oui
import { readFileSync, writeFileSync } from "fs";
import { createRequire } from "module";
import { basename, join, resolve } from "path";

const here = import.meta.dirname;
const packages = join(here, "../../packages");
const program = resolve(process.argv[2] ?? join(here, "werkhof.sonnet-5-5.oui"));
const out = program.replace(/\.oui$/, ".html");

// benchmarks/ is not part of the workspace, so the modules come from the packages
const { build } = createRequire(join(packages, "openui-cli/package.json"))("esbuild");
const mui = join(packages, "libraries/mui");
const result = await build({
  entryPoints: [join(here, "view.tsx")],
  bundle: true,
  minify: true,
  write: false,
  charset: "utf8",
  jsx: "automatic",
  alias: { "@openuidev/mui-library": join(mui, "dist/index.mjs") },
  nodePaths: [join(mui, "node_modules")],
  define: {
    PROGRAM: JSON.stringify(readFileSync(program, "utf-8")),
    "process.env.NODE_ENV": JSON.stringify(process.env.NODE_ENV ?? "production"),
  },
});
const script = result.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
writeFileSync(
  out,
  `<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Werkhof</title><div id="root"></div><script type="module">${script}</script></html>`,
);
console.log(`${basename(out)}: ${(script.length / 1e6).toFixed(1)} MB`);
