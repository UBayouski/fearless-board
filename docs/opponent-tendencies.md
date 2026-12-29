# Opponent tendencies: what this team repeats, and how it changes in games 3 to 5

Brief for Junie, 2026-12-29. Run after `docs/fixes-before-submission.md` has been reviewed. Two sections; stop and report after each.

## Why

The Category 2 judges look for answers to two coaching questions (`.sparring/challenge/rules/devpost-submission-specifics.txt`, lines 60–62):
- "What pick/ban tendencies repeat most often for this opponent?"
- "How does the opponent's draft strategy shift in a Fearless Draft Game 3, 4, or 5 scenario?"

The board forecasts picks and suggests bans. It does not yet show a team's own history: which champions it bans and first-picks again and again, and how that changes as the series goes on.

This brief adds that history. It is computed only from series played **before** the one on screen, like the existing `roleCounts`, so it never uses the future.

## Decisions already made (do not reopen them)

- **The data goes inside each series file**, as a new optional field, not in a new file.
  - The app loads one series at a time, and the demo build copies series files. So the field reaches both builds without new loading code.
  - `scripts/check-site.mjs` needs no change.
- **Only earlier series count**, compared by `scheduledStart`, strictly before the series on screen. Games of the current series never count, not even earlier games.
- **Team, not roster.** Tendencies belong to the team id. Rosters change, so the view shows the date range it covers.
- **Draft order, not map side.** Whether the team acted first or second in the draft decides "first pick". The map side (blue or red) is not used, because red acts first in many 2026 drafts.
- **Counts with denominators, never bare percentages.** Show "6 of 14 games", not "43%". Samples are small.
- **No win rates.**
- **No change to the model, `model.json`, the notes, the leverage math or the default series.**

## Section 1: compute the tendencies (shared and pipeline)

### 1. A pure function in `packages/shared/src/` (new file `tendencies.ts`, exported from `index.ts`)

```ts
teamTendencies(earlierSeries: SeriesDraft[], teamId: string, options?: { days?: number }): TeamTendencies
```

It looks back over the last 180 days before the current series by default. If the team has fewer than 10 games in that window, it widens the window to all earlier series and says so in the output.

`TeamTendencies` holds:
- `games`: the number of games counted.
- `from` and `to`: the dates of the earliest and latest series counted.
- `window`: `'180d'` or `'all'`.
- `phase1Bans` and `phase2Bans`: the top 5 champions the team banned in that phase. Each entry is `{ championId, count }`, with the number of games in which the team had that phase.
  - Phases come from the action order in `DRAFT_ORDER` (`packages/shared/src/model.ts`): phase 1 bans are the first six bans, phase 2 bans are the last four.
- `firstPicks`: the team's first pick in each game, top 5. It is split into `whenFirst`, games in which the team acted first in the draft, and `whenSecond`. Each split has its own denominator.
- `byGame`: one entry each for game 1, game 2, and games 3 to 5 together. Each entry has:
  - `games`;
  - the top 3 bans across both phases;
  - the top 3 first picks;
  - `newPicks`: picks by a player of a champion that player had not picked in any earlier series in the data, given as `{ count, of }`.

Rules:
- **Skip games whose actions are not the standard 20-step order** (the irregular games found in `docs/fixes-before-submission.md`, section 1). Count them in a `skipped` field.
- **Ties:** break them by the most recent use, then by champion id, so the output is stable.

### 2. Tests in `packages/shared/src/tendencies.test.ts`, on a small hand-made fixture

- A series on the same date or later is not counted.
- Phase 1 and phase 2 bans land in the right lists.
- `whenFirst` and `whenSecond` follow draft order, including a game in which the red side acted first.
- The 180-day window widens to `'all'` below 10 games, and says so.
- An irregular game is skipped and counted.
- `newPicks` counts a champion the player picked in an earlier series as not new.
- Show that each test fails when the rule it checks is broken (break the rule, run, restore), as in earlier briefs.

