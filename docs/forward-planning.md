# Forward planning: prepare a series that has not been played yet

Brief for Junie, 2026-12-29. Run after `docs/opponent-tendencies.md` has been reviewed and committed, because section 3 uses its tendencies. Three sections; stop and report after each.

## Why

Every board today opens a series that already happened. A coach preparing for next week needs the opposite:
- choose their team and the opponent;
- start game 1 with nothing burned;
- enter each game as it is played, and see the board for the next game with those champions gone;
- take a one-page prep sheet into the room.

The model, ban advice, denial picks, practice draft and opponent habits all exist already. This brief puts them on a series the user creates.

## Decisions already made (do not reopen them)

- **Full build only.** It needs `picks.json`, which the demo build does not have. In demo mode the entry point is not shown.
- **"As of" date:** the day after the latest series in the data. Every count, pool and likelihood uses all data before that date, exactly as a real series on that date would.
- **No notes.** Notes are generated offline with a paid model, and this brief does not call any API. The note section is not shown for a planned series.
- **No reveal, no replay.** There is no real draft to compare against. Hide those controls for a planned series rather than showing them disabled.
- **No change to the model, `model.json`, the notes, the leverage math, the default series or the existing boards.** A planned series goes through the same `gamePlan` path as a real one.
- **State lives in the URL hash and in `localStorage`, nothing else.**
  - The hash is `#plan=<teamA>.<teamB>&r=<ten player ids, dot-separated, team A first, in role order>&bo=<3|5>`. It is shareable, and it is enough to rebuild the setup.
  - The games entered so far are kept in `localStorage` under a key derived from that hash, so a reload keeps them.
  - All storage access is wrapped in try/catch. The page works without storage, it just forgets the games on reload.

## Section 1: the shared pieces

1. **Role context as of a date.** The pipeline computes each series' `roleCounts` and `championsSeen` inside `trainAndEvaluate` (`packages/pipeline/src/model.ts`, attached in `packages/pipeline/src/index.ts`, about lines 819–848).
   - Move that computation into one exported shared function in `packages/shared/src/` (for example `roleContextAsOf(picks, playerRole, date)`), returning `{ roleCounts, championsSeen }` in the existing shapes.
   - The pipeline calls the shared function, so the pipeline and the browser can never disagree.
2. **Prove the move changed nothing.**
   - With a script you run once and do not commit, recompute `roleCounts` and `championsSeen` for **every** series in `packages/app/public/data/` from `picks.json` and the series' `scheduledStart`.
   - Compare with the values stored in each series file. They must be identical for all 744. Report the count compared and any difference.
   - Do not rerun `pnpm data` for this section.
3. **A roster for game 1.** `lineupBefore` (`packages/shared/src/rules.ts`, about line 137) takes the lineup from game N−1, or from game 1's own picks. A planned game 1 has no picks yet.
   - Add an optional `roster?: Record<string, string[]>` (team id to player ids) to `SeriesDraft` in `types.ts`.
   - When the source game has no picks and `roster` is present, `lineupBefore` uses the roster, with player names from the picks or the manifest. Real series never set `roster`, so their behaviour does not change.
4. **A planned series builder.** Write one exported function that returns a `SeriesDraft` from:
   - the two team ids, the ten player ids, the "as of" date and the series length;
   - the games entered so far, each as its 20 actions and 10 player picks.

   It sets `roster`, `roleCounts` and `championsSeen` from the role-context function. It adds the next unplayed game as an empty `GameDraft`, so `gamePlan(draft, nextGame, ...)` works.
5. **Tests** (`packages/shared/src/*.test.ts`):
   - the role-context function on a small fixture;
   - `lineupBefore` with a roster and an empty game 1, and unchanged without one;
   - the builder: game 1 has nothing burned, and after one entered game its ten picks are burned in game 2;
   - `gamePlan` runs on a built series for games 1 and 2.
   - Break each rule once to show its test fails, then restore.

Stop and report, including the comparison over all 744 series.

## Section 2: set up a series and plan it (app)

1. **Entry point.** A button in the series picker area, "Plan a new series", shown only in full mode.
2. **The setup screen.**
   - Two team selects, listing teams with a series in the last 180 days before the "as of" date, by name. A team cannot face itself.
   - A Bo3 or Bo5 choice.
   - Under each team, five role rows (top, jungle, mid, bot, support), each preselected with the player who played that role in the team's most recent series. Each row is a select of every player with that role in the manifest, the team's recent players first.
   - A "Start planning" button that sets the hash and opens the board.
