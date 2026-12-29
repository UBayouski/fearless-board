# Fixes before submission: replay opener, second-phase ban backtest, ban gap rounding

Brief for Junie, 2026-12-29. Three small fixes, found in an independent review. Run them in order, one section at a time. Stop and report after each section.

Do not change anything outside what each section names. In particular, leave alone:
- the model and its trainer (`packages/shared/src/model.ts`, `packages/pipeline/src/model.ts`);
- `model.json`, the notes and their prompt;
- the layout, and the default series.

The recorded demo video shows the current app, so visible changes must stay as small as this brief says.

## Section 1: replay after practice puts real actions under the wrong team

### The fault

`packages/app/src/components/SeriesBoard.tsx`, `handleReplay` (about lines 91–101), dispatches `setFirstTeam` and then `startReplay`.

In `packages/shared/src/draft.ts`, `draftReducer`:
- `setFirstTeam` is ignored while the session has actions (about lines 72–76).
- `startReplay` (about lines 136–142) clears the actions but keeps `firstTeamId`.

So after any practice action, Replay keeps the old first team. The draft strip (`DraftStrip.tsx`, about lines 117–131) then shows the real actions under the wrong team in every game where the side that acts first is not the default.

**Example:** series 2950561, game 4. Blue is G2, but Movistar KOI bans first. Practise one ban, then press Replay twice.

### What to do

1. Give the `startReplay` event an optional `firstTeamId`. The reducer sets it together with clearing the actions, in one step. `handleReplay` passes `firstTeamOfGame(realGameActions)` in that event and no longer dispatches `setFirstTeam` separately.
2. Keep `setFirstTeam`'s current rule (ignored while actions exist) for the manual "X first" buttons.
3. **Irregular action sequences.** The review reports 13 selectable games whose real actions do not follow the standard 20-step order (missing or extra actions).
   - Find them by checking every series in `packages/app/public/data/` with a small script you run once. Do not commit the script or any data.
   - Report each game's series id, game number and what is irregular.
   - Make Replay safe on them: it must not throw, and it must not place an action in a slot of the wrong type. If the right behaviour is unclear, stop replaying at the first action that does not fit its slot, and say in the report what you chose.

### Tests

- `packages/shared/src/draft.test.ts`:
  - After one practice ban, a `startReplay` with `firstTeamId: 'tB'` yields an empty action list, `firstTeamId` `'tB'`, and the replay queue.
  - The existing `setFirstTeam` test stays as it is.
- `packages/app/src/components/interaction.test.tsx`: in a game whose real first team is the second team in the fixture, practise one ban, press Replay twice (the first press asks to confirm), advance one replay step, and check the action shows under the right team's row in `#draft-order`. Extend `boardFixture.ts` if it has no such game, without changing what the existing tests use.
- Show that each new test fails on the old code: revert the fix, run, then restore. Report the failing output.

## Section 2: the second-phase ban backtest never removes players who already picked

### The fault

`packages/shared/src/evaluation.ts`:
- About lines 499–503: `actionsBeforeBan` copies each earlier action as `{ type, teamId, championId }` and drops the player.
- About lines 715–723, in `evaluateSecondPhaseBans`: `champToPlayer` is built and never read. The check `a.type === 'pick' && a.playerId` is therefore always false, and `condPickedPlayers` stays empty.

The live board does remove players who already picked (`packages/shared/src/draft.ts`, about lines 175–193), so the backtest measures something other than what the board shows.

### What to do

1. In `evaluateSecondPhaseBans`, resolve the player of each earlier pick from `champToPlayer`, the game's real picks. Remove the now-unused `playerId?` from the action type if nothing else needs it.
2. Check that the first-phase ban evaluation and the pick replay do not have the same fault. Report what you found, and fix only what has the same fault.
3. Add a test in `packages/shared/src/evaluation.test.ts` with a small fixture where removing an already-picked player changes which champion ranks first for the ban. The test must fail on the old code. Show it, then restore.

### Rerun the backtest, without changing anything else

`pnpm data` needs the local licensed match data. It writes `packages/app/public/data/`, which git does not track. Do this:

1. Before running, copy `packages/app/public/data/` to a folder outside the repository.
2. Run `pnpm data`.
3. Compare every file with the copy. Only `backtest.json` may differ.
   - **Correction after the first run (2026-12-29):** `manifest.json` and `backtest.json` carry a `generatedAt` timestamp that every run rewrites. Compare those two files after parsing them and removing `generatedAt`. A changed timestamp alone is not a stop.
   - If `model.json`, any series file, `picks.json`, any other `manifest.json` field (including `notes`) or any note differs, stop. Restore the copy and report which files and fields differ.
   - Do not run `pnpm data:notes`: it calls a paid API.
4. Report the old and new second-phase ban numbers from `backtest.json`: hits, total and rate, for all games and for games 2 and later.
   - **The review's estimate:** about 27.3% (492 of 1,799) before the fix and about 51% after. If your result is far from that, investigate before reporting.
   - Do not edit the README numbers. The review after this run updates the README and the write-up.

## Section 3: the ban gap shown in the side column can differ from the note by one point

### The fault

- The note computes the ban gap as the difference of the rounded percentages (`packages/shared/src/note.ts`, about line 124).
- The side column (`packages/app/src/components/Rail.tsx`, about lines 61–63 and 74) rounds the raw difference instead, for both the filter and the shown `+N`.

**Example:** Cloud9 vs FlyQuest, series 2953533, game 5. Jhin threats are 31.26% and 23.62%. The note says 7 points, while the rail shows +8.

### What to do

1. Add one exported function in `packages/shared/src/note.ts` (or a small shared helper) that returns the gap in points by the note's rule: `Math.round(opp * 100) - Math.round(own * 100)`.
2. Use it in the note and in the rail, for both the "> 2" filter and the shown number.
3. The existing notes must still pass their check unchanged. Run the note check the way `pnpm check:data` or the note tests do, and report the result. Do not regenerate notes.
4. **Test:** with threats 0.3126 and 0.2362, the helper returns 7, and the rail renders `+7`. Show the test fails on the old rail code.

## Checks after each section

- `pnpm typecheck`, `pnpm test`, `pnpm lint`, `pnpm check:data` and `pnpm build:site` pass.
- WebStorm inspections show no new warnings in the changed files.

## Report

For each section:
- the files changed;
- how each new test failed on the old code (output);
- for section 1, the list of irregular games and the behaviour you chose;
- for section 2, the file comparison result and the old and new backtest numbers;
- the output of the checks.

Do not deploy and do not commit.
