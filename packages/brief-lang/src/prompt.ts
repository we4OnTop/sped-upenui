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
