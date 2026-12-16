---
"@openuidev/lang-core": minor
"@openuidev/react-lang": minor
"@openuidev/vue-lang": patch
"@openuidev/svelte-lang": patch
"@openuidev/cli": patch
---

Whole applications in one program. Screens: `@Outlet(home)` renders the current screen, `@Go(order, {id: o.id})` opens one and sets `$id`, and `@Back()` returns. A query only screens read runs when one of them opens. Templates: `Kpi(label, value) = Card([...])` defines repeated structure once. The prompt option `appMode` teaches both, and asks for compact programs. `@Outlet`, `@Go` and `@Back` are now reserved names: a library function or action with one of them must be renamed.
