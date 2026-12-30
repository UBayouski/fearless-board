# Prep sheet layout: a one-page sheet a coach can act on

Brief for Junie, 2026-12-29. Three sections; stop and report after each.

## Why

The prep sheet today is six blocks of plain text in a two-column grid. It opens only on planned series,
so the boards visitors see first (real series, such as Cloud9 Kia against FlyQuest, game 5) have no sheet.
It shows only the opponent's forecasts. It doesn't show which habit champions are already burned. It also
names one opponent player next to a percentage that is really the whole team's chance.

This brief rebuilds the sheet as one printed page:
- what to do first;
- both teams lane by lane;
- how the opponent drafts as the series goes on;
- what is burned;
- a draft plan to fill in by hand.

It also fixes the player attribution in the side column and one README sentence.

## Reference

The agreed design is a static mockup kept outside this repository, because it holds the picks of one
series:
- `D:\Projects\Cloud9\hackathon\cloud9\package\fearless-board\media\mockups\prep-sheet-mockup-v2.html`
  (fonts in `fonts/` next to it);
- `prep-sheet-mockup-v2-letter.png` and `prep-sheet-mockup-v2-a4.png`: the same page printed through
  Chrome at Letter and A4 with 10 mm margins.

It shows Cloud9 Kia against FlyQuest, game 5 (`#s=2953533&g=5`), with advice for Cloud9 Kia. The values
in it are hand-copied from the live board. Where this document and the mockup disagree, this document
wins; say so in the report. `prep-sheet-mockup-v1.*` in the same folder is superseded.

Do not copy the mockup, its images or its data into this repository.

## Decisions already made (do not reopen them)

- **Available on every board, in planning view only.** The "Prep sheet" button shows on real and planned
  series, and only when `view === 'planning'`. It is not shown during practice (`draft`) or reveal. Today
  it shows during planned practice too; that goes.
- **Never shows the future.** A sheet for game N uses only:
  - the plan for game N;
  - games before N: their picks and winners;
  - the series' own tendencies, which already count only earlier series.

  It never shows the result of game N, later games, or how many games the series had.
- **Paper-white in both themes.** The sheet is a document to print. The paper has its own light colours
  and `color-scheme: light`. The Print, Copy and Close buttons sit outside the paper and follow the app
  theme.
- **Ember means burned, here too.** The ban and deny marks are small text tags, `B`, `D` and `B D`, not a
  colour. The sheet must read the same in black and white.
- **No images.** The existing test that finds no `img` in `.prep-sheet` stays.
- **No change** to the model, `model.json`, the notes or note generation (`packages/shared/src/note.ts`
  stays as it is), the leverage math, the tendencies, the data files or the default series.

## Section 1: content and text (no visual change yet)

### 1. Structured content in `prepSheetBlocks.ts`

Replace the string blocks with a structured `PrepSheetContent` that both the page and the copied text are
built from. Keep the function pure and keep it in the same file (rename the file to `prepSheetContent.ts`
if that reads better; update imports). The content has:

- **`header`**:
  - title `Game {n} prep: {teamA} vs {teamB}`;
  - match details;
  - score before this game;
  - this team's side;
  - the advised team;
  - the data date;
  - the burned count (`plan.burned.size`).

  Details by kind of series:
  - **Match details:** use the scoreboard's own details line. Move the code that builds `details` in
    `Scoreboard` (`Header.tsx`) into a small exported helper, and use it in both places.
  - **Real series:**
    - the score counts winners of games before N;
    - the side comes from game N's `sides`;
    - the data date is `draft.scheduledStart` as `YYYY-MM-DD`, labelled "data before".
  - **Planned series:** no score, no side (planned sides are a default, `planning.ts`), and the data
    date is `plannedAsOf`, labelled "data up to", as the board already shows.
- **`bans`**: from `selectBanAdvice`. Each row has:
  - the champion;
  - the gap in points (`banGapPoints`);
  - the opponent team's chance (`threatFromOpponent`);
  - the advised team's chance (`threatFromOwn`);
  - the opponent player most likely to take it (see 3).
