#!/usr/bin/env python3
"""Refresh the bundled Serie A 2026/27 players database from Wikipedia.

Protocol (see docs/DATA_UPDATE.md):
- Reads the Wikipedia pages cited in `src/data/serie-a-2026-27/manifest.json`
  (the 20 club season pages used for the first-team squads).
- Fetches the latest revision of each page through the public MediaWiki API
  (same source and free licenses as the original import: CC BY-SA 4.0).
- Updates documented fields of the existing players (name, shirt number,
  position, nationality, birth date and foot when the page lists them), moves
  players between clubs, adds new players and removes players that are no
  longer in any first-team squad.
- Rebuilds ratings/attributes/market estimates with the existing
  `recalibrate-serie-a-estimates.mjs` script (project estimates, Transfermarkt-
  like value curve). Estimates are never taken from external sites.
- Updates the manifest snapshot date and the revision ids of the source pages.
- Writes the JSON files and the CSV copies.

Usage:
    python3 scripts/update-players-data.py            # refresh and write
    python3 scripts/update-players-data.py --dry-run  # compare without writing
    python3 scripts/update-players-data.py --use-cache
"""

from __future__ import annotations

import argparse
import datetime as dt
import importlib.util
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "src" / "data" / "serie-a-2026-27"
ATTRIBUTE_KEYS = [
    "finishing", "passing", "firstTouch", "dribbling", "crossing", "tackling",
    "marking", "heading", "technique", "setPieces", "pace", "acceleration",
    "stamina", "strength", "agility", "balance", "jumping", "decisions",
    "concentration", "vision", "positioning", "flair", "determination",
    "teamwork", "aggression", "composure", "leadership", "reflexes", "handling",
    "gkPositioning", "rushingOut", "oneOnOne", "distribution",
]
HIDDEN_KEYS = [
    "professionalism", "consistency", "ambition", "adaptability",
    "injuryProneness", "pressureHandling", "potential",
]
ROLE_BY_GROUP = {"GK": "GK", "DEF": "CB", "MID": "CM", "FWD": "ST"}
POSITION_BY_GROUP = {"GK": ["GK"], "DEF": ["DEF"], "MID": ["MID"], "FWD": ["FWD"]}


def load_market_helpers():
    """Reuse the wikitext helpers of the existing market import script."""
    path = ROOT / "scripts" / "fetch-market-data.py"
    spec = importlib.util.spec_from_file_location("ofm_market_fetch", path)
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(module)
    return module


HELPERS = load_market_helpers()


def slugify(value: str) -> str:
    return HELPERS.slugify(value)


# ---------------------------------------------------------------------------
# English Wikipedia squad tables (some club season pages use wikitables)
# ---------------------------------------------------------------------------

DOB_PATTERNS = [
    re.compile(r"\{\{\s*birth date(?: and age)?\s*\|\s*(\d{4})\s*\|\s*(\d{1,2})\s*\|\s*(\d{1,2})", re.I),
    re.compile(r"(\d{4})-(\d{2})-(\d{2})"),
    re.compile(r"(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})"),
]
MONTHS = {
    "january": 1, "february": 2, "march": 3, "april": 4, "may": 5, "june": 6,
    "july": 7, "august": 8, "september": 9, "october": 10, "november": 11,
    "december": 12,
}