### 3. The pipeline (`packages/pipeline/src/index.ts`)

Where the series files are written with `roleCounts` (about line 851), add:

```ts
tendencies?: Record<string, TeamTendencies>
```

with one entry for each of the series' two teams, computed from strictly earlier series. Add the field to `SeriesDraft` in `types.ts` as optional, so old files still load. Check that `packages/pipeline/src/demo.ts` keeps the field when it copies series into the demo build.

### 4. Rerun the data, then compare

1. Copy `packages/app/public/data/` outside the repo.
2. Run `pnpm data`. Do not run `pnpm data:notes`.
3. Compare against the copy:
   - `model.json`, `picks.json`, `series-index.json` and every note must be byte-identical.
   - **Correction (2026-12-29):** `manifest.json` and `backtest.json` carry a `generatedAt` timestamp that every run rewrites. Compare them after parsing and removing the top-level `generatedAt`; everything else must be identical. Report which fields differed, if any.
   - The series files may differ only by the new `tendencies` field. Check this by parsing each file, removing the field, and comparing.
   - If anything else differs, stop and restore the copy.
4. Report:
   - the size of `dist-site` before and after;
   - the largest series file before and after;
   - the tendencies for FlyQuest in series 2953533. A review found FlyQuest banned Varus in phase 1 in 7 of 16 games in the 45 days before. Your 180-day numbers will differ, but Varus should rank high. Investigate if it does not.

Stop and report.

## Section 2: show it on the board (app)

### 1. A section in the side column (`packages/app/src/components/Rail.tsx`)

Place it after "Series outlook", for the opponent of the team the column advises. It is titled **"{Opponent} habits"** and is folded by default (`<details>`, with the summary line showing the title and "{games} games, {from}–{to}").

Unfolded, it shows three short blocks:
- **Bans they repeat:** phase 1 and phase 2, each a list of champion icon (`ChampIcon`, `ChampName`) plus "6 of 14".
- **Their first pick:** two lists, "Acting first" and "Acting second", each with its own denominator.
- **Game 1, game 2, games 3–5:** a small table with games, the top bans, the top first picks, and new picks as "count of picks".
  - Under it, one plain sentence computed from the numbers, for example "In games 3–5, 9 of 40 picks were champions the player had never picked before". No adjectives, and no claim the numbers do not show.

Further rules:
- **Champions burned in this series:** when a listed champion is already burned, show it dimmed with the existing burned style, and add "burned" in text for screen readers. This answers "what they repeat that they can no longer use".
- **Missing field (old files):** do not render the section.
- **Fewer than 5 games:** show "Too few earlier games to show habits."
- **Keep the existing rules:** the column's width, both themes, icon and names-only modes, the 760 px phone layout, keyboard order, and visible focus.
  - Nothing above the section moves when it is folded.
  - The rail's other sections must not change.

### 2. Tests

- **Render test** (`renderHtml.ts` style), with a fixture that has `tendencies`. Check:
  - the summary line;
  - a "6 of 14" style count;
  - the acting-first and acting-second lists;
  - the three game rows;
  - a burned champion marked;
  - no section without the field;
  - the "Too few" message below 5 games.
- **Interaction test** (jsdom): the section is folded at first and opens on click.
- Extend `boardFixture.ts` without changing what existing tests rely on.
- Break each checked thing once to show the test fails, then restore.

### 3. Look at it

Open the dev build:
- at a wide width and at 390 px;
- in both themes;
- on Cloud9 vs FlyQuest, `#s=2953533&g=5`.

Describe what you saw only if you actually saw it.

## Checks

- `pnpm typecheck`, `pnpm test`, `pnpm lint`, `pnpm check:data`, `pnpm build:site` and `pnpm build:demo` pass.
- WebStorm inspections show no new warnings in the changed files.

## Report

The files changed, the comparison result from section 1, the FlyQuest example, how each test was shown to fail, what you saw in the browser (if you did), and the output of the checks. Do not deploy and do not commit.
