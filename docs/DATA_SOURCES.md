# Serie A 2026/27 Dataset: Sources and Licenses

This document records where the bundled Serie A 2026/27 dataset comes from, which license applies to each source, what was taken from each source and which values are estimates. The procedure to refresh the database from these sources (automatic schedule and in-app **Aggiorna database** button) is described in [DATA_UPDATE.md](DATA_UPDATE.md).

## Snapshot

| Item | Value |
| --- | --- |
| Dataset id | `serie-a-2026-27` |
| Competition | Serie A (Italy), 20 clubs |
| Season | 2026/27 |
| Snapshot / retrieval date | 2026-12-18 |
| Managers | as of 2026-12-17 (from the cited league page revision) |
| Players | 577 first-team players |
| Sources | 44 (43 Wikipedia pages + Wikidata) |
| Machine-readable manifest | `src/data/serie-a-2026-27/manifest.json` |
| JSON files | `src/data/serie-a-2026-27/clubs.json`, `players.json` |
| CSV files | `data/serie-a-2026-27/clubs.csv`, `players.csv` |

Each source entry in the manifest has its URL, retrieval date, license and, for Wikipedia pages, the exact revision id and timestamp used.

## Licenses and attribution

| License | Used for | Requirements |
| --- | --- | --- |
| CC BY-SA 4.0 (`CC-BY-SA-4.0`) | Text and tables from Wikipedia (English and Italian) | Attribution + share-alike |
| CC0 1.0 (`CC0-1.0`) | Wikidata statements (birth dates, missing dates) | No attribution required |

The compiled dataset is distributed under **CC BY-SA 4.0**, because it incorporates CC BY-SA Wikipedia content.

Required attribution string (also stored in `manifest.datasetLicense.attribution`):

> Wikipedia contributors (CC BY-SA 4.0) and Wikidata contributors (CC0 1.0)

License URLs:

- https://creativecommons.org/licenses/by-sa/4.0/
- https://creativecommons.org/publicdomain/zero/1.0/

No data was taken from starting11.com or other sites whose terms do not clearly allow redistribution: its terms point to a third-party data provider without a redistribution license. No scraping of unauthorized sources was done. Wikipedia and Wikidata were queried through their public MediaWiki APIs.

## Sources used

Full metadata (URLs, timestamps, `usedFor`) is in `manifest.json`. Revision ids below identify the exact Wikipedia revision.

### Competition pages (3)

| Source id | Page | Lang | Revision | License |
| --- | --- | --- | --- | --- |
| `wikipedia-serie-a-2026-27` | 2026–27 Serie A | en | 1392096807 | CC-BY-SA-4.0 |
| `wikipedia-serie-a-2025-26` | 2025–26 Serie A | en | 1391306280 | CC-BY-SA-4.0 |
| `wikipedia-serie-b-2025-26` | 2025–26 Serie B | en | 1391306276 | CC-BY-SA-4.0 |

Used for: 20 participating clubs, stadium capacities for 2026/27, current managers, final 2025/26 Serie A table, 2025/26 Serie B promotion results (Venezia 1st, Frosinone 2nd, Monza promoted via play-offs).

### Club season pages (20)

