# Brief: prep-sheet wording and README update

Two small changes before the freeze on 2027-01-07. Run section 1, stop for review, then section 2.

Do not run `pnpm data`, do not change any data file, model code or backtest code, do not deploy and do not commit.

## Section 1: prep-sheet habits line

**The problem.** The first habits line on the prep sheet uses internal wording. For LYON it reads:

> 33 valid games, 0 skipped; 2026-04-19 to 2026-10-03; 180d window

The side column already says the same thing plainly (`packages/app/src/components/Rail.tsx`, around line 202):

> 33 games, 2026-04-19–2026-10-03

**The change.** In `packages/app/src/components/prepSheetBlocks.ts` (around line 64), build the first habits line the same way as the side column:
- `{games} games`, then `, {from}–{to}` with the dates cut to 10 characters and an en dash between them, exactly as in `Rail.tsx`;
- leave the date part out when either date is missing, also as in `Rail.tsx`. Never print "date unknown";
- no "valid", no "skipped" count, no window length.

The best form is one small shared helper used by both `Rail.tsx` and `prepSheetBlocks.ts`, so the two can't drift apart again. Keep it in the app package.

The text from "Copy as text" uses the same lines, so it changes with the sheet. Check that it does.

**Tests.** In `packages/app/src/components/planning.test.tsx` (the fixture near line 169 has `skipped: 1` and `window: '180d'`):
- assert the exact first habits line for the fixture, in both the rendered sheet and the copied text;
- assert that neither contains "valid", "skipped" or "window";
- add a case with a missing date: the line is just `{games} games`.

Break check: put the old line back, confirm the new tests fail, then restore the change.

**Report** the fixture's old and new line, and the copied text's habits line.

## Section 2: README matches the product and the numbers

The README describes the November product, and one table is out of date. Change only `README.md`. Take every number from the files named here, never from memory or from this brief's wording alone, and say in the report which file each number came from.

1. **"What it does".** Add three short paragraphs in the README's current style, after "Reveal" and before the themes line:
   - **Opponent habits.** A folded "{Opponent} habits" section in the side column, counted only from series that ended before the one on screen: bans they repeat in phase 1 and phase 2, their first pick when acting first and when acting second, and a game 1 / game 2 / games 3–5 table with top bans, top first picks and how many picks were new to the player. Burned champions are struck through.
   - **Plan a new series.** In the series list: choose two teams, five players by role and best of 3 or 5. The board works before any game is played; each practice draft can be recorded as the next game, which burns its champions. The plan is a shareable link and is kept in the browser. It opens on Cloud9 Kia against its latest opponent.
   - **Prep sheet.** One printable page with burned champions by game, the opponent's forecasts, bans to consider, picks that also deny and the opponent's habits; "Copy as text" for a team chat.
2. **"Results in brief".** Keep the three rows. Add two:
   - top ten against role popularity: model 84.3% against role popularity 83.1%, +1.18 points, 95% interval [+0.29, +2.05]. Source: `pnpm eval:model` output (games 2 and later, paired bootstrap by series, 2,000 draws, seed 20261229);
   - second-phase bans: 51.1% of 1,799 real bans among the eight suggested once the first bans and picks are known, against 20.7% for the same list before the draft. Source: `packages/app/public/data/backtest.json` → `liveDraft.secondPhaseBans.all`.

   Then add one sentence under the table: at top five the model ties role popularity (62.6% against 62.1%; the interval includes zero).
3. **"Method", second-phase bans table.** It still shows the numbers from before the fix (27.3% and 26.3%). Replace them with the values in `backtest.json` → `liveDraft.secondPhaseBans` (`all`: 1,799 bans, 51.1%, 20.7%; `games2Plus`: 983 bans, 50.9%, 20.3%). Add one sentence saying the backtest removes players who have already picked, because their roles are filled.
4. **"Method", after the pick-model calibration table,** add a short part called **Against a harder baseline**, about six sentences:
   - the role-popularity baseline (rank by the champion's 45-day popularity in the player's role) and the paired series bootstrap;
   - the published split: top 5 +0.49 [−0.60, +1.48], top 10 +1.18 [+0.29, +2.05];
   - the walk-forward test (each month of 2026 trained only on earlier months, 2,401 picks): top 10 +1.33 [+0.35, +2.30], top 5 +0.04 [−1.20, +1.23];
   - a candidate with two more features reached 63.2% top 5 but failed the ship rules written before it ran (top-5 interval [−0.23, +2.19] includes zero; its 30–40% bin predicted 33.7% against 22.4% observed), so the shipped model is unchanged;
   - the full rules and results are in `docs/model-rework.md`.

   Check each value against a fresh `pnpm eval:model` run. It takes about 20–30 minutes; run it once. If any value differs, stop and report it. Do not edit to match.
5. **"Method", habits.** Add a short **Opponent habits** part: counted from strictly earlier series only, so a board never uses its own future. Name `packages/shared/src/tendencies.ts`.
6. **"Quick start", other commands.** Add `pnpm eval:model` (evaluation harness: baselines, bootstrap, calibration; about 20–30 minutes) and `pnpm check:model:shipped` (fails if the shipped model's weights change).
7. **"How it was built".** Add one sentence: every new test was checked by breaking the code it covers and confirming it fails. Add one more: the model rework's ship rules were written before the experiments ran.
8. **"Layout".** Add habits and planning to the `shared/` line.

Keep the README's tone: plain sentences, no marketing words, every number with its group and count.

**Report:**
- a list of every number added or changed, each with its source file or command;
- the `pnpm eval:model` values you checked against;
- confirmation that no file other than `README.md` changed in this section.

## Checks after each section

- `pnpm typecheck`, `pnpm test`, `pnpm lint`, `pnpm check:data`, `pnpm build:site` pass.
- WebStorm inspections show no new warnings in the changed files.
- `git status` shows only the files this section names (section 1: the app files and tests; section 2: `README.md`).