def table_rows_with_headers(table: str) -> list[tuple[list[str], bool]]:
    """Like raw_table_rows, but also keeps header (`!`) cells and flags them."""
    body = table
    if body.startswith("{|"):
        newline = body.find("\n")
        body = body[newline + 1:] if newline >= 0 else ""
    if body.rstrip().endswith("|}"):
        body = body.rstrip()[:-2]
    rows: list[tuple[list[str], bool]] = []
    current: list[str] = []
    current_lines: list[str] = []
    row_has_data = False

    def flush_cell() -> None:
        nonlocal current_lines
        if current_lines:
            joined = "\n".join(current_lines).strip()
            if joined:
                current.append(joined)
            current_lines = []

    def flush_row() -> None:
        nonlocal current, row_has_data
        flush_cell()
        if current:
            rows.append((current, not row_has_data))
            current = []
        row_has_data = False

    for line in body.splitlines():
        stripped = line.strip()
        if stripped.startswith("|-"):
            flush_row()
            continue
        if stripped.startswith("|}") or stripped.startswith("|+"):
            continue
        if stripped.startswith("!"):
            flush_cell()
            for piece in HELPERS.split_top_level(stripped[1:], "||"):
                piece = piece.strip()
                if piece.startswith("!"):
                    piece = piece[1:].strip()
                if piece:
                    current.append(HELPERS.strip_cell_attributes(piece))
            continue
        if stripped.startswith("|"):
            flush_cell()
            row_has_data = True
            for piece in HELPERS.split_top_level(stripped[1:], "||"):
                piece = piece.strip()
                if piece.startswith("|"):
                    piece = piece[1:].strip()
                if piece:
                    current.append(HELPERS.strip_cell_attributes(piece))
            continue
        if stripped and current_lines:
            current_lines.append(line)
        elif stripped and current:
            current[-1] = current[-1] + "\n" + line
        elif stripped:
            current_lines.append(line)
    flush_row()
    return rows


def cell_to_text(cell: str) -> str:
    clean = re.sub(r"<ref[^>]*>.*?</ref>", "", cell, flags=re.S | re.I)
    clean = re.sub(r"<ref[^/>]*/>", "", clean, flags=re.I)
    clean = re.sub(r"\{\{[^{}]*\}\}", "", clean)
    link = HELPERS.first_link_anywhere(clean)
    if link:
        display = link[1] or link[0]
        display = re.sub(r"\s*\([^)]*\)\s*$", "", display)
        return HELPERS.clean_display(display)
    return HELPERS.clean_display(clean)


def parse_birth_date(cell: str) -> str | None:
    for pattern in DOB_PATTERNS:
        match = pattern.search(cell)
        if not match:
            continue
        if pattern is DOB_PATTERNS[2]:
            day, month_name, year = match.groups()
            month = MONTHS.get(month_name.lower())
            if not month:
                continue
            return f"{int(year):04d}-{month:02d}-{int(day):02d}"
        year, month, day = match.groups()
        return f"{int(year):04d}-{int(month):02d}-{int(day):02d}"
    return None


POSITION_CODES = {
    "GK", "RB", "LB", "CB", "RWB", "LWB", "DM", "CM", "AM", "RM", "LM",
    "RW", "LW", "ST", "DEF", "MID", "FWD",
}
POSITION_ALIASES = {"CF": "ST", "SS": "ST", "DF": "DEF", "MF": "MID", "FW": "FWD"}
DEFENSIVE_CODES = {"RB", "LB", "CB", "RWB", "LWB", "DEF"}
MIDFIELD_CODES = {"DM", "CM", "AM", "RM", "LM", "MID"}
ATTACK_CODES = {"RW", "LW", "ST", "FWD"}

# Wikipedia flag templates use ISO/IOC codes in some pages; the app and the
# national team use the FIFA codes already used by the dataset.
NATIONALITY_FIX = {
    "PRT": "POR", "CHE": "SUI", "SWI": "SUI", "NLD": "NED", "HRV": "CRO",
    "NGR": "NGA", "ROM": "ROU", "DNK": "DEN", "URY": "URU", "KOS": "KVX",
    "NER": "NIG",
    "DEU": "GER", "ALA": "FIN", "GRC": "GRE", "DZA": "ALG", "ARE": "UAE",
    "BGR": "BUL", "ZAF": "RSA", "KSA": "KSA", "CHN": "CHN", "TWN": "TPE",
}


def normalize_nationality(code: str | None) -> str | None:
    if not code:
        return None
    upper = code.strip().upper()
    if not re.fullmatch(r"[A-Z]{3}", upper):
        return None
    return NATIONALITY_FIX.get(upper, upper)


def position_group_for_codes(codes: list[str]) -> str:
    if "GK" in codes:
        return "GK"
    if any(code in DEFENSIVE_CODES for code in codes):
        return "DEF"
    if any(code in MIDFIELD_CODES for code in codes):
        return "MID"
    if any(code in ATTACK_CODES for code in codes):
        return "FWD"
    return "FWD"