| Source id | Page | Lang | Revision | License |
| --- | --- | --- | --- | --- |
| `wikipedia-en-atalanta-2026-27` | 2026–27 Atalanta BC season | en | 1392152013 | CC-BY-SA-4.0 |
| `wikipedia-en-bologna-2026-27` | 2026–27 Bologna FC 1909 season | en | 1389096176 | CC-BY-SA-4.0 |
| `wikipedia-it-cagliari-2026-2027` | Cagliari Calcio 2026-2027 | it | 153801589 | CC-BY-SA-4.0 |
| `wikipedia-en-como-2026-27` | 2026–27 Como 1907 season | en | 1391328933 | CC-BY-SA-4.0 |
| `wikipedia-en-fiorentina-2026-27` | 2026–27 ACF Fiorentina season | en | 1391974699 | CC-BY-SA-4.0 |
| `wikipedia-it-frosinone-2026-2027` | Frosinone Calcio 2026-2027 | it | 153830011 | CC-BY-SA-4.0 |
| `wikipedia-en-genoa-2026-27` | 2026–27 Genoa CFC season | en | 1388524174 | CC-BY-SA-4.0 |
| `wikipedia-en-inter-2026-27` | 2026–27 Inter Milan season | en | 1391971758 | CC-BY-SA-4.0 |
| `wikipedia-en-juventus-2026-27` | 2026–27 Juventus FC season | en | 1391972163 | CC-BY-SA-4.0 |
| `wikipedia-en-lazio-2026-27` | 2026–27 SS Lazio season | en | 1391971678 | CC-BY-SA-4.0 |
| `wikipedia-it-lecce-2026-2027` | Unione Sportiva Lecce 2026-2027 | it | 153796713 | CC-BY-SA-4.0 |
| `wikipedia-en-milan-2026-27` | 2026–27 AC Milan season | en | 1391972464 | CC-BY-SA-4.0 |
| `wikipedia-en-monza-2026-27` | 2026–27 AC Monza season | en | 1391542264 | CC-BY-SA-4.0 |
| `wikipedia-en-napoli-2026-27` | 2026–27 SSC Napoli season | en | 1392038769 | CC-BY-SA-4.0 |
| `wikipedia-it-parma-2026-2027` | Parma Calcio 1913 2026-2027 | it | 153824409 | CC-BY-SA-4.0 |
| `wikipedia-en-roma-2026-27` | 2026–27 AS Roma season | en | 1391972228 | CC-BY-SA-4.0 |
| `wikipedia-it-sassuolo-2026-2027` | Unione Sportiva Sassuolo Calcio 2026-2027 | it | 153796705 | CC-BY-SA-4.0 |
| `wikipedia-it-torino-2026-2027` | Torino Football Club 2026-2027 | it | 153814578 | CC-BY-SA-4.0 |
| `wikipedia-it-udinese-2026-2027` | Udinese Calcio 2026-2027 | it | 153791815 | CC-BY-SA-4.0 |
| `wikipedia-en-venezia-2026-27` | 2026–27 Venezia FC season | en | 1388524131 | CC-BY-SA-4.0 |

Used for: first-team squad list, shirt numbers, positions, nationalities, birth dates and foot when listed.

- English season pages (13 clubs) use squad tables or `{{Fs player}}` templates.
- Italian season pages (Cagliari, Frosinone, Lecce, Parma, Sassuolo, Torino, Udinese) use `{{Calciatore in rosa}}` templates.

### Club pages (20)

| Source id | Page | Lang | Revision | License |
| --- | --- | --- | --- | --- |
| `wikipedia-en-club-atalanta` | Atalanta BC | en | 1387956554 | CC-BY-SA-4.0 |
| `wikipedia-en-club-bologna` | Bologna FC 1909 | en | 1389254001 | CC-BY-SA-4.0 |
| `wikipedia-en-club-cagliari` | Cagliari Calcio | en | 1391853254 | CC-BY-SA-4.0 |
| `wikipedia-en-club-como` | Como 1907 | en | 1390056873 | CC-BY-SA-4.0 |
| `wikipedia-en-club-fiorentina` | ACF Fiorentina | en | 1390299451 | CC-BY-SA-4.0 |
| `wikipedia-en-club-frosinone` | Frosinone Calcio | en | 1387971662 | CC-BY-SA-4.0 |
| `wikipedia-en-club-genoa` | Genoa CFC | en | 1390644642 | CC-BY-SA-4.0 |
| `wikipedia-en-club-inter` | Inter Milan | en | 1391352744 | CC-BY-SA-4.0 |
| `wikipedia-en-club-juventus` | Juventus FC | en | 1392111399 | CC-BY-SA-4.0 |
| `wikipedia-en-club-lazio` | SS Lazio | en | 1391539484 | CC-BY-SA-4.0 |
| `wikipedia-en-club-lecce` | US Lecce | en | 1392017595 | CC-BY-SA-4.0 |
| `wikipedia-en-club-milan` | AC Milan | en | 1392100804 | CC-BY-SA-4.0 |
| `wikipedia-en-club-monza` | AC Monza | en | 1389856836 | CC-BY-SA-4.0 |
| `wikipedia-en-club-napoli` | SSC Napoli | en | 1388858204 | CC-BY-SA-4.0 |
| `wikipedia-en-club-parma` | Parma Calcio 1913 | en | 1390583929 | CC-BY-SA-4.0 |
| `wikipedia-en-club-roma` | AS Roma | en | 1391527184 | CC-BY-SA-4.0 |
| `wikipedia-en-club-sassuolo` | US Sassuolo Calcio | en | 1387972292 | CC-BY-SA-4.0 |
| `wikipedia-en-club-torino` | Torino FC | en | 1391389282 | CC-BY-SA-4.0 |
| `wikipedia-en-club-udinese` | Udinese Calcio | en | 1392107134 | CC-BY-SA-4.0 |
| `wikipedia-en-club-venezia` | Venezia FC | en | 1388100499 | CC-BY-SA-4.0 |

