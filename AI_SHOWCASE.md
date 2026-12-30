# How Fearless Board was built: briefs, Junie, and a review after every run

Fearless Board was built with AI agents inside WebStorm. The first version took five days (20 to 24 November 2026). A second round in December added opponent habits, planning for series not yet played, and a model rework, for more than 50 commits in all. This page describes the workflow that made that safe: nothing an agent produced was accepted until it had been checked.

## The loop

```
write a brief  →  Junie runs it in JetBrains Air  →  review  →  fix the code or the brief  →  commit
```

**1. A written brief per feature.** Each feature started as a Markdown file in [`docs/`](docs/) with the goal, the exact behaviour, the data it may use, and its acceptance checks. There are 22 in the repository, from the first data spike to the model rework. A brief is specific enough to be checked: [`docs/pick-model.md`](docs/pick-model.md) names the four model features, the train and test split, and the calibration table the agent must report.

**2. Junie in JetBrains Air ran the brief.** Junie did the feature work for the data pipeline, the series board, the game view, the pick model, ban leverage, the refactor, the live draft, the series outlook, the written note, the visual pass and the demo build, and in December for the review fixes, opponent habits, forward planning with the prep sheet, the clean-up and the model rework. Long briefs were run in sections, with a stop for review between them.

![An early brief with a section of corrections after review, next to Junie's report on the Lite model](docs/img/workflow-03-early-brief-corrections.png)

_An early brief: the review's findings are written back into the brief as numbered corrections before Junie continues._

**3. Review, every time.** The same list after each run:

- type check, unit tests, lint, both builds;
- WebStorm inspections on the changed files;
- every number the agent reported, recomputed by a separate script;
- a click-through of the real page in a headless browser, with measurements.

New tests also got a break check: the code a test covers is broken on purpose, the test must fail, and the file is restored.

**4. Fix the code or the brief.** When the fault was in the instructions, the brief was corrected, so the next run would not repeat it.

## What the review caught

| Fault | How it was found |
|---|---|
| The first model trainer (gradient ascent with a fixed step) oscillated and gave weights about four times too large | the calibration table the brief required |
| The first ban backtest ran on empty likelihood lists | independent recomputation; the backtest now fails loudly in that case |
| The live draft assumed the blue side always acts first; in 2026 the red side acts first in 243 of 449 drafts | checking the draft order against the data |
| The first demo build crashed in the browser and computed pools that included later games | opening the built page, and comparing all stored plans with computed ones |
| Tests weakened to make a change pass | reading the test diff, not only the test result |

## December: the same loop, on harder questions

**An outside review, then fixes with failing tests first.** Before the second round, the whole project went through an outside review. Its findings became [`docs/fixes-before-submission.md`](docs/fixes-before-submission.md). Junie wrote each test before its fix and showed it failing:

| Fault | What changed |
|---|---|
| The replay opened with the wrong team acting first | the replay now uses the real opener |
| The second-phase ban backtest still counted players who had already picked | removing them raised the result from 27.3% to 51.1% of real bans among the eight suggested |
| The note and the side column rounded the ban gap differently | one shared rule |

**Briefs can be wrong too, and the agent should stop.** The habits brief demanded that two data files stay byte-identical, although both carry a generation timestamp. Junie stopped and reported the conflict instead of guessing; the brief was corrected and the run continued.

**A model rework with the decision rule written first.** [`docs/model-rework.md`](docs/model-rework.md) fixed four ship rules before any experiment ran: the gain over a role-popularity baseline must have a bootstrap interval above zero at top five, log-likelihood must improve, no well-filled calibration bin may be off by more than five points, and the top-ten lead must hold. Junie built the evaluation harness, found a missing term in the trainer's Newton step (it now converges in 7 iterations instead of hitting the 50 cap), moved role labels to earlier games only, added a walk-forward test, and tried three features, keeping two. The candidate looked better (63.2% top five) but failed two rules, so it was not shipped. A check now fails if the shipped weights move.

That result also changed what the write-up claims: the model beats role popularity at top ten (+1.18 points, interval +0.29 to +2.05) and ties it at top five, and the README says both.

## What worked

- **Briefs with acceptance checks.** The agent knows when it is finished, and so does the review.
- **The IDE as a shared source of truth.** WebStorm's inspections on the changed files were part of every review, so warnings a developer would see were never skipped.
- **Numbers recomputed before they are believed.** Several backtests were wrong on first run.
- **Rules set before the experiment.** The model rework could not talk itself into shipping a better-looking number.

## What did not

- An agent asked to "improve the look" produced an accurate but dull page. The redesign needed a mockup agreed first, and was then built directly from it.
- Small text faults (a character replaced by "?") came back several times in agent output and had to be searched for on each review.

## Which model Junie ran on

The test pass in four sections ([`docs/test-pass.md`](docs/test-pass.md)) and the two small briefs after it were run on four models; every December brief then ran on GPT-6.2 Astra, each through the same review.

| Section | Model, effort | Time | Credits | What the review changed |
|---|---|---|---|---|
| 1, render tests | Junie's default model | | | four tests tightened, one case added |
| 2, interaction tests | Junie's default model | | | three of six tests rewritten: the focus tests never ran the code that moves focus |
| 3, site build scripts | GPT-6.2 Astra, High, eco mode | 9 min | 2 | one message fix, which Junie had found and, as the brief required, reported instead of making |
| 4, two review findings | Gemini 4 Carbon, High | 13 min | 1 | none |
| Header switches (icons instead of words) | Grok 4.7 | about 15 min | 1 | one test that would pass with the switches missing |
| Favicon ([`docs/favicon.md`](docs/favicon.md)) | Grok 4.7 | over 15 min | 1 | redrawn on a 16 px grid: at real tab size the columns merged and the outline faded |
| December: review fixes, opponent habits, forward planning (3 sections), clean-up, model rework (3 sections), README and prep sheet | GPT-6.2 Astra, High, eco mode | | 22 of 35 AI credits used in total | habits brief corrected after Junie stopped on it; one data comparison made against an older snapshot, checked again against a separate backup; the model rework's report sent back once for the comparison the decision rule named |

![Junie on GPT-6.2 Astra with section 3 of the test brief: it reports two faults in the site check instead of changing the check](docs/img/workflow-01-astra-section-3.png)

_Junie on GPT-6.2 Astra (High, eco mode) runs section 3 of the test brief, finds two faults in the site check, and reports them instead of changing the check, as the brief requires._

![Junie on Gemini 4 Carbon with section 4: the new test fails on the broken code and passes on the fix](docs/img/workflow-02-carbon-section-4.png)

_Gemini 4 Carbon (High) shows its test fails on the broken code and passes on the fix, then reports the totals._

The difference was judgment more than code: the default model wrote tests that ran and passed but could not fail, while the larger models wrote tests that failed when the code broke, and stopped where the brief said to stop. The sections differ in difficulty and each model ran once, so this is an observation, not a benchmark. The pass also found a real fault: keyboard focus fell to the top of the page after a ban chosen in the search box. It is fixed.

## Tools

WebStorm, JetBrains Air, Junie. Inside Air, Junie ran on its default model, GPT-6.2 Astra, Gemini 4 Carbon and Grok 4.7, using the hackathon's AI Ultimate licence. Training opt-outs were on in Air and Junie; the Gemini calls for the pre-game notes ran on a paid project that does not train on prompts.