def positions_from_cell(cell: str) -> tuple[str, list[str]] | None:
    """Return (positionGroup, position codes) from a position cell."""
    text = re.sub(r"<ref[^>]*>.*?</ref>", "", cell, flags=re.S | re.I)
    text = re.sub(r"<ref[^/>]*/>", "", text, flags=re.I)
    # Gather the display text of every link (detailed codes live there) and
    # the plain text words (for pages that only show "GK", "DF"...).
    displays: list[str] = []
    for target, display in re.findall(r"\[\[([^\]|]+)(?:\|([^\]]+))?\]", text):
        displays.append(display or target)
    plain = re.sub(r"\[\[[^\]]*\]\]", " ", text)
    plain = re.sub(r"\{\{[^{}]*\}\}", " ", plain)
    words = " ".join(displays) + " " + plain
    tokens = [token.upper() for token in re.findall(r"[A-Za-z]{2,12}", words)]
    codes: list[str] = []
    for token in tokens:
        code = POSITION_ALIASES.get(token, token)
        if code in POSITION_CODES and code not in codes:
            codes.append(code)
    # Drop broad group codes when detailed codes are present.
    detailed = [code for code in codes if code not in {"DEF", "MID", "FWD"}]
    if detailed:
        codes = detailed
    if not codes:
        lowered = words.lower()
        if "goalkeeper" in lowered:
            codes = ["GK"]
        elif "defender" in lowered or "back" in lowered:
            codes = ["DEF"]
        elif "midfielder" in lowered:
            codes = ["MID"]
        elif "forward" in lowered or "winger" in lowered or "striker" in lowered:
            codes = ["FWD"]
    if not codes:
        return None
    return position_group_for_codes(codes), codes[:4]


def parse_squad_table(wikitext: str) -> list[dict]:
    """Parse an English Wikipedia squad table with documented columns."""
    for match in re.finditer(r"\{\|", wikitext):
        table = HELPERS.find_table_after(wikitext, match.start())
        if not table:
            continue
        if "Player" not in table[:3000]:
            continue
        rows = table_rows_with_headers(table)
        header_index = None
        for index, (row, is_header) in enumerate(rows[:5]):
            if not is_header:
                continue
            joined = " ".join(row)
            if re.search(r"\bPlayer\b", joined) and re.search(r"Position|\bPos\.", joined):
                header_index = index
                break
        if header_index is None:
            continue
        header_cells = [cell_to_text(cell).lower() for cell in rows[header_index][0]]

        def column(*keywords: str) -> int | None:
            for index, label in enumerate(header_cells):
                if any(keyword in label for keyword in keywords):
                    return index
            return None

        c_no = column("no.")
        c_name = column("player")
        c_pos = column("position", "pos.")
        c_dob = column("date of birth")
        c_nat = column("nat.")
        c_foot = column("foot")
        if c_name is None or c_pos is None:
            continue
        players: list[dict] = []
        seen: set[str] = set()
        for row, is_header in rows[header_index + 1:]:
            if is_header:
                if not players:
                    # Extra header rows of a multi-row table header.
                    continue
                # "Goalkeepers"/"Defenders"... keep going; any other section
                # ("Out on loan", "Players transferred...") ends the squad.
                section = " ".join(cell_to_text(cell) for cell in row).lower()
                if re.match(
                    r"\s*(goalkeepers?|defenders?|midfielders?|forwards?|attackers?)\b",
                    section,
                ):
                    continue
                break
            if len(row) <= c_name:
                continue
            if len(row) <= c_pos:
                continue
            name = cell_to_text(row[c_name])
            if not name or len(name) < 2:
                continue
            raw_row = " ".join(row)
            if re.search(r"on loan (to|at)|out on loan", raw_row, re.I):
                continue
            name_raw = row[c_name]
            if re.search(r"''\s*\[\[", name_raw):
                # Loaned out / departed players are shown in italics.
                continue
            positions = positions_from_cell(row[c_pos])
            if positions is None:
                continue
            group, position_codes = positions
            norm = slugify(name)
            if norm in seen:
                continue
            seen.add(norm)
            shirt = None
            if c_no is not None and c_no < len(row):
                number = re.search(r"\d{1,2}", cell_to_text(row[c_no]))
                if number:
                    value = int(number.group(0))
                    if 1 <= value <= 99:
                        shirt = value
            birth_date = parse_birth_date(row[c_dob]) if c_dob is not None and c_dob < len(row) else None
            nationality = None
            if c_nat is not None and c_nat < len(row):
                flag = re.search(r"flagicon\|([A-Za-z ]+)", row[c_nat])
                if flag:
                    nationality = normalize_nationality(flag.group(1))
            foot = None
            if c_foot is not None and c_foot < len(row):
                foot_text = cell_to_text(row[c_foot]).lower()
                if "left" in foot_text:
                    foot = "left"
                elif "right" in foot_text:
                    foot = "right"
                elif "both" in foot_text:
                    foot = "both"
            players.append(
                {
                    "name": name,
                    "positionGroup": group,
                    "positions": position_codes,
                    "shirtNumber": shirt,
                    "birthDate": birth_date,
                    "nationalityCode": nationality,
                    "foot": foot,
                }
            )
        if players:
            return players
    return []