Used for: official name, abbreviation, city, region, stadium, founding year, club colours.

### Wikidata (1)

| Source id | Page | License |
| --- | --- | --- |
| `wikidata` | Wikidata (`www.wikidata.org`) | CC0-1.0 |

Used for: birth dates (`P569`) for players whose season-page squad list has no date, and confirmation of dates for players linked by QID.

## Documented data summary

- 20 clubs with name, official name, 3-letter abbreviation, country, city, region, stadium, capacity, founding year, colours, manager, league, season and previous-season result.
- 577 players with name, nationality, positions, position group, shirt number where listed, birth date where available, foot where listed.
- 25 players have `birthDate: null`: neither their season page nor a Wikidata item provided a full date.
- 2 players have `shirtNumber: null`: Riccardo Sottil (Fiorentina) and Mohamed Farès (Lazio).
- 553 players have `foot: null`: squad sources rarely list preferred foot.
- 384 players have only a broad position (`DEF`, `MID`, `FWD` or `GK`) documented; 193 have at least one specific position code. Specific vs broad depends on the source format.

## Estimates (`heuristic-v2`)

All values under `estimated` are deterministic project estimates. They are not official ratings and no external rating provider (for example Transfermarkt) was used, copied or scraped.

The estimates are rebuilt by `node scripts/recalibrate-serie-a-estimates.mjs`, which updates the JSON files and the CSV copies together.

- **Seed / hash**: FNV-1a of the player id and a purpose string (for example `ability-v2`, `potential-v2`, `attributes-v2`), so regenerating the same player id gives the same values.
- **Role**: if `documented.positions` contains specific role codes, the first specific code becomes `role` and the remaining distinct codes become `alternateRoles`. If only a broad group is documented:
  - `GK` → `GK` (100%).
  - `DEF` → `CB` 48%, `RB` 20%, `LB` 20%, `RWB` 6%, `LWB` 6%.
  - `MID` → `CM` 36%, `DM` 24%, `AM` 20%, `RM` 10%, `LM` 10%.
  - `FWD` → `ST` 56%, `RW` 22%, `LW` 22%.
- **Current ability (1–20)**: two layers.
  - Curated rating for 573 of 577 Serie A players (the notable players of every club), set by the project from public career status at the snapshot (starter or backup, role, age, level shown at the club).
  - Deterministic fallback for the other players: club tier (`6.5 + reputation × 0.32`) + age adjustment + small noise, clamped to 6–17. Age adjustment: −2.0 (≤19), −1.3 (≤21), −0.7 (≤23), 0.0 (≤26), +0.2 (≤29), −0.2 (≤32), −0.9 (≤34), −1.8 (35+). Age is computed at the snapshot date; unknown birth dates use 25.
- **Visible attributes (1–20)**: derived from `currentAbility` with the engine role weights (`ROLE_WEIGHTS`), age effects (pace/acceleration/stamina/agility drop from age 30) and a clear split: goalkeeper attributes are 1–6 for outfield roles, and goalkeeper roles have reduced outfield attributes.
- **Hidden attributes (1–20)**: professionalism, consistency, ambition, adaptability, injury proneness and pressure handling keep the original deterministic draw (8–16; injury proneness 5–15). Potential = current ability + age-based bonus (4–6 for ≤20, 2–4 for ≤23, 0–2 for ≤27, 0 above), capped at 20.
- **Club `squadStrength`**: mean of the squad's `currentAbility`, rounded to one decimal.
- **Club `reputation`**: hand-set tier value 1–20 used as game context, not a sourced fact.

