// Lets a model build the application of werkhof.md with the Material UI library.
//   node stories/generate.ts [model]
// The model runs through the Claude Code CLI with OpenUI's generated system prompt in place of
// its own and without tools, so it sees nothing but that prompt and the stories.
import { spawnSync } from "child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { createParser, mergeStatements } from "../../packages/lang-core/dist/index.mjs";
import { library, promptOptions } from "../../packages/libraries/mui/dist/index.mjs";
import { toolSpecs } from "./werkhof.backend.ts";

const here = import.meta.dirname;
const model = process.argv[2] ?? "claude-sonnet-5-5";
const name = `werkhof.${model.replace(/^claude-/, "")}`;

// An empty folder: no project instructions, no files
const work = mkdtempSync(join(tmpdir(), "stories-"));
writeFileSync(join(work, "system.txt"), library.prompt({ ...promptOptions, tools: toolSpecs }));

const total = { seconds: 0, output: 0, thinking: 0, costUSD: 0 };

/** One call of the model. Its answer without a code fence. */
function ask(input: string): string {
  const started = Date.now();
  const run = spawnSync(
    "claude",
    [
      ...["--print", "--safe-mode", "--no-session-persistence", "--output-format", "json"],
      ...["--model", model, "--system-prompt-file", "system.txt", "--tools", ""],
    ],
    {
      cwd: work,
      input,
      encoding: "utf-8",
      maxBuffer: 1e8,
      env: { ...process.env, CLAUDE_CODE_MAX_OUTPUT_TOKENS: "64000" },
    },
  );
  if (run.status !== 0) throw new Error(run.stderr || run.stdout || String(run.error));
  const answer = JSON.parse(run.stdout);
  if (answer.is_error) throw new Error(answer.result);
  total.seconds += Math.round((Date.now() - started) / 1000);
  total.output += answer.usage.output_tokens;
  total.thinking += answer.usage.output_tokens_details?.thinking_tokens ?? 0;
  total.costUSD += answer.total_cost_usd;
  return String(answer.result)
    .replace(/^[\s\S]*?```[\w-]*\n([\s\S]*?)```[\s\S]*$/, "$1")
    .trim();
}

const check = (text: string) =>
  createParser(library.toJSONSchema(), library.root).parse(text).meta;

const stories = readFileSync(join(here, "werkhof.md"), "utf-8");
let program = ask(`Build the application these user stories describe.\n\n${stories}`);
writeFileSync(join(here, `${name}.oui`), `${program}\n`);

const ANSWER = `Answer with only the statements that change, each written out in full. They replace the statements of the same name. Remove a statement with \`name = null\`.`;

const patch = (text: string) => {
  program = mergeStatements(program, text);
  writeFileSync(join(here, `${name}.oui`), `${program}\n`);
};

/** What the parser reports goes back to the model, which answers with the statements to change. */
function repair() {
  for (let round = 1; round <= 3; round++) {
    const { errors, unresolved, orphaned, statementCount } = check(program);
    const problems = [
      ...errors.map((e) => `- in ${e.statementId}: ${e.message}`),
      ...unresolved.map((n) => `- ${n} is used but not defined`),
    ];
    console.log({ round, statementCount, orphaned, problems });
    if (problems.length === 0) return;
    patch(ask(`This program has errors:\n\n${program}\n\nErrors:\n${problems.join("\n")}\n\n${ANSWER}`));
  }
}

repair();
// What no parser sees: a dialog on another screen, an input without a variable, a missing step
const fixes = ask(`This program should fulfil these user stories.

${stories}

The program:

${program}

Walk through every criterion as a user would: which screen is open, what each click runs, which variable each input writes. Correct what does not work or is missing. Leave the rest as it is. ${ANSWER}`);
writeFileSync(join(work, "review.oui"), fixes);
console.log(`Review: ${join(work, "review.oui")}`);
patch(fixes);
repair();
console.log(total);
