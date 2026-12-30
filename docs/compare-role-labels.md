# Compare view: role labels show screen-reader text

Brief for one small fix, 2026-12-29. Run it in one go, then stop and report.

## The fault

After "Reveal game N", open "Compare with forecasts". Down the middle of each row the spine reads
"Top, Compared With Forecasts", "Jungle, Compared With Forecasts" and so on, in place of "Top" and "Jungle".
On narrow screens the role buttons above the board show the same long text.

The cause is in `packages/app/src/components/Lanes.tsx`. `Board` builds `label(row)` as the role name plus
`labelSuffix`. `SeriesBoard.tsx` (about line 419) passes `labelSuffix=", compared with forecasts"` so that the
second board on the page has its own region names. But `label(row)` is used in three places:

- the section's `aria-label` (this is the only place the suffix belongs);
- the visible text of the role buttons in `<nav className="roles">`;
- the visible text of `<div className="spine" aria-hidden="true">`.

## The fix

- The spine and the role buttons show the plain role name ("top", "role unknown"), the same as on the first board.
  The CSS already capitalises it.
- Each section's `aria-label` keeps the suffix, as now.
- The second board's role `<nav>` needs a name of its own, so a screen reader can tell the two apart:
  `aria-label={'Role' + labelSuffix}`. Its buttons keep the plain role name as text.
- Change only `Lanes.tsx`. Do not change `SeriesBoard.tsx`, any CSS, the model, the data or any other view.

## Tests

In the existing reveal tests (`SeriesBoard.test.tsx` or `planning.test.tsx`, whichever already opens
"Compare with forecasts"), add one test. After opening the compare board:

- no element's visible text contains "compared with forecasts";
- a region named "top, compared with forecasts" still exists (`getByRole('region', …)`, case-insensitive);
- there are two navigations, named "Role" and "Role, compared with forecasts".

Before you finish, confirm the new test fails if the spine is changed back to `{label(row)}`.

## Checks

Run `pnpm typecheck`, `pnpm test`, `pnpm lint`, `pnpm check:data` and `pnpm build:site`, and report each result.

Stop and report: the diff of `Lanes.tsx`, the new test, and the check results.
