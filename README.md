# Puzzle Pocket

A responsive puzzle arcade with five games: Grid Reference, Circuit Breaker, Echo Heist, Word Exchange and Alibi. No accounts, API keys, tracking or backend. Each game has a new daily puzzle per difficulty (29 a day in total), an archive of previous days and an unlimited random mode.

Most game code and the 2,091 Word Exchange clue/word pairs are embedded in `index.html`. Grid Reference's 3D views live in `grid-reference*.js`, with photographic textures under `textures/` (see `textures/GRID-CREDITS.md`; `scripts/fetch-grid-textures.py` downloads them at deploy time). Three.js r180 is served from `vendor/three/` (MIT licence) so the 3D views also work offline.

## Play locally
Open `index.html` in a modern browser, or use the separate single-file edition. Some phone file-preview applications do not execute JavaScript; use a full browser or host the files. Browser support for local-file storage varies.

## Host on GitHub Pages
Choose **GitHub Actions** under Settings → Pages. The deployment workflow tests the main branch, prepares the photographic textures and publishes the site. You can also run it manually from Actions. On iPhone, open the production site in Safari and choose Share → Add to Home Screen.

### Pull request previews

Open the production URL with `pr-<number>/` appended, for example `/puzzle-pocket/pr-6/`. The deployment summary lists links. The banner identifies the PR and its commit and links back to the live game.

The workflow rebuilds from a clean checkout of main and lists **all open same-repository PRs**, including drafts and stacked branches. A permissionless `pull_request` job signals a refresh on PR changes. The Pages workflow on main accepts successful same-repository notifications via `workflow_run` and ignores the notifying run’s files and artefacts. Pushes to main and manual deployments also refresh previews. A scheduled check every 15 minutes compares open PR numbers and head SHAs with `preview-heads.json` on Pages. This catches missed notifications, including changes to conflicted PRs and closures. Unchanged snapshots skip deployment. GitHub may delay scheduled runs. Closing a PR removes its preview at the next successful deployment. For a stale page, compare the banner with the PR head, then refresh once Pages has updated.

Previews use the PR's HTML and the scripts listed in `scripts/build-previews.py`. They share main's Three.js and textures, skip installation and offline registration, and prefix saved records, progress and preferences with the PR number. Closing a preview leaves those local records on the device. New entry scripts or storage patterns may require changes to the builder and `tests/previews.py`.

Only give trusted contributors branch write access. The workflow runs main's code and reads PR files as static data. It skips forks. All previews share the production browser origin, so separate storage keys prevent accidental collisions but cannot isolate malicious JavaScript.

Any static HTTPS host also works. The optional manifest and service worker are intended to allow installation and offline use after the first successful online load. Keep all files together. If you edit the site and want to force an updated offline cache, increment the cache name in `sw.js`.

## Records and word history
Stored locally in the browser using localStorage; they are not synchronised between devices or origins. If browser storage is unavailable, the site still works in memory for the current visit. Word Exchange prefers completely unseen words before allowing repetitions; it includes POUCH as previously encountered on a fresh installation. Reset history from the Records page.

## Game rules
- Grid Reference: Urban, Hills, Forest or Lunar landscapes on 6×6, 8×8 or 10×10 maps. Match a ground-level view (Classic, Realistic or Photographic) to a white-dot map position and compass bearing. Daily maps have five views, each worth up to 3 points (2 for the right square or 1 if one square away, plus 1 for the right bearing), and share a row of coloured squares. Random maps ask for three correct in a row. After an answer the map shows your guess beside the answer, with the landmarks that tell them apart. Looking left or right helps when stuck (it costs a point on daily maps). Explorer favours views with plenty of landmarks; Surveyor uses eight compass bearings and views with fewer landmarks. No time limit. Dailies before 17 December 2026 keep their original three-in-a-row format and views.
- Circuit Breaker: Quick, Classic and Expert are 4×4, 5×5 and 6×6 spanning-tree circuits. Rotate tiles to restore power without loose ends. Master adds loops and two-channel crossovers, Grandmaster adds two isolated generators with coloured terminals, and Nightmare adds one-way diodes, fixed bridges and linked rotation groups.
- Echo Heist: 4×4, 6×6 or 7×7. Exactly one gem per row and column, with 3×3 scanner clues validated for a unique solution. The full scanner square is tappable; Inspect mode highlights coverage separately.
- Word Exchange: 4, 5 or 6 words; Master and Grandmaster use 2 and 3 wrong letters per row respectively. All starting and target words are five letters; letter inventories are validated. Any two letters may be swapped. Par is computed exactly for each initial board. In unusually complex intermediate positions, the hint may fall back to a valid corrective move rather than an optimal one.
- Alibi: 3, 4 or 5 suspects, each matched to one item in three themed categories, and a crime to solve. Verified evidence is always true. Each suspect gives a first-person alibi; the culprit's alibi is false (two accomplices at Master) and everyone else tells the truth. Complete the six linked deduction grids, then make your accusation; the reveal shows what each culprit claimed and what really happened. Each case has a unique solution that needs the witness rule, no culprit's alibi can be disproved by the verified evidence alone, and at most one alibi is settled by it. Daily cases changed in stages so archive puzzles stay as first published: before 16 December 2026 they use the original third-person statements without those evidence limits, 16 December adds the limits, and alibis with accusations start on 17 December.

Levels have times of 2:30–4:55 (Grid Reference is untimed). Daily and archive puzzles treat the time as a target. In random mode it is a hard limit, except for Alibi and Circuit Breaker Nightmare, where it stays a target. The clock starts with the first move or hint. Reset retries the same puzzle. Daily progress is saved and can be resumed.

## Validation
The original 11 Circuit Breaker, Echo Heist and Word Exchange difficulty levels were generated and solved through browser DOM controls in Chromium at a mobile viewport. A further 150 Word Exchange boards (30 per level) were generated and validated, with no repeats within each run. Echo uniqueness was checked independently for each tested level. Browser storage writes were tested using a mock because this test environment blocks direct file/URL navigation. All five games have since been played extensively on iPhone.
