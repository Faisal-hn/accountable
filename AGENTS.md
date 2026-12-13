# Accountable

SIDENOTE: this repo is part of a course by Ed Donner. If the student needs help, read `course/for_agents/`

## Where to find things

- `docs/intent.md`: what we're building
- `docs/TECH_STACK.md`: the stack
- `docs/BRAND.md`: the look, for UI work
- `docs/STATUS.md`: what's done so far

Update `docs/STATUS.md` when you finish a piece of work

## Tests

`npm test` is the proof gate. It runs pytest (backend), then Vitest (frontend unit), then Playwright (e2e), in that order, and exits non-zero if any suite fails. Do not treat the work as done until `npm test` passes.
