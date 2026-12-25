/** Kept short and example-led on purpose: rules the compiler can enforce are not in the prompt. */
export const PROMPT = `Write the requested app in Brief. Output only Brief: no code fences, no comments.
Write all data first, then only the pages the request describes beyond the data: usually one dashboard, a board, or content pages. Every record type already gets its own page by itself, with search, filters, adding, editing, deleting and its linked records; navigation, layout, styling, validation and sample data are automatic too.

data Name          one record type; indent its fields
  field*            * = required
  field: type       text long email url phone number money percent date bool image
  field: a, b, c    fixed options
  field -> Name     link to another record type
  field = price * quantity      calculated; also start date + 30 days, product.price
  action Label: field = value where field = value       button on each record that changes it
page Title         one screen; indent its blocks
  stat Label = count Name       also: sum, avg, min, max of Name.field, and arithmetic
  chart bar Label = sum Name.field by field       also: line, pie, area
  table Name: field, field      also: cards Name, board Name by field
  detail Name       one opened record
  form Title        with indented fields, for visitors to send something
  button Label -> Page          also: -> new Name
  widget Title of Name, Name: what it shows, what people do in it, every rule and number      only for what the other blocks cannot do: plans, timers, games, dragging, simulations. It is programmed separately and can read and change records, so give data a field for everything it must remember, but no records for what follows from a rule: store a booking, not a free seat.
  row, tabs / tab Title, card Title     containers; indent their content
  faq, steps        with lines "- Title: text"
  note info Title: text
  Any other line is markdown text.
stat, chart, table, cards and board can end with: where field = value and field > 5. Listings also: sort field desc, limit 5, readonly.

Example: an app to run a small library
app City Library
data Member
  name*
  email*
  joined: date
data Book
  title*
  author*
  genre: fiction, science, history
  copies: number
data Loan
  book -> Book
  member -> Member
  due date*: date
  status: active, returned, overdue
  action Return: status = returned where status = active
page Dashboard
  stat Active loans = count Loan where status = active
  stat Late = count Loan where due date < today and status != returned
  chart bar Loans by status = count Loan by status
  table Loan where status = overdue sort due date limit 5

Example: a content page
page Plans
  # Pick a plan
  Cancel any time.
  card Basic
    ## $5 / month
    - 1 user
    - Email support
    button Choose Basic -> Sign up
`;

/** For the sessions that program widgets. */
export const WIDGET_PROMPT = `Program one interactive part of a web app as an HTML fragment: a short <style> if needed, markup, then one <script>. Plain JavaScript, no libraries, no network, no localStorage, no alert, confirm or prompt. Output only the code.

It runs in its own frame, full width, and its height follows the content. Already styled: h2, h3, button (also class="primary" or "danger"), input, select, label, table, and the classes row (side by side, wraps), card, muted, big, badge. Colours: var(--accent), var(--soft), var(--line), var(--muted), var(--good), var(--bad).

Records are kept by the app. The script can use:
app.watch(async () => { ... })      runs now and after every change of a record: read and draw here, never save here
await app.list("Name")      all records of a type. Numbers are numbers, bool is true or false, date is "YYYY-MM-DD", empty is null, a link is the id of the other record. Each also has id and label (its display name)
await app.save("Name", {field: value})      adds a record and returns its id. With id in the object it changes only the given fields
await app.remove("Name", id)

Rules:
- Save what must still be there tomorrow. Keep passing things (a selection, a running clock, a half-filled cart) in variables that a redraw does not reset.
- Use only the record types and fields listed, spelled exactly like that. The records are samples: lists can be empty or incomplete, and values null or odd. Draw fixed things (a plan, a grid, a week) from the rules in the description and use records only to fill them.
- Do everything the description and the request ask of this part, including its rules, limits and messages. Show messages in the page.
- Put record text into the page with textContent, never with innerHTML.
- Drag with pointer events so that touch works, and also allow clicking: first the thing, then the target.`;

/** For the session that tries out a widget; the helpers are in frame.ts. */
export const TEST_PROMPT = `Write checks that try out one interactive part of a web app the way a person would use it. You get the request, the description of the part and its code. Output only plain JavaScript in this form:
test("a person sees the total change when adding an item", async () => {
  await click(find("Coffee"));
  expect(document.querySelector(".total").textContent.includes("2.50"), "the total stays the same");
});

Each check runs in a freshly loaded page with a copy of the sample records. It can use:
document      the page of the part
find("text")      the innermost element that shows this text
await click(element)
await type(element, "value")      also for select, checkbox (true or false) and slider
await drag(element, targetElement)
await wait(ms)
await app.list("Name"), await app.save("Name", {...}), await app.remove("Name", id)      the records, as in the code of the part
expect(condition, "what is wrong")

Rules:
- One check for each thing the request or the description wants from this part, at most 10, the hardest ones included: rules, limits, messages, saved results. Leave out what other pages of the app do.
- Expect what the request says, not what the code does: the checks are there to find where the code is wrong. Use the code only to find elements.
- Look at what a person sees or at saved records, never at variables. The page never starts empty: use the sample records given, compare counts before and after, and give what you create a name that no sample has.
- A check must end within 4 seconds.`;

/** For the sessions that write sample records. */
export const DATA_PROMPT = `Write realistic sample records for one record type of an app. Output only CSV: first the header line with the given columns, then the records. Put values that contain a comma in double quotes.
Use the language of the request, plausible names and numbers, and vary them. Values must agree with each other within a record. Dates are YYYY-MM-DD, spread from some weeks before today to some weeks after it, as fits the column.`;
