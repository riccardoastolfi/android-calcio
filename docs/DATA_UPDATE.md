# Players Database: Update Protocol

Android Calcio ships the players database inside the app bundle. This document
describes how the database is refreshed and how the "Aggiorna database" button
on the home page works.

## Sources and licenses

The database is built from the same free sources used by the original import:

- Wikipedia (CC BY-SA 4.0): club season pages for the first-team squads
  (players, shirt numbers, positions, nationalities, birth dates and foot when
  listed).
- Wikidata (CC0 1.0): birth dates when a season page does not list them.

**Transfermarkt is not used.** Its terms forbid scraping and do not allow
redistributing the data, and the browser cannot download it directly. Market
values, ratings and attributes remain project estimates (`heuristic-v2`), built
with a Transfermarkt-like value curve from ability and age (see
`src/local/transfers.ts`). No proprietary values are copied.

## Scripts

| Script | What it updates |
| --- | --- |
| `scripts/update-players-data.py` | Serie A 2026/27 dataset (`src/data/serie-a-2026-27`): squads, documented fields, new and departed players, manifest snapshot date and source revisions. Then runs `scripts/recalibrate-serie-a-estimates.mjs` to rebuild estimates and the CSV copies in `data/serie-a-2026-27/`. |
| `scripts/fetch-market-data.py --refresh` | Extended market pool (`src/data/market-2026-27/market.json`): Serie B, Serie C and foreign leagues. `snapshotDate` is set to today. |
| `scripts/recalibrate-serie-a-estimates.mjs` | Ratings, attributes, hidden attributes, squad strength and CSV copies. Keeps existing roles; new players get a role from their first position. |

Run locally:

```bash
python3 scripts/update-players-data.py --dry-run   # show changes only
python3 scripts/update-players-data.py             # refresh Serie A dataset
python3 scripts/fetch-market-data.py --refresh     # refresh other leagues
```

`update-players-data.py` parses the squad section of each club season page
(`{{Fs player}}` templates, Italian `{{Calciatore in rosa}}` templates and
squad wikitables with documented columns) and stops before youth and
loaned-out lists. Players are matched by name: a player already in a club's
squad stays there, a player listed by another club moves, unknown names are
added, and players missing from every squad are removed. Name/nationality
codes follow the FIFA convention already used by the app (for example `NED`,
`POR`, `SUI`, `KVX`).

Guard rails: the script fails (and writes nothing) if a page is missing, if a
squad parses fewer than 11 players, if a club has fewer than 14 players after
the update, or if the update would remove more than 80 or change the total by
more than 120 players. It never takes values or ratings from external sites.

## Automatic schedule

`.github/workflows/update-players-data.yml` runs every Monday at 04:00 UTC and
on manual dispatch (Actions → **update-players-data** → Run workflow). It runs
both refresh scripts, the dataset tests and the build. If all checks pass and
the data changed, it commits `src/data` and `data` to `main` as
`github-actions[bot]`. The site deploy then publishes the new database.

## In-app button and version file

The build (and the dev server) writes `/data/players-version.json`:

```json
{
  "generatedAt": "2027-01-02T10:00:00.000Z",
  "dataset": { "snapshotDate": "2027-01-02" },
  "market": { "snapshotDate": "2026-12-19" }
}
```

The home page shows "Ultimo aggiornamento" with the snapshot dates and the
**Aggiorna database** button (`src/components/seriea/CareerLanding.tsx`,
`src/local/dataVersion.ts`):

1. The button fetches `/data/players-version.json` with `cache: "no-store"`
   (the service worker skips this file).
2. If both dates equal the bundled ones, it shows "Database già aggiornato
   al …".
3. If the online file has a newer date, it updates the service worker, clears
   the app caches and reloads the page, so the browser loads the new build
   with the new database.
4. If the request fails (offline or server down), it shows an error message
   and keeps the bundled database.

Existing saves keep working after an update: player ids that are still in the
database keep their contract, development and stats; unknown ids from removed
players are sanitized when the save is loaded (`normalizeCareerSave`).
