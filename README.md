# Puzzle Pocket

A self-contained, responsive puzzle arcade with Circuit Breaker, Echo Heist and Word Exchange. No accounts, libraries, API keys, tracking or backend. The game code and 2,091 clue/word pairs are embedded in `index.html`.

## Play locally
Open `index.html` in a modern browser, or use the separate single-file edition. Some phone file-preview applications do not execute JavaScript; use a full browser or host the files. Browser support for local-file storage varies.

## Host on GitHub Pages
1. Create a GitHub repository (e.g. `puzzle-pocket`).
2. Upload the contents of this ZIP at its root (including `index.html`, `sw.js`, the manifest and the PNG icons).
3. Under Settings → Pages, choose **Deploy from a branch**, select `main` and `/ (root)`, and save.
4. GitHub will show the site URL once deployed. Open it on any browser. On iPhone, open the hosted page in Safari and choose Share → Add to Home Screen.

Any static HTTPS host also works. The optional manifest and service worker are intended to allow installation and offline use after the first successful online load. Keep all files together. If you edit the site and want to force an updated offline cache, increment the cache name in `sw.js`.

## Records and word history
Stored locally in the browser using localStorage; they are not synchronised between devices or origins. If browser storage is unavailable, the site still works in memory for the current visit. Word Exchange prefers completely unseen words before allowing repetitions; it includes POUCH as previously encountered on a fresh installation. Reset history from the Records page.

## Game rules
- Circuit Breaker: 4×4, 5×5 or 6×6 spanning-tree circuit puzzles. Rotate to restore power without loose ends.
- Echo Heist: 4×4, 6×6 or 7×7. Exactly one gem per row and column, with 3×3 scanner clues validated for a unique solution. The full scanner square is tappable; Inspect mode highlights coverage separately.
- Word Exchange: 4, 5 or 6 words; Master and Grandmaster use 2 and 3 wrong letters per row respectively. All starting and target words are five letters; letter inventories are validated. Any two letters may be swapped. Par is computed exactly for each initial board. In unusually complex intermediate positions, the hint may fall back to a valid corrective move rather than an optimal one.

All levels have a time limit of 2:30–4:55. The clock starts with the first move or hint. Reset retries the same puzzle; New puzzle generates another one.

## Validation
All 11 difficulty levels were generated and solved through browser DOM controls in Chromium at a mobile viewport. A further 150 Word Exchange boards (30 per level) were generated and validated, with no repeats within each run. Echo uniqueness was checked independently for each tested level. Browser storage writes were tested using a mock because this test environment blocks direct file/URL navigation. Actual iOS installation and hosted service-worker behaviour have not been tested.
