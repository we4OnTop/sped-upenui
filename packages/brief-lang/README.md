# Brief

A small language in which an LLM describes a whole app in about 200–300 tokens. A deterministic
compiler turns it into [OpenUI Lang](../lang-core) (about 6,000–9,000 tokens), so the existing
validator, runtime and components render it.

```
app City Library
data Book
  title*
  genre: fiction, science, history
data Loan
  book -> Book
  due date*: date
  status: active, returned, overdue
  action Return: status = returned where status = active
page Dashboard
  stat Late = count Loan where due date < today and status != returned
  chart bar Loans by status = count Loan by status
```

This already gives a working app: a dashboard, a page per record type with search, filters, create,
edit, delete and validation, a details page listing a book's loans, a "Return" button on active
loans, navigation and sample data.

```ts
import { PROMPT, parse, compile, createStore, findLoop } from "@openuidev/brief-lang";

const app = parse(modelOutput); // never throws; app.warnings lists what was dropped or guessed
const openui = compile(app); // OpenUI Lang for <Renderer response={openui} … />
const tools = createStore(app); // in-memory demo data; replace with real endpoints of the same shape
```

`PROMPT` (about 640 tokens) is the system prompt and the language reference.

## Building in steps

`build` runs the whole pipeline. Every step only adds to the app, so it can be used, or stopped, at
any moment:

```ts
import { build } from "@openuidev/brief-lang";
import { checkWidget, createWidget } from "@openuidev/brief-lang/widget";

await build("A box office for our village theatre: 8 rows of 10 seats, tap to book …", {
  llm: ({ task, system, user, signal }) => stream(system, user, signal), // your model call
  check: checkWidget,
  onUpdate: ({ response, tools, isStreaming }) => render(response, tools, isStreaming),
  signal, // stop at any time and keep what is there
});
// Once: library = openuiLibrary.extend({ components: { add: [createWidget(tools)] } })
```

| Step | Session                                                   | What people have                                                                |
| ---- | --------------------------------------------------------- | ------------------------------------------------------------------------------- |
| 1    | main session writes the outline                           | lists, forms, charts and buttons that work, with simple sample data             |
| 2    | one per record type, in parallel, parents before children | realistic, linked sample records                                                |
| 3    | one per interactive part, in parallel                     | the seat plan, timer, game or drag board; until then a list stands in its place |
| 4    | one per interactive part writes checks, failures go back  | fewer mistakes; `reviews` sets the number of rounds                             |

Sessions start as soon as the part they need is complete, while the outline is still being written.
Records people have changed are never overwritten. New code is shown only if it runs, and later code only
if it fails fewer checks than the code before it, so more time cannot make the app worse by its own checks.

The outline only describes an interactive part; it never contains its code:

```
page Box office
  widget Hall plan of Show, Booking: 8 rows of 10 seats, rows 1 and 2 cost 18 euros, tap to select …
```

## The idea

Latency is `time to first token + (reasoning + output) / speed + P(failure) × repair time`.

1. **Leave information out instead of abbreviating it.** Rewriting the same UI in terser syntax
   stops at about 0.6× of OpenUI Lang, because 53% of its tokens are literal content. Deriving
   layout, state, queries, dialogs and standard pages from the data gives about 8×.
2. **Look familiar.** Indented `name: type` lines need no thinking and no grammar support from the
   provider. Terse invented notations move the cost into reasoning or errors.
3. **Make common failures impossible.** There are no ids, references, brackets or root element.
   Those cause about 80% of OpenUI's reported first-pass failures.
4. **The parser adapts to the model, not the reverse.** Every spelling seen in real outputs is
   accepted. That costs no tokens; a rule in the prompt costs tokens and attention.
5. **Order gives early results.** Data comes first, and each record type is usable as soon as its
   section ends, long before the model finishes.

## Safety

The outline contains no code, HTML or queries. Text is always emitted as string
literals, links are limited to `http(s)` and `mailto`, formulas go through a small arithmetic
evaluator, and unknown names are dropped with a warning. More than 30,000 randomly damaged programs produced
no exception, no invalid OpenUI and no slow parse. Markdown and image
fields can load external images; restrict them with a content security policy if that matters.
Permissions are **not** part of the language: the
host must enforce who may read or write what.

`widget` parts are generated code. They run in a sandboxed frame without network access, cookies or the
page around them, and can only list, save and remove records of the app. A widget can therefore still
change or delete any record the person could. Loops are interrupted after two seconds, because an endless loop
in a frame would freeze the app as well.

## Measured results

Setup: requests written like real user messages, one attempt each, no repair. "Checks" are
statements from the request tested on the parsed app (field exists with this type, this count with
this condition, this button changes that status …). _Blind_ means that neither the prompt nor the
parser had been adapted to those requests or outputs. Tokens are counted with the gpt-oss tokenizer.

### Same requests, same model, different output format

Claude Haiku, 12 blind requests:

| Output                             |                   Tokens per app |        Checks passed |
| ---------------------------------- | -------------------------------: | -------------------: |
| **Brief**                          |                          **242** |              **98%** |
| The same concepts as JSON          |                              578 |                93% ¹ |
| OpenUI Lang directly (6 of the 12) | 1,613 (Brief for these six: 222) | parses; not scored ² |

¹ The JSON variant has no calculated fields, which explains part of its misses.
² 3 of 6 left declared parts unused, one of them a whole form.

The model ran as an agent that wrote its 12 answers in one session, so any hidden thinking is not
counted. gpt-oss-20b was less stable with JSON: four of five answers had mismatched brackets. Writing OpenUI
Lang directly it needed about 1,240 tokens (two requests), and both answers had errors: wrong
arguments in one, and in the other an undefined query that its table and numbers depended on.

