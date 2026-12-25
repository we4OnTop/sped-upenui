/** Kept short and example-led on purpose: rules the compiler can enforce are not in the prompt. */
export const PROMPT = `Write the requested app in Brief. Output only Brief: no code fences, no comments.
The runtime already adds navigation, layout, styling, search, filters, buttons and dialogs to create, edit and delete, validation and sample data. Never write those. Write only the pages and blocks the request asks for.

data Name          one record type; indent its fields
  field*           * = required
  field: type      text long email url phone number money percent date bool image
  field: a, b, c   fixed options
  field -> Name    link to another record type
  field = price * quantity     calculated; a linked record's number is product.price
page Title         one screen; indent its blocks
  stat Label = count Name       also: sum, avg, min, max of Name.field
  chart bar Label = sum Name.field by field       also: line, pie, area
  table Name: field, field      also: cards Name, board Name by field
    action Label: field = value     button on each row that changes it
  detail Name      the record opened from a table; tables on this page show its related records
  form Title       with indented fields, only for settings or messages that are not records
  button Label -> Page          also: -> new Name
  row, tabs / tab Title, card Title     containers; indent their content
  faq, steps       with lines "- Title: text"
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
page Dashboard
  stat Active loans = count Loan where status = active
  stat Late = count Loan where due date < today and status != returned
  chart bar Loans by status = count Loan by status
  table Loan where status = overdue sort due date limit 5
page Books
  table Book
page Members
  table Member: name, email, joined
page Member details
  detail Member
  table Loan: book, due date, status
page Loans
  table Loan
    action Return: status = returned where status = active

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