3. **The board for a planned series.** Use `SeriesBoard` with the built series and a `planFor` from the builder plus `gamePlan`. On the board:
   - The "Series so far" strip shows the games entered so far.
   - The current game is the next unplayed game.
   - The practice draft works as now.
   - When the practice draft has all 20 actions, a button "Record as game N" stores those actions and picks as a played game, and the board moves to game N+1 with them burned.
   - "Remove last game" undoes the last recorded game.
   - After the last game of the series length, show "Series complete" instead of the button.
   - A small line under the title: "Planned series, data up to {date}", so it is never mistaken for a real one.
   - The note, reveal and replay controls are not shown (see the decisions above).
4. **Keyboard and focus.** These follow the existing rules:
   - focus moves to the new game's first control after "Record";
   - every new button has a visible name;
   - the setup screen works with the keyboard alone, in both themes, at 390 px wide.
5. **Tests** (render and jsdom):
   - the setup defaults to the latest roster;
   - "Start planning" writes the hash;
   - a board from a hash shows game 1 with nothing burned;
   - recording a full practice draft moves to game 2 with those champions in the strip and burned;
   - "Remove last game" goes back;
   - no note, reveal or replay controls appear for a planned series;
   - the button is absent in demo mode.
   - Break each checked behaviour once to show the test fails.

Stop and report. Describe what you saw in a browser at a wide width and at 390 px, in both themes, only if you actually saw it.

## Section 3: the prep sheet

0. **Two fixes from the section 2 review (2026-12-29), before the sheet.**
   - **Default matchup.** The setup screen now opens on the two teams that played most recently. In the current data that is Maryville University vs Disguised, a poor first impression for a coach. Default team A to Cloud9 (team id `47351`) when it is in the team list, and team B to the opponent of Cloud9's most recent series in the list. Fall back to the current rule when Cloud9 is not listed. Update the setup test.
   - **Title line.** The line above the planned board's title reads "Planned series, planning, game 1", and the orange line below the score repeats "Planned series". Give the planned series a stage text that does not repeat itself, so the top line reads "Planned series, game 1". Keep the orange "Planned series, data up to {date}" line.

1. **Latest tendencies.** The tendencies from `docs/opponent-tendencies.md` are stored per series, as of each series' start. A planned series needs each team's tendencies as of the "as of" date.
   - Have the pipeline write one file, `data/tendencies.json`: team id to `TeamTendencies`, computed with the same function over all series in the data.
   - Allow exactly that file in `scripts/check-site.mjs`, and add a case to `scripts/site.test.mjs`.
   - Load it only when a planned series opens.
   - Rerun `pnpm data` with the same copy-and-compare rule as before. Only the new file may be added. `generatedAt` in `manifest.json` and `backtest.json` may change, and nothing else may.
2. **The sheet.** A "Prep sheet" button on a planned board opens a print-friendly view of the current game. It shows:
   - the title, teams, game number, "data up to {date}";
   - the burned champions by game;
   - for each opponent player, the five likeliest picks with percentages;
   - the bans to consider for the user's team, with the same rows and rounding as the side column;
   - the denial picks;
   - the opponent's habits from `tendencies.json`, with counts and denominators.

   It is one page on A4 and Letter, black on white, with champion names and no icons. It has a "Print" button (the browser's print) and a "Copy as text" button that copies the same content as plain text, falling back to selecting the text if the clipboard is refused.
3. **Tests:**
   - the sheet renders each block from a fixture;
   - "Copy as text" calls the clipboard with text that contains the ban rows;
   - check-site accepts `tendencies.json` and still rejects any other new file.
   - Break each one once.

## Checks after each section

- `pnpm typecheck`, `pnpm test`, `pnpm lint`, `pnpm check:data`, `pnpm build:site` and `pnpm build:demo` pass.
- WebStorm inspections show no new warnings in the changed files. Scope the inspections to the code: `packages/app/public/data` is excluded.

## Report

For each section:
- the files changed;
- how each new test was shown to fail;
- for section 1, the comparison over all 744 series;
- for section 3, the data comparison;
- what you saw in the browser, only if you saw it;
- the output of the checks.

Do not deploy and do not commit.