IT_ROLE_BY_CODE = {
    "P": "GK", "POR": "GK", "GK": "GK",
    "D": "DEF", "DF": "DEF", "DEF": "DEF",
    "C": "MID", "MF": "MID", "MID": "MID", "M": "MID",
    "A": "FWD", "FW": "FWD", "FWD": "FWD", "ATT": "FWD",
}


def parse_italian_squad_extended(wikitext: str) -> list[dict]:
    """Italian `{{Calciatore in rosa}}` squads, including MF/DF/FW role codes."""
    players: list[dict] = []
    seen: set[str] = set()
    for params in HELPERS.parse_templates(wikitext, "Calciatore in rosa"):
        name_raw = params.get("nome", "")
        if not name_raw or name_raw.strip().startswith("''"):
            continue
        role_raw = params.get("ruolo", "").strip().upper()
        group = IT_ROLE_BY_CODE.get(role_raw)
        if not group:
            continue
        name = HELPERS.clean_display(name_raw)
        if not name or len(name) < 2:
            continue
        norm = slugify(name)
        if norm in seen:
            continue
        seen.add(norm)
        nat = normalize_nationality(params.get("nazione", "")) or "ITA"
        shirt_raw = params.get("n", "").strip()
        shirt_match = re.search(r"\d{1,2}", shirt_raw)
        shirt = int(shirt_match.group(0)) if shirt_match else None
        if shirt is not None and not (1 <= shirt <= 99):
            shirt = None
        players.append(
            {
                "name": name,
                "nationalityCode": nat,
                "positionGroup": group,
                "positions": [group],
                "shirtNumber": shirt,
            }
        )
    return players


def normalize_template_players(players: list[dict]) -> list[dict]:
    """Add positions and normalize nationality on helper-parsed players."""
    for player in players:
        player["positions"] = [player["positionGroup"]]
        player["nationalityCode"] = normalize_nationality(
            player.get("nationalityCode")
        ) or "ITA"
    return players


def first_team_segment(wikitext: str) -> str:
    """Text of the first-team squad section, without youth/loan subsections."""
    match = None
    for candidate in re.finditer(r"^(={2,6})([^\n]*)$", wikitext, re.M):
        heading = candidate.group(2).rstrip("= ").strip()
        if re.match(
            r"(?:Rosa|First[- ]team squad|Squad information|Current squad|Squad)\b",
            heading,
            re.I,
        ):
            match = candidate
            break
    if not match:
        segment = wikitext
    else:
        level = len(match.group(1))
        rest = wikitext[match.end():]
        stop = re.compile(r"^={2," + str(level) + r"}\s*[^=]", re.M)
        nxt = stop.search(rest)
        segment = rest[: nxt.start()] if nxt else rest
    # A squad list ends at {{Fs end}}: after it there may be loaned-out players.
    end = re.search(r"\{\{\s*Fs end\s*\}\}", segment, re.I)
    if end:
        segment = segment[: end.start()]
    return segment


