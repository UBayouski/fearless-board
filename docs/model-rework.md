# Model rework: measure first, then fix, then decide

Brief for Junie, 2026-12-29. Three sections; stop and report after each. The decision to ship is on **2027-01-05** and the freeze is on 2027-01-07. Until section 3 is approved, the shipped data (`packages/app/public/data/`) must not change.

## Why

An independent review found four problems with the pick model:
1. **The Newton step is wrong.** In `trainPickModel` (`packages/shared/src/model.ts`, about lines 185–200), the Hessian is missing the `+ E[x]E[x]ᵀ` term. The correct Hessian of the mean log-likelihood is `−(Σ p·x·xᵀ − (Σ p·x)(Σ p·x)ᵀ)`. Training stops at the 50-iteration cap (`model.json` shows `"iterations":50`), so the weights may not be the maximum.
2. **The shipped model has seen the games it is shown on.** `finalModel` is trained on all data, 2026 included. The site uses it on 2026 boards and in the reveal, so those boards show in-sample forecasts. The published 62.6% comes from `evalModel` (trained before 2026), which is honest, but the boards themselves are not.
3. **Player roles come from all data.** `playerRole` in `packages/pipeline/src/index.ts` (about lines 494–558) is each player's most frequent role over the whole data set, so a forecast in 2025 can use a role learned from 2026.
4. **A simple baseline is nearly as good.** On 2026 games 2 and later, ranking each player's candidates by role popularity alone puts the real pick in the top five about 62.1% of the time, against the model's 62.6%. The 95% interval of the difference (−0.54 to +1.53 points) includes zero.

The goal is a model that is honest on every board and measurably better than that baseline. If it can't be shown better, we keep today's model and say so plainly in the write-up.

## Rules for all sections

- **No new data sources.** No paid API calls; `pnpm data:notes` is not run.
- **Do not commit data.** All candidate outputs go to a folder outside the repository, passed as an argument (for example `pnpm data -- --candidate <path outside the repo>`). Never write them into `packages/app/public/data/`.
- **Deterministic.** The same input gives byte-identical outputs. The bootstrap uses a fixed seed, and that seed is written in the report.
- **Every number in a report says what it is:** the set (2026 games 2 and later, unless stated), the count of picks, the metric, and the interval with its method.

## Section 1: an evaluation harness and today's numbers

1. **One shared evaluation function** in `packages/shared/src/` that, given scorers and a set of pick examples, reports for each scorer:
   - top-1, top-3, top-5 and top-10 hit rates;
   - mean log-likelihood, for scorers that give probabilities;
   - a calibration table in deciles.
2. **Scorers to include:**
   - **the current model**, as `evalModel` is trained today (before 2026-01-01);
   - **role popularity**: candidates ranked by the 45-day role share, falling back to the all-time share, with no player history;
   - **player games played**: the existing games-played ranking;
   - **player recency**: candidates ranked by the model's own `recentGames` feature alone.
3. **A paired bootstrap by series** for "model minus role popularity" in top-5 and top-10: 2,000 resamples of whole series, fixed seed, 95% percentile interval. Report the series count and pick count it covers.
4. **A script** (`pnpm eval:model`, or similar) that runs the harness on the local data and prints a table. It writes nothing into the repository or the shipped data.
5. **Tests:**
   - the harness on a small fixture with known hit rates;
   - the bootstrap gives the same interval twice with the same seed;
   - the role-popularity scorer never reads a pick on or after the series date.
   - Break each one once to show it fails.
6. **Report today's numbers.** They must reproduce the published 62.6% top-5 on 2026 games 2 and later to within 0.1 point. If they don't, stop and report the difference before going on.

Stop and report the table, the bootstrap intervals and the reproduction check.

## Section 2: the fixes, one at a time

Apply each fix on its own, in this order. Report the harness table after each one, so the effect of each fix is visible. Every model in this section trains only on data before the period it is scored on.

1. **Newton Hessian.**
   - Add the missing term. Keep the line search.
   - Add a test on a small fixture where the true maximum is known (or checked by a finite-difference gradient): training converges in well under 50 iterations, and the gradient at the result is below the threshold.
   - Report the iterations and the weights before and after.
2. **Roles as of the series date.**
   - A player's role for a series is their most frequent role in games **before** that series, with the same tie rule as today. Players with no earlier games have no role, as now.
   - The role used by training examples, by `roleContextAsOf` and by the role-popularity baseline must all come from this same function.
   - Test it with a player who changes role.
   - Report how many 2026 picks change role assignment compared with today.
