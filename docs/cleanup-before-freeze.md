# Clean-up before the freeze

Brief for Junie, 2026-12-29. Two sections; stop and report after each. The freeze is on 2027-01-07, so nothing here may change behaviour beyond what each item says.

Leave these alone:
- the model and its trainer's maths, `model.json` and the notes text;
- the layout and the default series;
- every feature added by `docs/opponent-tendencies.md` and `docs/forward-planning.md`.

## Section 1: code and text only (no data rerun)

1. **Unused exports.** WebStorm reports "unused global symbol" in `packages/pipeline/src/backtests.ts`, `packages/app/src/csv.ts`, `packages/app/src/route.ts` and `packages/shared/src/types.ts`.
   - Run the inspection on those four files and list each symbol.
   - For each one, either remove the `export`, or remove the symbol if nothing uses it at all. Search the whole workspace, tests and scripts included, before removing anything.
   - Keep any symbol a test or script imports. Say which ones you kept and why.
2. **React duplicate-key warnings in the tests.** The interaction tests print duplicate-key warnings for `c1`, `c3`, `c4` and `c5`.
   - Find the cause. It is most likely a fixture with the same champion twice in one list, or a list keyed by champion id where a champion can repeat.
   - If the cause is the fixture, fix the fixture. If a component can really show the same champion twice in one list, give that list a key that cannot repeat (for example, id plus position) and add a test that fails while the warning is present.
   - After the fix, `pnpm test` prints no duplicate-key warnings.
3. **LICENSE line 3** reads `Copyright (c) 2026 Fearless Board Uladzislau Bayouski`. Change it to `Copyright (c) 2026 Uladzislau Bayouski`. Change nothing else in the file.
4. **Checks:** `pnpm typecheck`, `pnpm test`, `pnpm lint`, `pnpm check:data`, `pnpm build:site` and `pnpm build:demo`. Also run WebStorm inspections on the changed files, scoped to the code (`packages/app/public/data` is excluded).

Stop and report:
- each symbol removed, un-exported or kept;
- the cause of the duplicate keys and the fix;
- the output of the checks.

## Section 2: two pipeline fixes (with a data rerun)

1. **Trailing spaces in player names.** In the manifest, three players have a trailing space: `21565` "Loki ", `22779` "Ganks " and `28728` "Quantum ". It shows on screen as "for Loki , takes it from…".
   - Trim player and team names where the pipeline first reads them, so every output file gets the trimmed name.
   - Add a pipeline or shared test that fails with an untrimmed name.
2. **Series lookup by start time.** `packages/pipeline/src/model.ts:193` finds a series with `drafts.find(d => d.scheduledStart === example.seriesDate)`. Two series that start at the same time would pick up the wrong one.
   - First, count how many pairs of series in the data share a `scheduledStart`, and report the number.
   - Then carry the series id on each example and look the series up by id. Add a test with two series at the same start time.
3. **Rerun and compare.** Back up `packages/app/public/data/` outside the repository, run `pnpm data`, then compare every file with the backup:
   - In `manifest.json`, `backtest.json` and the series files, ignore the top-level `generatedAt`. The only other allowed change is the three names, wherever a player name appears: the manifest, the series files (picks, lineups, `playerNames`) and `picks.json`, if it holds names.
   - `model.json`, `tendencies.json`, `series-index.json` and every note must be byte-identical. If step 2 found no shared start times, `backtest.json` must also be identical apart from `generatedAt`.
   - If step 2 found shared start times and the model or backtest numbers change, stop. Restore the backup and report the old and new numbers. Do not keep that data.
   - If anything else differs, stop, restore the backup and report which files and fields differ.
4. **Notes still pass.** Rebuild the facts for every saved note and run `checkNote` on all 1,402, as in the earlier audit. All must still pass with the trimmed names. If any fails, restore the backup, stop and report which ones.
5. **Checks:** the same checks as section 1, plus the WebStorm inspections.

Stop and report:
- the count of shared start times;
- the data comparison (files and fields that changed);
- the `checkNote` result;
- how each new test was shown to fail;
- the output of the checks.

Do not deploy and do not commit.
