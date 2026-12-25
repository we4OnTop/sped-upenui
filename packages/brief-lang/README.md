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

### Own syntax or the provider's JSON mode

Many services can force an answer into a JSON schema. That guarantees brackets, not content. The same
blind requests, schema enforced token by token, gpt-oss-20b with low effort (12 requests) and Qwen3-8B
without thinking (5 of them), temperature 0, loops cut by `findLoop`:

| Output                            | gpt-oss: checks passed | Tokens | Corrected by the schema | Qwen: checks passed |
| --------------------------------- | ---------------------: | -----: | ----------------------: | ------------------: |
| Brief, nothing enforced           |                    91% |    392 |                       – |                 88% |
| Brief lines in a small JSON frame |                    91% |    300 |                    none |               75% ¹ |
| Whole app as JSON fields          |                    67% |    475 |             2.7 per app |                 62% |

¹ Two of the five answers started over again and again; the schema allows that, so keep `findLoop`.

Without enforcement four of five JSON answers of gpt-oss-20b had mismatched brackets. With it all were
valid, but the mistake turned into missing content: when the model closed the record types too early,
the schema only allowed pages to follow. One app ended up with one record type instead of five, and no
validator noticed.

|                         | JSON with a schema                                             | Own syntax                                   |
| ----------------------- | -------------------------------------------------------------- | -------------------------------------------- |
| Form errors             | impossible                                                     | possible, but the parser accepts them        |
| Wrong names, lost parts | not detected                                                   | names detected; lost parts not               |
| Length                  | about twice                                                    | shortest                                     |
| First result            | needs a parser for unfinished JSON                             | every finished line counts                   |
| Providers               | limits differ (size, nesting, recursion, streaming, reasoning) | works with every text model                  |
| Tooling                 | ready-made libraries, tool calls, familiar to every developer  | you maintain a parser and explain the syntax |
| Speed of enforcement    | fixed keys can be skipped where the service supports it        | nothing to skip                              |

If your service or framework insists on JSON, use the frame, not JSON fields. It is part of the package:

```ts
import { fromJson, JSON_PROMPT, JSON_SCHEMA, parse } from "@openuidev/brief-lang";
// system: JSON_PROMPT, response_format: { type: "json_schema", json_schema: { name: "app", strict: true, schema: JSON_SCHEMA } }
const app = parse(fromJson(textSoFar)); // also while streaming
```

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

### Apps with complex interaction: quality over time

Ten requests that need more than lists (theatre seat plan, week rota with dragging, interval timer, till,
flash cards, savings calculator, wedding seating, memory game, renovation schedule, drum machine), each
with ten behaviours to test, all written before the first run. Claude Haiku wrote everything; other
model sessions used the finished apps with mouse and keyboard without knowing which version they saw.

| Step                 | Tokens per app | Behaviours that work | 1,750 tok/s | 475 tok/s |
| -------------------- | -------------: | -------------------: | ----------: | --------: |
| First list           |                |                      |       0.6 s |     0.4 s |
| Whole outline        |            262 |                  18% |       0.7 s |     0.9 s |
| Realistic records    |            325 |                      |       1.7 s |     1.3 s |
| Interactive parts    |          2,880 |                  93% |       3.5 s |     7.1 s |
| Checked and repaired |          2,170 |                  94% |      10.7 s |      17 s |

Times are measured in a browser with the recorded answers played back at that speed, 0.5 and 0.25 s to
the first token; running the checks takes several seconds of the last step.

- All ten interactive parts passed the run check at the first attempt.
- 220 sample records with 135 links: every value fitted its field and every link named an existing record.
- **Asking the model to reread its own work did not help**: 93% before and after, for about 2,300 tokens.
  `build` therefore tests instead. In five apps all checks passed at once. In four the model judged that
  only the checks were wrong and changed nothing. In the seating plan they found what a tester had found
  too, new tables hidden behind the first one, and one repair took it from five failed checks to none.
- **With this model most of the gain is reached when the interactive parts arrive.** Checking added one
  behaviour in a hundred (only the apps it changed, and those hit by compiler fixes, were tested again).
  Set `reviews: 0` to save its tokens.
- **Use a stronger model for `review`, too.** gpt-oss-20b left the interactive part out of nine of these ten
  outlines and wrote a note or buttons without effect instead. Claude Haiku added it in all eight that were
  reviewed, and left six good outlines as they were. Whether the repaired apps work as well as those with
  an outline by Haiku was not tested.
