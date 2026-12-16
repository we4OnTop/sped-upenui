---
"@openuidev/lang-core": minor
"@openuidev/react-lang": minor
---

- `appMode`: a library that passes its own `examples` no longer gets the built-in ones, which call components of the default library.
- react-lang: `useCurrentScreen()` returns the name of the screen on show.
- A `$variable` that holds a record with a field called `value` is read whole, not as that field alone.