- **`denial`**: from `selectDenialAdvice`. Each row has:
  - the champion;
  - the own player and their chance (`ownProbability`);
  - the opponent team's chance (`threatFromOpponent`);
  - the opponent player most likely to take it.
- **`lanes`**: for each role, the advised team's player and the opponent's player. The advised team is
  always first. Each player has:
  - name, and the substitute and limited-history flags (as in `Lanes.tsx`: `substitute`,
    `priorGames < 20`);
  - `left` (`pool.credible.length`) and the burned share. The burned share must be the same number the
    board shows; reuse the same calculation, do not write a second one;
  - the five likeliest picks (`PLANNING_PICKS`). Each pick has its chance, `onBanList`, `onDenyList`,
    and `newToPlayer`. `newToPlayer` uses the same rule as the dashed tile in `Lanes.tsx` (`playedSet`);
    move `playedSet` to a shared helper and use it in both places.
- **`habits`**: the opponent's `TeamTendencies`, with every champion marked burned or not
  (`plan.burned`). States:
  - no tendencies: "No earlier team habits are available.";
  - fewer than 5 games: "Too few earlier games to show habits.", the same rule and words as the side
    column;
  - a by-game bucket with 0 games: "No earlier games {label}." in place of its row, for example
    "No earlier games 3–5.".
- **`burned`**: one entry per game before N:
  - its number;
  - its winner (real series only; planned games have none);
  - each team's five picks in role order. Use `picksByTeamInRoleOrder` (`gamePicks.ts`), not raw
    `game.picks` order.

  With no earlier games, the entry is the single line "No champions burned yet.".
- **`footer`**:
  - **Real series:** `Illustration: forecasts use player history before {date} with a model fitted on all games. Habits: series that started earlier.`
  - **Planned series:** `Forecasts and habits use data up to {date}.`

### 2. Copied text

"Copy as text" writes plain text built from the same content, with the marks spelled out in words
(`burned`, `ban list`, `deny list`, `never picked by this player before`). Format, with the game 5 values
as the example:

```
Game 5 prep: Cloud9 Kia vs FlyQuest
LCS Split 2 2026, playoffs · series 2–2 · Cloud9 Kia red side · advice for Cloud9 Kia · data before 2026-05-23
40 champions burned in games 1–4

Bans to consider for Cloud9 Kia
Jhin +7 points: FlyQuest 31% (Massu) vs Cloud9 Kia 24%

Picks that also deny
Gnar: Thanatos 46%, denies FlyQuest 38% (Gakgos)

Lane by lane
Top
Cloud9 Kia, Thanatos: 10 left, 70% of usual picks burned. Gnar 46% (deny list), Ornn 12%, Jax 5% (never picked by this player before), Gwen 4%, Varus 3%
FlyQuest, Gakgos: 7 left, 74% of usual picks burned. Gnar 38% (deny list), Ornn 14%, Jax 8%, Anivia 5%, Aatrox 3%

FlyQuest habits
33 games, 2026-01-25–2026-05-17
Game 1 (12 games): bans Varus 5 of 12, Nautilus 5 of 12 (burned), Xin Zhao 4 of 12 (burned); first picks …; new picks 13 of 60
Phase 1 bans (33 games): Jarvan IV 11 of 33 (burned), Varus 10 of 33, …
First pick when acting first (17 games): …
First pick when acting second (16 games): …

Burned so far
Game 1, won by Cloud9 Kia: Cloud9 Kia: Sion, Lee Sin, Cassiopeia, Corki, Nami; FlyQuest: Rumble, Xin Zhao, Viktor, Lucian, Milio

Illustration: forecasts use player history before 2026-05-23 with a model fitted on all games. Habits: series that started earlier.
```

Notes on the format:
- `B D` champions get `(ban list, deny list)`.
- The habits date line comes from `gamesWithDateRangeText`, so it matches the side column.
- The draft plan is for paper only and is not in the text.
- Planned series leave out the score, side and winner parts.