def parse_squad(wikitext: str, fallback_nat: str = "ITA") -> list[dict]:
    """Pick the parser that matches the page layout."""
    segment = first_team_segment(wikitext)
    table_players = parse_squad_table(segment)
    if table_players:
        return table_players
    if re.search(r"\{\{\s*Fs player", segment, re.I):
        return normalize_template_players(
            HELPERS.parse_foreign_squad(segment, fallback_nat)
        )
    # Italian templates can live outside a "Rosa" heading.
    if re.search(r"\{\{\s*Calciatore in rosa", wikitext, re.I):
        extended = parse_italian_squad_extended(wikitext)
        return extended or normalize_template_players(
            HELPERS.parse_italian_squad(wikitext)
        )
    return []


# ---------------------------------------------------------------------------
# Dataset update
# ---------------------------------------------------------------------------

ROLE_BY_POSITION_CODE = {
    "GK": "GK", "RB": "RB", "LB": "LB", "CB": "CB", "RWB": "RWB",
    "LWB": "LWB", "DM": "DM", "CM": "CM", "AM": "AM", "RM": "RM",
    "LM": "LM", "RW": "RW", "LW": "LW", "ST": "ST", "DEF": "CB",
    "MID": "CM", "FWD": "ST",
}


def placeholder_estimate(group: str, positions: list[str] | None = None) -> dict:
    """Estimate block for a new player; recalibrate fills the real values."""
    role = ROLE_BY_GROUP[group]
    if positions:
        role = ROLE_BY_POSITION_CODE.get(positions[0], role)
    return {
        "role": role,
        "alternateRoles": [],
        "currentAbility": 10,
        "attributes": {key: 10 for key in ATTRIBUTE_KEYS},
        "hidden": {
            "professionalism": 10,
            "consistency": 10,
            "ambition": 10,
            "adaptability": 10,
            "injuryProneness": 8,
            "pressureHandling": 10,
            "potential": 10,
        },
        "method": "heuristic-v2",
    }


def club_for_source(source_id: str, players: list[dict]) -> str | None:
    for player in players:
        if source_id in player.get("sourceIds", []):
            return player["clubId"]
    return None


