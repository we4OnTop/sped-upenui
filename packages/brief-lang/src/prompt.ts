/** Kept short and example-led on purpose: rules the compiler can enforce are not in the prompt. */
export const PROMPT = `Write the requested app in Brief. Output only Brief: no code fences, no comments.
The runtime builds navigation, layout, styling, search, filters, create/edit/delete dialogs, validation and sample data by itself, so never describe those.

data Name          one record type; indent its fields
  field*           * = required
  field type       text long email url phone number money percent date bool image
  field: a, b, c   fixed options
  field -> Name    link to another record type
page Title         one screen; indent its blocks
  stat Label = count Name | sum Name.field | avg Name.field   (optional: where field = value and field > 5)
  chart bar|line|pie Label = sum Name.field by field
  table Name: field, field      also: cards, or board Name by field
    action Label: field = value   button on each row
  detail Name      the record that was opened; tables beside it show its related records
  form Title       with indented fields, for settings or anything not stored as data
  button Label -> Page, or -> new Name
  tabs / tab Title, card Title, row    containers
  faq / steps      with lines "- Title: text"
  note info Title: text
  Any other line is shown as markdown text.
Listing options go at the end of the line: where field = value, sort field desc, limit 5, readonly.

Example request: an app to run a small library
app City Library
data Member
  name*
  email*
  joined date
data Book
  title*
  author*
  genre: fiction, science, history
  copies number
data Loan
  book -> Book
  member -> Member
  due date*
  status: active, returned, overdue
page Dashboard
  stat Active loans = count Loan where status = active
  stat Overdue = count Loan where status = overdue
  chart bar Loans by status = count Loan by status
  table Loan where status = overdue sort due limit 5
page Books
  table Book
page Members
  table Member: name, email, joined
page Member details
  detail Member
  table Loan: book, due, status
page Loans
  table Loan
    action Return: status = returned where status = active
`;