When the clipboard is refused, the fallback selects a hidden `<pre>` that holds this same text, not the
rendered tables. Select that element, keep the status message "Prep sheet selected. Copy it with your
keyboard.", and give the `<pre>` the existing screen-reader class `.sr` (`board.css`) so it's not visible.

### 3. The opponent player named with a team chance

`opponentHits` is in role order, not sorted by chance (`threat()` in `packages/shared/src/model.ts`). So
`opponentHits[0]` is the first player in role order with at least 5%, not the likeliest one. Add an app
helper, for example `likeliestHit(hits)` in `railAdvice.ts`, that returns the hit with the highest
probability, with ties going to the earlier role. Use it in the prep sheet and in the side column
(`Rail.tsx`, both rows). Do not change `threat()` or `note.ts`.

Side column wording, so the team chance is labelled as the team's:
- **Bans:** `{opponent team} {pct} ({player}), your side {pct}`. Keep the `+{gap}` cell as it is.
- **Denial:** `for {own player}, denies {opponent team} {pct} ({player})`.

### 4. Tests (`planning.test.tsx` and a new `prepSheetContent.test.ts`)

- Content for a real series at game 3:
  - two earlier games, with their winners and the score from those games only;
  - game 3's winner and any later game never appear in the content or the text.
- Planned series: no score, no side, no winner, the footer for planned series.
- `likeliestHit` picks the higher probability when it is not first in role order, and the side column and
  the sheet both show that player.
- `newToPlayer`, `onBanList` and `onDenyList` are set from the fixture, and the text spells them out.
- Habits:
  - a burned champion is marked burned;
  - fewer than 5 games gives the short message;
  - an empty late bucket gives its message.
- Burned picks are listed in role order.
- The clipboard fallback selects the plain text, not the tables.
- Update the existing prep sheet assertions to the new format, keeping what each one checks:
  - the habits line;
  - the ban row with its gap;
  - the phase 1 bans with counts;
  - the opponent player line.
- Break check: in the report, name one assertion you broke on purpose by changing the code. Say that it
  failed, and that you restored the code.

Stop and report: files changed, the copied text for the game 5 fixture or a fixture like it, test counts.

## Section 2: the page

### 1. Layout (`PrepSheet.tsx`, `PrepSheet.css`)

Build the page from the content in the mockup's order and style:
1. **Header:**
   - title in the display face;
   - the details line in muted text with bold values;
   - on the right, the burned count large in ember, with "champions burned in games 1–{n−1}" under it.
   - In game 1 it reads "0" with "no champions burned yet"; or leave the count out; pick one and say which.
   - A 2px rule in the ink colour under the header.
2. **"Act on this" box**, with a 1.5px ink border and no fill, in two columns:
   - **Bans to consider** ("{opponent} wants it more than you do"): champion, gap as "+7 pts" in the
     display face, "**FlyQuest 31%** (Massu) vs Cloud9 Kia 24%".
   - **Picks that also deny** ("take it, and {opponent} loses it"): champion, "**Thanatos 46%** · denies
     FlyQuest 38% (Gakgos)".
   - Empty states use the side column's words.
3. **Lane by lane** ("five likeliest picks from what each player has not burned"):
   - a table with a role column, the advised team, a thin divider, then the opponent, with team names and
     side dots as headers;
   - each player row: name; "N left · X% of usual picks burned" on the right; a 2.5px ember line for the
     burned share; five picks in a 5-column grid, each with the name, the % in bold, a `*` after the name
     when new to the player, and the `B` / `D` / `B D` tag after the %;
   - the likeliest pick's name in bold;
   - flags after the player name as small text: "substitute", "limited history".
   - One legend line under the table: "B ban list · D deny list · * never picked by this player before ·
     left: own past picks not yet burned · line under each player: share of usual picks burned".