- **Use a stronger model for `widget` and `test` than for the outline.** Two parts written by gpt-oss-20b
  (theatre, till) were half as long and started at the first attempt, but checks written by Haiku found two
  real faults in each, for example a refused sale that still lowered the stock. gpt-oss repaired one of the
  four; its own checks were mostly unusable. The outline is on screen by then, so a slower model costs no waiting.
- What still fails are mostly gaps between parts: positions the outline has no field for, or a second
  player who is missing in a statistic.
- **One session writing the whole app as an HTML page** is as good: 97% against 95% on the five apps
  tried. It needs 6,600 tokens in one piece (4.3 s at 1,750 tok/s, 14 s at 475) and shows nothing usable before,
  its lists are not the same from app to app, and all of it is generated code.

### Decision models (Jev, Clef) beside the language model

A decision model reads a state and answers fixed questions, all in one pass: yes/no, one of several
options, a score. It writes no text. That makes it fast and unable to break the format, and it also
means that it cannot invent a field, a label or a rule. Jev is closed, Clef is open. Neither was reachable
here, so the numbers come from an open model of the same kind, d1 with 2B parameters. Larger ones
may do better; measure again before relying on them.

| Task                                                                  | Result with d1-2B                                                                                                                                                                             | Use it?                                              |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Does the app need a programmed part (`widget`)?                       | Asked as a choice between two described options, it separated all 46 requests (22 yes, 24 no) at a cut-off of 0.25. As a yes/no question: 15 of 22 found, 10 of 24 false alarms.              | Yes. About 300 input tokens.                         |
| Is each requirement met by the outline?                               | 290 statements, 62 not met: 25 found, 14 false alarms at 0.5.                                                                                                                                 | No, keep the review by a language model.             |
| Build a small screen from prepared parts (json-render's Jev composer) | 8 small requests: 6 had every element asked for, but 2 of those 6 also had a field that did not belong and one had the wrong order. A seat plan, which the parts cannot express, was refused. | Yes, where all parts and texts are known in advance. |
| Write a new app                                                       | Not possible without a language model that first supplies names, fields and rules.                                                                                                            | No.                                                  |

On the first 22 requests the two groups ended at 0.17 and began at 0.30; on 24 new ones, written
afterwards, at 0.13 and 0.73. gpt-oss-20b left the
interactive part out of nine of ten outlines (see above), so this question is worth asking: on a yes, have
a stronger model write the `widget`.

```ts
const kind = {
  type: "choice",
  instructions: "What does the main screen of this app consist of?",
  criteria: {
    standard:
      "Lists, forms, buttons that change a status, totals, charts, boards or pages of text.",
    custom:
      "A custom interactive part such as a plan to tap or drag on, a timer, a game, a till with a basket or a live calculator.",
  },
}; // state: the request; probabilities.custom >= 0.25 -> needs a widget
```

**A fixed maximum number of elements.** Finished apps in the tests have 61 to 1,044 components, median 459, and
all 22 exceed the 32 that json-render's composer allows by default. Deciding per component therefore does not
scale. What helps, in this order:

1. Decide per section and derive its components in code, as `compile` does. A page here has 2 sections
   in the median and 12 at most.
2. Give each page its own budget and decide the pages side by side.
3. Split questions into several requests (Clef 2 is reported to take 64 per request) and shorten long option lists by a
   search first. Several hosted models stop at 255 options, and in
   [AdaMenu](https://arxiv.org/abs/2611.19005) a short searched list was 17 to 34 points better than
   descending a tree of categories.
4. Never cut silently: arrange what fits, name what was dropped, and hand the rest to the language model.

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
- Rules inside an interactive part do not reach the standard forms: a seat plan may refuse a guest at a
  full table while the guest form accepts them. Such rules belong in the host's `save`.
- The checks of `build` do not hear sound and do not judge looks.
- Nested lists of records inside a form (an order with its lines on one screen) are edited on the
  details page.

## Sources

- Decision models: Jev in json-render (`apps/web/lib/jev/README.md` there), option limits and short
  lists in AdaMenu, arXiv 2611.19005; answers that change with option order, arXiv 2610.35826.
- OpenUI benchmark and production failure classes: `docs/content/blog/generative-ui-benchmark.mdx`
  in this repository.
- Shorter output can cost more reasoning: "Shorter Is Not Cheaper", arXiv 2610.32129.
- Unfamiliar compact notations fail more often: arXiv 2603.03306 (gpt-oss-120b, 97.5% with JSON and
  50% with TOON).
- Reasoning removes the gain of a compact UI format: A2UI Express notes, `inference-formats.mdx`.
- Parallel agents and shared contracts: arXiv 2604.13100, 2510.18893, 2611.00314.
