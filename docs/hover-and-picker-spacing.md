# Two spacing fixes: rail row hover, series picker

Brief for two small visual fixes, 2026-12-29. CSS only. Run them in one go, then stop and report.

## 1. Rail rows: the hover background touches the picture and the text

In the side column, the rows under "Bans to consider" and "Picks that also deny" are `button.opt`
(`packages/app/src/components/board.css`, about lines 207–213 and 311–312). On hover the background
(`var(--sunk)`) starts exactly at the champion picture's left edge and ends exactly at the number on the right, so the
picture and the "+7" or "46%" sit flush against the edge of the highlight. The row has `padding: 7px 0`.

Fix, for `button.opt` only (leave `div.opt` and the layout of every other row as they are):

- Give the row 8px of inner padding left and right, and rounded corners (`var(--radius)` or 6px), so the highlight
  extends past the picture and the number.
- Keep the picture, name and number where they are now, lined up with the "Bans to consider" heading: take the 8px
  back with a negative inline margin, and keep the row's full width (`width: calc(100% + 16px)` or equivalent). The
  card's own padding is 14px (`.rail > section`), so there is room.
- The divider line between rows stays where it is now (full width of the content, not wider than the heading's line).
  If the negative margin makes the line 8px wider on each side, draw it so that it is not.
- Apply the same shape to `:focus-visible`, so the keyboard outline sits around the padded row.
- Check both themes, the names-only mode (`[data-icons="off"] .opt`), and a narrow screen (390px): no horizontal
  overflow.

## 2. Series picker: "Plan a new series" touches the Featured / All switch

Open the series list (the series button at the top left). The "Plan a new series" button
(`SeriesPicker.tsx`, about line 63, class `ghost`) sits directly on top of the "Featured 20 / All 568" switch, with no
space between them. Add 10px of space between them, in `SeriesPicker.css`. Do not change their sizes, order or wording.

## Do not change

Any `.tsx` file, the model, the data, the prep sheet, the compare view or any text.

## Tests and checks

No new test is needed for spacing. Run `pnpm typecheck`, `pnpm test`, `pnpm lint`, `pnpm check:data` and
`pnpm build:site`, and report each result. Look at both fixes in the running app (light and dark) and say what you saw.

Stop and report: the CSS diff and the check results.