4. **How {opponent} drafts as the series goes on**:
   - games and dates, with "struck through: burned in this series";
   - the by-game table first (most banned, most common first pick, picks new to the player). Each count
     is shown without "of N", because the row label gives the games;
   - the games 3–5 row on a light tint with a 3px ink bar on its left;
   - when every first pick in a row is burned, add "· **all burned**";
   - then three short lines:
     - phase 1 bans;
     - phase 2 bans;
     - first pick going first and going second.
     Unburned champions are bold with their count; burned ones are struck through. When all five first
     picks in a split are burned, say "all five usual picks burned"; when some are, list the unburned
     ones and say "other N burned".
5. **Burned so far** ("bold: the team that won the game"): a table of games by team, the winner's cell in
   bold. On planned series the note reads "games recorded in practice" and nothing is bold.
6. **Draft plan**:
   - the heading line carries "{team} picks ☐ first ☐ second · the first team takes pick 1, then two each
     in turn; the second team takes the last pick";
   - a grid: a row for each team, columns grouped as bans 1–3, picks 1–3, bans 4–5, picks 4–5, with
     empty boxes about 26px tall;
   - under it, one ruled line labelled "If they take a priority pick first:".
7. **Footer:** the site address on the left and the footer note on the right, in small muted text, on one
   line where it fits.

### 2. Type, size and print

- Use the app's bundled fonts and tokens. Text is 10.5px or larger, except the legend, footer and tags
  (9–9.5px; tags 7.5px).
- **No fixed page size.** The paper is fluid, up to 718px of content (the A4 width inside 10 mm margins).
  On screen, show it as a white sheet with about 38px of padding, centred on a dimmed backdrop, and
  scrollable when the window is short.
- Print:
  - `@page { margin: 10mm }`;
  - only the paper prints (no controls, no backdrop, no app);
  - no paper padding;
  - `print-color-adjust: exact` on the tint and the ember lines.

  The game 5 sheet must fit one page at Letter and at A4. The mockup's sizes and spacing do; keep them.
- Long names wrap inside their cell. No ellipsis, no clipping.
- Narrow screens (under 720px): the act box and the lane table stack to one column, with the opponent
  under the advised team in each role.
- The paper keeps its light colours in dark theme. The controls bar is outside the paper and uses the
  app tokens.
- Keyboard: focus moves to the sheet when it opens, Escape closes it, and focus returns to the "Prep
  sheet" button.

### 3. Availability (`SeriesBoard.tsx`)

- Render the button inside the `view === 'planning'` block, for real and planned series.
- Open `PrepSheet` with:
  - `asOf`: `plannedAsOf` on planned series, `draft.scheduledStart` on real ones;
  - `tendencies`: `planned ? plannedTendencies : draft.tendencies ?? {}`, the same choice the side column
    makes;
  - the plan for this game (`plan`, not `usedPlan`; the sheet is never open during practice);
  - the side column's current team (`railTeam`).
- Close the sheet when the view or the game changes.

### 4. Tests

- The button shows in planning view on a real series and on a planned series. It does not show in draft
  view or after reveal.
- The sheet renders on a real series with that series' tendencies.
- No `img` in `.prep-sheet`.
- Escape closes the sheet and focus returns to the button.
- The paper element carries the light-scheme class or attribute in dark theme.
- Break check as in section 1.

Stop and report: files changed, test counts, and one screenshot of the game 5 sheet on screen if you can
take one.

## Section 3: README

- Line 23: "counts only series that ended before the one on screen" → "counts only series that started
  before the one on screen". The code compares `scheduledStart` (`tendencies.ts`).
- Line 27 (Prep sheet): say it opens from any board in planning view. Describe its parts in one sentence:
  - bans and denial picks first;
  - both teams lane by lane, with burned share and never-played picks;
  - how the opponent drafts in games 1, 2 and 3–5, with burned champions struck through;
  - burned champions by game;
  - a draft plan to fill in.

  Keep "printable one-page sheet" and the "Copy as text" sentence.
- Do not change any number in the README.

Stop and report: the two changed paragraphs.

## Checks for every section

`pnpm typecheck`, `pnpm test`, `pnpm lint`, `pnpm check:data`, `pnpm build:site`. Report each result.
