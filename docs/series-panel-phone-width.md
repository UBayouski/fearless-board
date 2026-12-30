# Series list on a phone: the panel runs off the right edge

Brief for one small fix, 2026-12-29. CSS only. Run it in one go, then stop and report.

## The fault

At a 390px-wide screen, open the series list (the series button in the top bar). The panel
`.series-selector-panel` (`packages/app/src/index.css`, about lines 101–114) is `position: absolute; left: 0` inside
`.selector`, and `width: min(28rem, calc(100vw - 2rem))`. On a phone the series button does not start at the page's
left edge (the wordmark is before it), so the panel starts at the button and its right edge reaches about x = 517.
The page then scrolls sideways and part of the list is cut off.

## The fix

- At widths of 760px and below (the breakpoint the app already uses), the open panel sits fully inside the screen with
  at least 1rem on each side, and never makes the page wider than the screen. One way: keep it under the button and pin
  its left and right edges to the viewport (for example `position: fixed` with `left: 1rem; right: 1rem; width: auto`
  and a `top` that keeps it just below the button, or another approach that gives the same result). Choose what works
  with the top bar's layout; do not move the button or the wordmark.
- Its height still fits the screen and scrolls inside (`max-height` as now, or a value that keeps it on screen).
- Above 760px nothing changes: same place, same width as now.
- Clicking outside still closes it, and keyboard focus behaves as now (do not change `App.tsx`).
- Check light and dark, at 390px and 760px, and at 1440px to confirm it is unchanged. Also check with the "Plan a new
  series" button and the "Featured / All" switch visible (the full data list), and in the demo list.

## Do not change

Any `.tsx` file, the series list's content, the planner, the board, the model, the data, or any text.

## Tests and checks

No new test is needed. Run `pnpm typecheck`, `pnpm test`, `pnpm lint`, `pnpm check:data` and `pnpm build:site`, and
report each result. Report the panel's left and right edges and the page's `scrollWidth` at 390px with the panel open.

Stop and report: the CSS diff, those measurements, and the check results.