### Extended market pool (`heuristic-market-v2`)

- **Club `reputation`**: curated project tiers for the notable clubs of the top leagues (for example 19 for Manchester City, Liverpool, Real Madrid, Barcelona, Bayern Munich and Paris Saint-Germain; 13 for smaller top-flight clubs), plus a deterministic fallback inside the league range for all other clubs (Serie C 5–9, Serie B 9–13, Eredivisie/Primeira 12–14, top leagues 11–14). The `previousPosition` field in the compact market pool is a placeholder (10 for many clubs), so it is not used for reputation.
- **Current ability (1–20)**: league base (Serie C 4.8, Serie B 7.0, Eredivisie 9.0, Primeira Liga 9.2, Ligue 1 9.9, Bundesliga 10.2, La Liga 10.3, Premier League 10.6) + club reputation compared to the league average + age curve + deterministic talent spread (0–3) + star bonus (+3 for 0–6% of the squad, only at high-reputation clubs), clamped to 4–19.
- **Attributes and potential**: same role-based attribute builder as the Serie A estimates; potential bonus by age (up to +4–7 for teenagers).

### Market values and wages

- **Market value** (`estimateMarketValue` in `src/local/transfers.ts`): Transfermarkt-like curve made of `30,000 × 1.65^(ability−1)` × age factor × role factor × potential premium (young players only, up to +20%). Age factor runs from 1.35 (20 or younger) to 12% (over 35). Role factor: strikers 1.2, wingers/attacking midfielders 1.1, centre-backs 0.9, full-backs 0.95, goalkeepers 0.75, others around 1. Values are rounded to realistic steps (25k, 100k, 500k) with a €50k floor.
- **Weekly wage**: market value / 380, rounded to €100 and at least €500.
- These values and wages are project estimates, not figures copied from any market-value website.

Known limitation: individual ratings and values remain deterministic estimates. Public market-value sites (for example Transfermarkt) publish proprietary community estimates, not open data, so their figures are not used.

## Known data notes and decisions

- **Stadium capacities** come from the `2026–27 Serie A` page; club pages sometimes list different numbers. The league page was chosen as the single consistent source.
- **Managers** are as of 2026-12-17, taken from the `2026–27 Serie A` revision cited above.
- **Serie A 2026/27 participants** and previous-season positions come from the 2025/26 Serie A and Serie B final tables. Promoted teams: Venezia (1st), Frosinone (2nd), Monza (3rd, via play-offs).
- **Sassuolo duplicate shirt 15**: the source lists shirt 15 for both Duje Ćaleta-Car and Edoardo Pieragnolo. Both are kept as documented and the importer emits a `duplicate-shirt-number` warning.
- **Two Juventus youth players** (Filippo Pagnucco, Stefano Turco) were omitted because no position was documented for them.
- **Incomplete birth dates** from sources (for example a year-only value) are not accepted; a player gets a full date only when a source gives day, month and year, otherwise `null`.
- **Nationality codes** are normalized to FIFA-style three-letter codes (for example `CHE` → `SUI`, `HRV` → `CRO`, `NLD` → `NED`, `PRT` → `POR`, `URY` → `URU`, `KOS` → `KVX`).
- **Positions**: source codes were normalized to the schema (`P` → `GK`, `D`/`DF` → `DEF`, `C`/`MF` → `MID`, `A`/`FW` → `FWD`, `CF`/`SS` → `ST`, and so on). Broad-only players keep broad `documented.positions`; their concrete role is always in `estimated.role`.

## Reproducing and checking the data

The generated files are checked into the repository, so no network access is needed to use them. To verify the bundled dataset locally:

```bash
npx tsc --noEmit -p tsconfig.json
npx vitest run src/data
```

`src/data/import.test.ts` checks, among other things, that `players.csv`/`clubs.csv` and the bundled JSON produce an identical dataset and that the only warning is the Sassuolo duplicate shirt number. To refresh the data for a later snapshot, fetch the new Wikipedia revisions, update `manifest.json` (snapshot date, revision ids/timestamps, notes) and regenerate the JSON/CSV, then re-run the checks.