def update(dry_run: bool, use_cache: bool, today: str) -> int:
    HELPERS.REFRESH = not use_cache
    manifest = json.loads((DATA_DIR / "manifest.json").read_text(encoding="utf-8"))
    players = json.loads((DATA_DIR / "players.json").read_text(encoding="utf-8"))
    squad_sources = [
        source
        for source in manifest["sources"]
        if "first-team squad" in source.get("usedFor", [])
    ]
    if len(squad_sources) != 20:
        print(f"!! Expected 20 squad sources, found {len(squad_sources)}", file=sys.stderr)
        return 1

    by_id = {player["id"]: player for player in players}
    by_name: dict[str, list[dict]] = {}
    for player in players:
        by_name.setdefault(slugify(player["documented"]["name"]), []).append(player)
    club_ids = {player["clubId"] for player in players}

    new_players: list[dict] = []
    assigned_ids: set[str] = set()
    summary: list[str] = []
    stamps: dict[str, dict] = {}

    old_by_id = {player["id"]: player for player in players}
    original_club = {player["id"]: player["clubId"] for player in players}

    def apply_entry(record: dict, entry: dict, source_id: str, club_id: str) -> bool:
        """Update the documented fields of a matched player. Returns True if changed."""
        documented = record["documented"]
        before = json.dumps(
            [documented, record["clubId"]], sort_keys=True, ensure_ascii=False
        )
        record["clubId"] = club_id
        if entry.get("name") and documented["name"] != entry["name"]:
            documented["name"] = entry["name"]
        if entry.get("shirtNumber") is not None:
            documented["shirtNumber"] = entry["shirtNumber"]
        if entry.get("nationalityCode"):
            documented["nationalityCode"] = entry["nationalityCode"]
        entry_positions = entry.get("positions") or POSITION_BY_GROUP[entry["positionGroup"]]
        detailed = any(
            code not in {"DEF", "MID", "FWD"} for code in entry_positions
        )
        if detailed:
            if documented.get("positions") != entry_positions:
                documented["positions"] = entry_positions
                documented["positionGroup"] = entry["positionGroup"]
        elif documented.get("positionGroup") != entry["positionGroup"]:
            documented["positionGroup"] = entry["positionGroup"]
            documented["positions"] = entry_positions
        if entry.get("birthDate"):
            documented["birthDate"] = entry["birthDate"]
        if entry.get("foot"):
            documented["foot"] = entry["foot"]
        if source_id not in record.get("sourceIds", []):
            record.setdefault("sourceIds", []).append(source_id)
        after = json.dumps(
            [documented, record["clubId"]], sort_keys=True, ensure_ascii=False
        )
        return after != before

    # Phase 1: fetch and parse all the squad pages.
    parsed_squads: list[tuple[dict, str, list[dict]]] = []
    for source in squad_sources:
        club_id = club_for_source(source["id"], players)
        if not club_id:
            print(f"!! No club found for source {source['id']}", file=sys.stderr)
            return 1
        page = HELPERS.fetch_wikitext(source["language"], source["title"])
        if page.get("missing") or "wikitext" not in page:
            print(f"!! Missing Wikipedia page for {source['id']}: {source['title']}", file=sys.stderr)
            return 1
        stamps[source["id"]] = page
        parsed = parse_squad(page["wikitext"])
        if len(parsed) < 11:
            print(
                f"!! {club_id}: only {len(parsed)} players parsed from {source['title']}",
                file=sys.stderr,
            )
            return 1
        parsed_squads.append((source, club_id, parsed))

    # All entries with their match target (None until resolved).
    work: list[tuple[dict, str, list[tuple[str, dict]], list[dict | None]]] = []
    for source, club_id, parsed in parsed_squads:
        entries = [(slugify(entry["name"]), entry) for entry in parsed]
        work.append((source, club_id, entries, [None] * len(entries)))

    # Phase 2a: a player already in a club's squad stays there if that page
    # lists him (this resolves double listings such as loan players).
    for _source, club_id, entries, targets in work:
        old_by_name = {
            slugify(old_by_id[pid]["documented"]["name"]): old_by_id[pid]
            for pid, cid in original_club.items()
            if cid == club_id
        }
        for index, (key, _entry) in enumerate(entries):
            candidate = old_by_name.get(key)
            if candidate is not None and candidate["id"] not in assigned_ids:
                targets[index] = candidate
                assigned_ids.add(candidate["id"])

    # Phase 2b: players that moved from another club, new players, or skipped
    # double listings of players that already belong to another squad.
    summary: list[str] = []
    for source, club_id, entries, targets in work:
        added = 0
        skipped = 0
        for index, (key, entry) in enumerate(entries):
            if targets[index] is not None:
                continue
            all_candidates = by_name.get(key, [])
            free = [c for c in all_candidates if c["id"] not in assigned_ids]
            if len(free) == 1:
                targets[index] = free[0]
                assigned_ids.add(free[0]["id"])
                continue
            if free or all_candidates:
                # Ambiguous name or double listing (already assigned elsewhere).
                skipped += 1
                continue
            player_id = f"{club_id}-{key}"
            suffix = 2
            while player_id in by_id:
                player_id = f"{club_id}-{key}-{suffix}"
                suffix += 1
            record = {
                "id": player_id,
                "clubId": club_id,
                "documented": {
                    "name": entry["name"],
                    "birthDate": entry.get("birthDate"),
                    "nationalityCode": entry.get("nationalityCode") or "ITA",
                    "positions": entry.get("positions") or POSITION_BY_GROUP[entry["positionGroup"]],
                    "positionGroup": entry["positionGroup"],
                    "shirtNumber": entry.get("shirtNumber"),
                    "foot": entry.get("foot"),
                },
                "estimated": placeholder_estimate(
                    entry["positionGroup"], entry.get("positions")
                ),
                "sourceIds": [source["id"]],
            }
            players.append(record)
            by_id[player_id] = record
            by_name.setdefault(key, []).append(record)
            new_players.append(record)
            assigned_ids.add(record["id"])
            targets[index] = record
            added += 1
        kept = sum(1 for target in targets if target is not None)
        changed = sum(
            1
            for (_key, entry), target in zip(entries, targets)
            if target is not None and apply_entry(target, entry, source["id"], club_id)
        )
        extra = f", {skipped} skipped" if skipped else ""
        summary.append(
            f"{club_id}: {len(entries)} parsed, {kept} kept ({changed} changed, {added} new{extra})"
        )

    # Remove players that left every squad. They stay out of the database; old
    # saves sanitize unknown player ids when they are loaded.
    players = [player for player in players if player["id"] in assigned_ids]
    removed_count = len(old_by_id) - sum(1 for pid in old_by_id if pid in assigned_ids)
    # Guard rail: an update must never wipe a large part of the database.
    if removed_count > 80 or abs(len(players) - len(old_by_id)) > 120:
        print(
            f"!! Suspect update: {removed_count} removed, {len(new_players)} added",
            file=sys.stderr,
        )
        return 1

    # Make sure every club still has a full squad.
    for club_id in sorted(club_ids):
        count = sum(1 for player in players if player["clubId"] == club_id)
        if count < 14:
            print(f"!! {club_id}: only {count} players after update", file=sys.stderr)
            return 1

    print("\n".join(summary))
    print(
        f"Players: {len(old_by_id)} -> {len(players)} (new {len(new_players)}, removed {removed_count})"
    )
    if new_players:
        print("New players: " + ", ".join(p["documented"]["name"] for p in new_players))
    gone = [
        old_by_id[player_id]["documented"]["name"]
        for player_id in old_by_id
        if player_id not in assigned_ids
    ]
    if gone:
        print("Removed players: " + ", ".join(sorted(gone)))

    if dry_run:
        print("Dry run: no files written.")
        return 0

    # Update the manifest snapshot date and source revisions.
    manifest["snapshotDate"] = today
    for source in manifest["sources"]:
        if source["id"] in stamps:
            page = stamps[source["id"]]
            source["revisionId"] = page.get("revisionId", source.get("revisionId"))
            source["revisionTimestamp"] = page.get("revisionTimestamp", source.get("revisionTimestamp"))
            source["retrievedAt"] = today
    no_birth = sum(
        1 for player in players if not player["documented"].get("birthDate")
    )
    notes: list[str] = []
    for note in manifest.get("notes", []):
        note = re.sub(
            r"retrieved on \d{4}-\d{2}-\d{2}", f"retrieved on {today}", note
        )
        note = re.sub(
            r"^\d+ players have no birthDate.*$",
            f"{no_birth} players have no birthDate because their source page has no date.",
            note,
        )
        notes.append(note)
    manifest["notes"] = notes

    (DATA_DIR / "players.json").write_text(
        json.dumps(players, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    (DATA_DIR / "manifest.json").write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )

    # Rebuild ratings, attributes, squad strength and CSV copies.
    result = subprocess.run(
        ["node", str(ROOT / "scripts" / "recalibrate-serie-a-estimates.mjs")],
        cwd=ROOT,
        check=False,
    )
    if result.returncode != 0:
        print("!! recalibrate-serie-a-estimates.mjs failed", file=sys.stderr)
        return result.returncode
    print(f"Updated data snapshot: {today}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="Do not write files.")
    parser.add_argument("--use-cache", action="store_true", help="Use the local wikitext cache.")
    parser.add_argument(
        "--date",
        default=dt.date.today().isoformat(),
        help="Snapshot date (YYYY-MM-DD). Defaults to today.",
    )
    args = parser.parse_args()
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", args.date):
        parser.error("--date must be YYYY-MM-DD")
    return update(args.dry_run, args.use_cache, args.date)


if __name__ == "__main__":
    sys.exit(main())