3. **Walk-forward training.**
   - For each calendar month from 2026-01 to the last month in the data, train on all examples before that month and score that month's examples.
   - Pool the scored months into one set and report the harness table on it, plus the bootstrap against role popularity.
   - The weights for each month go in the report.
4. **Candidate features**, at most three, each tested on its own on top of fixes 1 to 3, all computed only from earlier games:
   - **team comfort:** how often anyone on the player's current team picked this champion in the last 90 days;
   - **champion's recent pro presence:** pick-or-ban share in all series in the last 14 days, smoothed like `roleMeta`;
   - **player's recent share:** the champion's share of the player's last 20 games, smoothed.

   Keep a feature only if it improves the walk-forward mean log-likelihood and does not lower top-5. Report each feature's effect, kept or not.

Stop and report:
- the tables after each fix and after each feature;
- the final candidate's walk-forward numbers and bootstrap against role popularity;
- the iterations and weights.

Do not change the shipped data.

## Decision rule (2027-01-05, decided by the user, not by Junie)

**Ship** the candidate only if, on the walk-forward 2026 games 2 and later:
- the bootstrap 95% interval for "candidate minus role popularity" in top-5 is entirely above zero;
- mean log-likelihood is better than today's model;
- the calibration table has no decile with **200 or more predictions** off by more than 5 points. Smaller deciles are reported but not judged. Today's model has 273 predictions in 30–40%, at 33.7% predicted vs 22.7% observed: report whether the candidate narrows that gap.
- Also report top-10 with its bootstrap. Today's model already clears role popularity there (+1.18 points, 95% interval +0.29 to +2.05). The candidate must not lose that.

**Otherwise** keep today's `model.json`, the notes and every published number. Only the Newton fix is then worth keeping in code, behind the same output (see section 3, option B).

## Section 3: ship or keep (only after the user's decision)

**Option A, ship.**
1. **Per-month weights.** `model.json` gains a list of `{ from, weights, mean, sd }`, one entry per training month. The app picks the newest entry whose `from` is on or before the series date. For series before the first entry, it uses the first entry, and the board says so in its existing note line.
   - That makes every 2026 board, the reveal included, an out-of-sample forecast.
   - Keep the old single-weight format readable, so a cached old `model.json` does not break the app.
2. **Rerun `pnpm data`** into the shipped folder.
   - Expected changes: `model.json`, `backtest.json`, and series files only where `roleCounts` changes because of the new roles.
   - Report every changed file group and confirm nothing else changed.
3. **Notes.** The saved notes quote the old model's percentages, so they no longer match the boards.
   - Run the note check against the new facts and report how many pass. Do not regenerate notes.
   - Regeneration is a paid run that only the user can approve.
   - Until then, the app shows a note only where `checkNote` passes on the current facts. Add a test for that.
4. **Update the published numbers** shown in the app footer and the README's model section from the new `backtest.json`, with the walk-forward wording.

**Option B, keep.**
1. Keep the Newton fix and the harness in code.
2. `pnpm data` must write exactly today's output. Section 2 changed the shipped path in two places, and both change it:
   - `index.ts` now passes `playerRolesAsOf(roleObservations, …)` to `roleContextAsOf`, `trainAndEvaluate` and the backtest loop, so `roleCounts` in series files, `model.json` and `backtest.json` would move.
   - The Newton fix changes the trained weights (0.0953 → 0.0975 and so on).
3. Restore the shipped path to today's behaviour: the pipeline uses the all-time `playerRole` map and the old trainer settings when it writes `public/data/`. Keep `playerRolesAsOf`, the fixed Newton step and the features in the harness, `evalModel.ts` and the walk-forward code only. Keep the `classifyRoles2e` move to `roleHistory.ts`; it is a pure extraction.
   - The simplest form: an explicit option on the trainer (for example `{ shipped: true }`) rather than a second copy of the code. Add a test that the shipped trainer reproduces today's weights `[0.0953, 0.0740, 1.1834, 0.3983]` to 4 decimals.
4. Show it by rerunning `pnpm data` with the usual copy-and-compare against a fresh pre-run copy: all 1,143 files identical apart from `generatedAt`.
5. `pnpm eval:model` still prints the section 1 and section 2 numbers unchanged.

## Checks after each section

- `pnpm typecheck`, `pnpm test`, `pnpm lint`, `pnpm check:data`, `pnpm build:site` and `pnpm build:demo` pass.
- WebStorm inspections show no new warnings in the changed files, scoped to the code.

Do not deploy and do not commit.