### Different models

The same 12 blind requests with the shipped prompt:

| Model                                    |   Reasoning | Answer | Checks passed |
| ---------------------------------------- | ----------: | -----: | ------------: |
| Claude Haiku                             | not visible |    242 |           98% |
| gpt-oss-20b, low effort, temperature 0.7 |          16 |    351 |           92% |
| gpt-oss-20b, low effort, temperature 0   |          16 |    373 |           90% |
| Qwen3-8B, thinking off, temperature 0    |           0 |    329 |           88% |

gpt-oss figures include `findLoop` (see below). gpt-oss-20b (4-bit) stands in for gpt-oss-120b,
which shares its tokenizer and prompt format; the larger model was not available here. Spellings found in these answers have been added since, so the current parser
does slightly better on them.

### Reasoning against output

gpt-oss-20b, six requests used during development:

| Effort | Reasoning | Answer | Checks passed |
| ------ | --------: | -----: | ------------: |
| low    |        17 |    295 |           98% |
| medium |       827 |    256 |           96% |

The compact language did not push the model into thinking: about 10
tokens with the JSON variant, 17 with Brief. More
effort cost three times the whole answer and bought nothing, because the decisions are already in
the request. **For this task the reasoning setting matters more than any syntax.**

### Expected time to a complete app

Computed from the token counts above, not measured on these services. Reasoning is taken as 19
tokens. Provider speeds are published figures that were not verified.

|                                   |  Brief | Same as JSON | OpenUI Lang | First working table (Brief) |
| --------------------------------- | -----: | -----------: | ----------: | --------------------------: |
| 1,750 tok/s, 0.5 s to first token | 0.65 s |       0.84 s |      1.43 s |                      0.52 s |
| 475 tok/s, 0.25 s                 | 0.80 s |       1.51 s |      3.69 s |                      0.32 s |
| 150 tok/s, 0.4 s                  |  2.1 s |        4.4 s |      11.3 s |                      0.62 s |
| 50 tok/s, 0.5 s                   |  5.7 s |       12.4 s |        33 s |                       1.2 s |

On the fastest service, about three quarters of the remaining time is the wait for the first token. A shorter
language would not be noticeable there.

### What did not work

| Idea                                        | Result                                                                                                                         |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Indent with one space                       | 9% fewer tokens on paper. gpt-oss-20b lost track of nesting and wrote more: 362 instead of 307 tokens, 89% instead of 93%.     |
| Put each record type on one line            | Saves only 4% and makes options look like fields.                                                                              |
| Tell the model a target length              | No gain; one answer ran away.                                                                                                  |
| Planner plus one worker per page            | At 1,750 tok/s 1.6× _slower_, at 475 even, at 50 1.4× faster. The app is too short to divide.                                  |
| Two sessions that never talk (data / pages) | Haiku: 97% correct, longer half 20% shorter than one session. gpt-oss-20b: worse on both counts (longer half 402 tokens, 87%). |

### Parallel sessions that do help

- **`findLoop`.** Small models sometimes start over or repeat lines until the token limit. Check
  the stream and stop there. On the blind requests this lowered gpt-oss-20b from 611 to 373 tokens
  on average and from 1,788 to 558 at worst. It fired on 13 of 186 answers; none lost a check.
- **Racing.** Send the same request twice and use the first complete answer. With `findLoop` the
  mean drops another 10% (378 to 341 tokens). It is mainly worth it when the service itself is
  sometimes slow.
- **Content on the side.** Long texts, images and realistic sample rows can be filled by separate
  sessions after the app is on screen; `row` lines or a repeated section replace the defaults.

### Tokenizers

The ranking of formats was the same on gpt-oss, Qwen3, Llama 3, DeepSeek V3 and Gemma 3, so one
language serves all. Qwen needs about 7% more, mostly because it spends a token per digit. The real
difference between models is behaviour: switch thinking off for Qwen, use low effort for gpt-oss,
and expect small models to write more than asked.

## Recommended setup

1. Send `PROMPT` as a fixed system prompt, so that it is cached.
2. gpt-oss: low effort. Qwen: thinking off. For gpt-oss use a temperature around 0.7:
   at 0 three of 12 answers looped, at 0.7 one (a single run each).
3. Render `compile(parse(textSoFar))` while streaming; stop when `findLoop(textSoFar) >= 0`.
4. Set a limit of about 1,000 output tokens. On unpredictable services, race two sessions.
5. For changes, ask only for the changed `data` or `page` sections and append them: a later section
   replaces the earlier one with the same name.
6. No grammar-constrained decoding is needed. Nothing a model writes makes `parse` fail.

## Limits

- `createStore` keeps data in memory. Sign-in, permissions, payments, e-mail, file upload and
  scheduled jobs belong to the host.
- Design is uniform. The language chooses content and structure, not colours or exact layout.
- Unusual interfaces (editors, maps, games) do not fit; use OpenUI Lang for those.
- Nested lists of records inside a form (an order with its lines on one screen) are edited on the
  details page.

## Sources

- OpenUI benchmark and production failure classes: `docs/content/blog/generative-ui-benchmark.mdx`
  in this repository.
- Shorter output can cost more reasoning: "Shorter Is Not Cheaper", arXiv 2610.32129.
- Unfamiliar compact notations fail more often: arXiv 2603.03306 (gpt-oss-120b, 97.5% with JSON and
  50% with TOON).
- Reasoning removes the gain of a compact UI format: A2UI Express notes, `inference-formats.mdx`.
- Parallel agents and shared contracts: arXiv 2604.13100, 2510.18893, 2611.00314.
