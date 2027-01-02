#!/usr/bin/env python3
"""Download a real transfer-market pool from Wikipedia for OpenFoot Manager.

The pool covers:
- Serie B 2026/27 and Serie C 2026/27 (Italian Wikipedia season pages, squad templates)
- Premier League, La Liga, Bundesliga, Ligue 1, Eredivisie, Primeira Liga 2026/27
  (English Wikipedia league pages for clubs/stadiums, club pages for the squad)

Only documented fields are extracted from the pages (club name, city, stadium,
manager when available, player name, nationality, position, shirt number).
Ratings/attributes are generated deterministically by the game
(heuristic-market-v1); placeholder metadata for missing club fields
(colours, founded year when absent, capacities when absent) is marked in
`meta.placeholderFields`.

Usage:
    python3 scripts/fetch-market-data.py
    python3 scripts/fetch-market-data.py --refresh   # ignore local cache
"""

from __future__ import annotations

import argparse
import hashlib
import html
import json
import os
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_PATH = ROOT / "src" / "data" / "market-2026-27" / "market.json"
CACHE_DIR = Path("/tmp/ofm-market-cache")
SNAPSHOT_DATE = os.environ.get("OFM_SNAPSHOT_DATE") or date.today().isoformat()
USER_AGENT = (
    "OpenFootManagerLocalDataImport/0.2 "
    "(https://github.com/riccardoastolfi/android-calcio; local build)"
)
REQUEST_DELAY = 0.35
LAST_REQUEST_AT = 0.0
REFRESH = False

FOREIGN_LEAGUES = [
    {
        "id": "premier-league",
        "name": "Premier League",
        "shortName": "Premier League",
        "countryCode": "GB",
        "countryName": "Inghilterra",
        "tier": 1,
        "page": "2026–27 Premier League",
        "fallbackNat": "ENG",
    },
    {
        "id": "la-liga",
        "name": "La Liga",
        "shortName": "La Liga",
        "countryCode": "ES",
        "countryName": "Spagna",
        "tier": 1,
        "page": "2026–27 La Liga",
        "fallbackNat": "ESP",
    },
    {
        "id": "bundesliga",
        "name": "Bundesliga",
        "shortName": "Bundesliga",
        "countryCode": "DE",
        "countryName": "Germania",
        "tier": 1,
        "page": "2026–27 Bundesliga",
        "fallbackNat": "GER",
    },
    {
        "id": "ligue-1",
        "name": "Ligue 1",
        "shortName": "Ligue 1",
        "countryCode": "FR",
        "countryName": "Francia",
        "tier": 1,
        "page": "2026–27 Ligue 1",
        "fallbackNat": "FRA",
    },
    {
        "id": "eredivisie",
        "name": "Eredivisie",
        "shortName": "Eredivisie",
        "countryCode": "NL",
        "countryName": "Paesi Bassi",
        "tier": 1,
        "page": "2026–27 Eredivisie",
        "fallbackNat": "NED",
    },
    {
        "id": "primeira-liga",
        "name": "Primeira Liga",
        "shortName": "Primeira Liga",
        "countryCode": "PT",
        "countryName": "Portogallo",
        "tier": 1,
        "page": "2026–27 Primeira Liga",
        "fallbackNat": "POR",
    },
]

ITALIAN_LEAGUES = [
    {
        "id": "serie-b",
        "name": "Serie B",
        "shortName": "Serie B",
        "countryCode": "IT",
        "countryName": "Italia",
        "tier": 2,
        "page": "Serie B 2026-2027",
    },
    {
        "id": "serie-c",
        "name": "Serie C",
        "shortName": "Serie C",
        "countryCode": "IT",
        "countryName": "Italia",
        "tier": 3,
        "page": "Serie C 2026-2027",
    },
]

ROLE_BY_IT = {"P": "GK", "D": "DEF", "C": "MID", "A": "FWD"}
POS_BY_EN = {"GK": "GK", "DF": "DEF", "MF": "MID", "FW": "FWD"}
POSITION_CODES_BY_GROUP = {
    "GK": ["GK"],
    "DEF": ["DEF"],
    "MID": ["MID"],
    "FWD": ["FWD"],
}
PALETTE = [
    ("#1B2A4A", "#F2C14E"),
    ("#6B1D1D", "#F5E6C8"),
    ("#0E4D3A", "#E8F0E3"),
    ("#1F3C88", "#D9E2F5"),
    ("#4A1F6B", "#E7D8F3"),
    ("#7A2E12", "#F3E1D3"),
    ("#2E4A1F", "#DCE8D2"),
    ("#3B1C32", "#F0DDE9"),
    ("#0B3C5D", "#F2B134"),
    ("#5A3A1A", "#F1E3C6"),
    ("#37474F", "#ECEFF1"),
    ("#8B1E3F", "#F6DCE3"),
]


class FetchError(RuntimeError):
    pass


def slugify(value: str) -> str:
    value = unicodedata.normalize("NFKD", value)
    value = "".join(ch for ch in value if not unicodedata.combining(ch))
    value = value.encode("ascii", "ignore").decode("ascii").lower()
    value = re.sub(r"[^a-z0-9]+", "-", value).strip("-")
    return re.sub(r"-{2,}", "-", value) or "x"


def stable_hash(value: str) -> int:
    return int(hashlib.sha1(value.encode("utf-8")).hexdigest()[:8], 16)


def fetch_wikitext(lang: str, title: str) -> dict:
    """Return {title, url, wikitext, revisionId, revisionTimestamp} or missing."""
    safe = hashlib.sha1(f"{lang}:{title}".encode("utf-8")).hexdigest()
    cache_file = CACHE_DIR / lang / f"{safe}.json"
    cache_file.parent.mkdir(parents=True, exist_ok=True)
    if cache_file.exists() and not REFRESH:
        cached = json.loads(cache_file.read_text(encoding="utf-8"))
        if cached.get("title") == title:
            return cached

    global LAST_REQUEST_AT
    wait = REQUEST_DELAY - (time.time() - LAST_REQUEST_AT)
    if wait > 0:
        time.sleep(wait)

    params = {
        "action": "query",
        "prop": "revisions",
        "rvprop": "ids|timestamp|content",
        "rvslots": "main",
        "titles": title,
        "redirects": "1",
        "format": "json",
        "formatversion": "2",
    }
    url = f"https://{lang}.wikipedia.org/w/api.php?" + urllib.parse.urlencode(params)
    last_error = None
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=30) as response:
                data = json.loads(response.read().decode("utf-8"))
            LAST_REQUEST_AT = time.time()
            pages = data.get("query", {}).get("pages", [])
            if not pages:
                raise FetchError(f"No page returned for {lang}:{title}")
            page = pages[0]
            if page.get("missing"):
                result = {"lang": lang, "title": title, "missing": True}
                cache_file.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
                return result
            revision = page["revisions"][0]
            wikitext = revision["slots"]["main"]["content"]
            resolved_title = page["title"]
            result = {
                "lang": lang,
                "title": title,
                "resolvedTitle": resolved_title,
                "url": f"https://{lang}.wikipedia.org/wiki/"
                + urllib.parse.quote(resolved_title.replace(" ", "_")),
                "wikitext": wikitext,
                "revisionId": str(revision["revid"]),
                "revisionTimestamp": revision.get("timestamp"),
            }
            cache_file.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
            return result
        except urllib.error.HTTPError as error:
            last_error = error
            if error.code in (429, 500, 502, 503, 504):
                time.sleep(2 + attempt * 3)
                continue
            raise
        except (urllib.error.URLError, TimeoutError, FetchError) as error:
            last_error = error
            time.sleep(2 + attempt * 2)
    raise FetchError(f"Failed to fetch {lang}:{title}: {last_error}")


# ---------------------------------------------------------------------------
# Wikitext helpers
# ---------------------------------------------------------------------------


def strip_refs(text: str) -> str:
    text = re.sub(r"<ref[^>/]*/>", "", text, flags=re.I)
    text = re.sub(r"<ref[^>]*>.*?</ref>", "", text, flags=re.I | re.S)
    return text


def find_balanced(text: str, start: int, opener: str, closer: str) -> int:
    """Return index just past the matching closer for opener at `start`."""
    depth = 0
    i = start
    while i < len(text):
        if text.startswith(opener, i):
            depth += 1
            i += len(opener)
        elif text.startswith(closer, i):
            depth -= 1
            i += len(closer)
            if depth == 0:
                return i
        else:
            i += 1
    return len(text)


def split_top_level(text: str, sep: str = "|") -> list[str]:
    parts: list[str] = []
    current: list[str] = []
    i = 0
    bracket_depth = 0
    brace_depth = 0
    while i < len(text):
        if text.startswith("[[", i):
            bracket_depth += 1
            current.append("[[")
            i += 2
            continue
        if text.startswith("]]", i) and bracket_depth > 0:
            bracket_depth -= 1
            current.append("]]")
            i += 2
            continue
        if text.startswith("{{", i):
            brace_depth += 1
            current.append("{{")
            i += 2
            continue
        if text.startswith("}}", i) and brace_depth > 0:
            brace_depth -= 1
            current.append("}}")
            i += 2
            continue
        if text.startswith(sep, i) and bracket_depth == 0 and brace_depth == 0:
            parts.append("".join(current))
            current = []
            i += len(sep)
            continue
        current.append(text[i])
        i += 1
    parts.append("".join(current))
    return parts


def clean_display(raw: str) -> str:
    text = strip_refs(raw)
    text = re.sub(r"<!--.*?-->", "", text, flags=re.S)
    # Resolve innermost templates first; unknown templates are dropped.
    for _ in range(20):
        def repl(match: re.Match) -> str:
            inner = match.group(1)
            parts = split_top_level(inner, "|")
            name = parts[0].strip().lower()
            if name in ("sort", "sortname"):
                if name == "sortname" and len(parts) >= 3:
                    return f"{parts[1].strip()} {parts[2].strip()}"
                return parts[-1].strip() if len(parts) > 1 else ""
            if name in ("nowrap", "small", "nobr", "abbr"):
                return parts[-1].strip() if len(parts) > 1 else ""
            if name in ("nts", "formatnum"):
                return parts[-1].strip() if len(parts) > 1 else ""
            if name in ("flagicon", "fbaicon", "bandiera"):
                return ""
            if name in ("birth date and age", "birth date"):
                return ""
            return ""
        new = re.sub(r"\{\{([^{}]*)\}\}", repl, text)
        if new == text:
            break
        text = new
    # wikilinks
    def link_repl(match: re.Match) -> str:
        target = match.group(1).strip()
        display = match.group(2).strip() if match.group(2) is not None else target
        if re.match(r"(?i)^(file|image|category):", target):
            return ""
        # Strip a namespace prefix (e.g. :de:) or disambiguator only on target display.
        if display.startswith(":"):
            display = display.lstrip(":")
        return display
    for _ in range(6):
        new = re.sub(r"\[\[([^\[\]|]+)(?:\|([^\[\]]*))?\]\]", link_repl, text)
        if new == text:
            break
        text = new
    text = re.sub(r"<[^>]+>", "", text)
    text = html.unescape(text)
    text = text.replace("'''", "").replace("''", "")
    text = text.replace("\xa0", " ")
    text = text.replace("↑", "").replace("↓", "")
    text = re.sub(r"\s+", " ", text)
    return text.strip(" |'\",;:-")


def first_link(raw: str) -> tuple[str, str] | None:
    """Return (target, display) for the first content wikilink."""
    match = re.search(r"\[\[([^\[\]|]+)(?:\|([^\[\]]*))?\]\]", raw)
    if not match:
        return None
    target = match.group(1).strip()
    display = (match.group(2) or target).strip()
    if re.match(
        r"(?i)^(:?(file|image|category)|[a-z]{2}):",
        target,
    ):
        return None
    return target, display


def first_link_anywhere(raw: str) -> tuple[str, str] | None:
    for match in re.finditer(r"\[\[([^\[\]|]+)(?:\|([^\[\]]*))?\]\]", raw):
        target = match.group(1).strip()
        display = (match.group(2) or target).strip()
        if re.match(r"(?i)^(file|image|category):", target):
            continue
        if re.match(r"^[a-z]{2}:", target):
            continue
        return target, display
    return None


def strip_cell_attributes(cell: str) -> str:
    parts = split_top_level(cell, "|")
    if len(parts) > 1:
        prefix = parts[0].strip()
        if (
            "=" in prefix
            or prefix.lower() in ("align", "style", "scope", "colspan", "rowspan", "nowrap", "class", "width")
            or prefix.lower().startswith(("align=", "style=", "data-sort-value=", "scope=", "class=", "colspan=", "rowspan="))
        ):
            return "|".join(parts[1:])
    return cell


def find_table_after(wikitext: str, start: int) -> str | None:
    pos = wikitext.find("{|", start)
    if pos < 0:
        return None
    end = find_balanced(wikitext, pos, "{|", "|}")
    return wikitext[pos:end]


def table_rows(table: str) -> list[list[str]]:
    """Split a wikitable body into rows of cleaned cell strings."""
    body = table
    if body.startswith("{|"):
        first_newline = body.find("\n")
        body = body[first_newline + 1 :] if first_newline >= 0 else ""
    if body.endswith("|}"):
        body = body[:-2]
    rows: list[list[str]] = []
    current: list[str] = []
    current_lines: list[str] = []
    lines = body.splitlines()

    def flush() -> None:
        nonlocal current, current_lines
        if current_lines:
            joined = "\n".join(current_lines).strip()
            if joined:
                current.append(joined)
            current_lines = []
        if current:
            rows.append(current)
            current = []

    for line in lines:
        stripped = line.strip()
        if stripped.startswith("|-"):
            flush()
            continue
        if stripped.startswith("|}") or stripped.startswith("|+"):
            continue
        if stripped.startswith("!"):
            # header line: ignore its cells but keep row boundary clean
            continue
        if stripped.startswith("|"):
            if current_lines:
                joined = "\n".join(current_lines).strip()
                if joined:
                    current.append(joined)
                current_lines = []
            cell_part = stripped[1:]
            for piece in split_top_level(cell_part, "||"):
                piece = piece.strip()
                if piece.startswith("|"):
                    piece = piece[1:].strip()
                if piece:
                    current.append(strip_cell_attributes(piece))
            continue
        # continuation of previous cell (e.g. multi-line template style)
        if stripped and current_lines:
            current_lines.append(line)
        elif stripped and current:
            # plain continuation after cells: append to last cell
            current[-1] = current[-1] + "\n" + line
        elif stripped:
            current_lines.append(line)
    flush()
    cleaned: list[list[str]] = []
    for row in rows:
        cleaned.append([clean_display(cell) for cell in row])
    return cleaned


# ---------------------------------------------------------------------------
# Italian leagues (Serie B, Serie C)
# ---------------------------------------------------------------------------


def parse_templates(wikitext: str, template_name: str) -> list[dict[str, str]]:
    results: list[dict[str, str]] = []
    pattern = re.compile(r"\{\{\s*" + re.escape(template_name) + r"\s*\|", re.I)
    pos = 0
    while True:
        match = pattern.search(wikitext, pos)
        if not match:
            break
        start = match.start()
        end = find_balanced(wikitext, start, "{{", "}}")
        inner = wikitext[start + 2 : end - 2]
        parts = split_top_level(inner, "|")
        params: dict[str, str] = {}
        for part in parts[1:]:
            if "=" in part:
                key, value = part.split("=", 1)
                params[key.strip().lower()] = value.strip()
        results.append(params)
        pos = end
    return results


def parse_italian_league(league: dict) -> tuple[list[dict], list[dict]]:
    page = fetch_wikitext("it", league["page"])
    if page.get("missing"):
        print(f"!! Italian league page missing: {league['page']}", file=sys.stderr)
        return [], []
    wikitext = page["wikitext"]
    source_id = "it-" + slugify(league["page"])
    league_source = {
        "id": source_id + "-table",
        "language": "it",
        "title": page["resolvedTitle"],
        "url": page["url"],
        "revisionId": page["revisionId"],
        "revisionTimestamp": page["revisionTimestamp"],
    }
    clubs: list[dict] = []
    used_ids: set[str] = set()

    # Sections named "Squadre partecipanti" (Serie C has one per girone).
    sections: list[tuple[str, int]] = []
    for match in re.finditer(r"==+\s*([^=\n]+?)\s*==+", wikitext):
        sections.append((match.group(1).strip(), match.end()))
    table_sections = [
        (title, pos) for title, pos in sections if "squadre partecipanti" in title.lower()
    ]
    if not table_sections:
        # fallback: first table containing "dettagli"
        table_pos = wikitext.find("dettagli")
        table_sections = [("Squadre partecipanti", 0)]

    girone_index = 0
    for title, start in table_sections:
        table = find_table_after(wikitext, start)
        if not table:
            continue
        # Find the girone label from the nearest preceding heading or section title.
        girone = None
        if league["id"] == "serie-c":
            names = ["Girone A", "Girone B", "Girone C"]
            girone = names[girone_index] if girone_index < len(names) else None
            girone_index += 1
        rows = raw_table_rows(table)
        for raw_row in rows:
            if len(raw_row) < 4:
                continue
            club_cell = raw_row[0]
            season_cell = raw_row[1] if len(raw_row) > 1 else ""
            city_cell = raw_row[2] if len(raw_row) > 2 else ""
            stadium_cell = raw_row[3] if len(raw_row) > 3 else ""
            previous_cell = raw_row[4] if len(raw_row) > 4 else ""

            season_link = first_link_anywhere(season_cell)
            if not season_link:
                continue
            season_page_title, _season_display = season_link
            if not season_page_title or season_page_title.startswith("#"):
                continue
            # Club display name: template {{Calcio Name|N}} or cleaned cell.
            calcio_match = re.search(
                r"\{\{\s*(?:Calcio|Calcio\s+[A-Za-z]+)\s*\|?\s*([^}|]+)",
                club_cell,
                re.I,
            )
            plain_calcio = re.search(r"\{\{\s*Calcio\s+([^|}]+)", club_cell, re.I)
            if plain_calcio:
                club_name = plain_calcio.group(1).strip()
            elif calcio_match:
                club_name = calcio_match.group(1).strip()
            else:
                club_name = clean_display(club_cell)
            if not club_name:
                continue
            club_slug = slugify(club_name)
            club_id = f"{league['id']}-{club_slug}"
            suffix = 2
            while club_id in used_ids:
                club_id = f"{league['id']}-{club_slug}-{suffix}"
                suffix += 1
            used_ids.add(club_id)

            city = clean_display(city_cell).split("(")[0].strip(" ,")
            stadium = clean_display(stadium_cell).split("(")[0].strip(" ,")
            if not stadium:
                stadium = f"Stadio di {city or club_name}"
            prev_clean = clean_display(previous_cell)
            pos_match = re.search(r"(\d{1,2})", prev_clean)
            prev_pos = int(pos_match.group(1)) if pos_match else 10
            prev_pos = max(1, min(20, prev_pos))
            promoted = bool(re.search(r"promoss|promotion|vincit|play-?off", prev_clean, re.I))

            clubs.append(
                {
                    "id": club_id,
                    "leagueId": league["id"],
                    "girone": girone,
                    "name": club_name,
                    "city": city or club_name,
                    "stadium": stadium,
                    "previousPosition": prev_pos,
                    "promoted": promoted,
                    "seasonPage": season_page_title,
                    "tableSourceId": league_source["id"],
                }
            )
        time.sleep(0)
    print(f"  {league['name']}: {len(clubs)} clubs from tables")
    return clubs, [league_source]


def parse_italian_squad(wikitext: str) -> list[dict]:
    players: list[dict] = []
    seen_names: set[str] = set()
    for params in parse_templates(wikitext, "Calciatore in rosa"):
        name_raw = params.get("nome", "")
        if not name_raw:
            continue
        # Loaned out / sold players are shown in italics in it.wikipedia squads.
        if name_raw.strip().startswith("''"):
            continue
        role_raw = params.get("ruolo", "").strip().upper()
        group = ROLE_BY_IT.get(role_raw)
        if not group:
            continue
        name = clean_display(name_raw)
        if not name or len(name) < 2:
            continue
        norm_name = slugify(name)
        if norm_name in seen_names:
            continue
        seen_names.add(norm_name)
        nat = params.get("nazione", "").strip().upper()
        if not re.fullmatch(r"[A-Z]{3}", nat):
            nat = "ITA"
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
                "shirtNumber": shirt,
            }
        )
    return players


def parse_club_manager(wikitext: str, patterns: list[str]) -> str | None:
    for pattern in patterns:
        match = re.search(pattern, wikitext, re.I)
        if not match:
            continue
        value = match.group(1).strip()
        value = strip_refs(value)
        link = first_link_anywhere(value)
        if link:
            name = clean_display(link[1])
        else:
            name = clean_display(value)
        name = name.split("\n")[0].strip(" |,;")
        if len(name) >= 2:
            return name
    return None


def parse_club_founded(wikitext: str) -> int | None:
    for pattern in (
        r"\|\s*founded\s*=\s*([^\n]+)",
        r"\|\s*fondazione\s*=\s*([^\n]+)",
        r"\|\s*anno fondazione\s*=\s*([^\n]+)",
    ):
        match = re.search(pattern, wikitext, re.I)
        if not match:
            continue
        value = strip_refs(match.group(1))
        year_match = re.search(r"\b(18\d{2}|19\d{2}|20[0-2]\d)\b", value)
        if year_match:
            year = int(year_match.group(1))
            if 1850 <= year <= 2026:
                return year
    return None


def build_italian_clubs(leagues: list[dict]) -> tuple[list[dict], list[dict], list[dict], list[dict]]:
    """Return (clubs, players, sources, skipped)."""
    clubs_out: list[dict] = []
    players_out: list[dict] = []
    sources_out: list[dict] = []
    skipped: list[dict] = []
    for league in leagues:
        raw_clubs, table_sources = parse_italian_league(league)
        sources_out.extend(table_sources)
        per_league = 0
        for item in raw_clubs:
            page = fetch_wikitext("it", item["seasonPage"])
            wikitext = "" if page.get("missing") else page["wikitext"]
            squad = parse_italian_squad(wikitext) if wikitext else []
            used_fallback = False
            if len(squad) < 11:
                # Many 2026/27 Serie C season pages are not created yet; the
                # club article usually has the current squad template.
                fallback_title = re.sub(r"\s+2026[-–]2027$", "", item["seasonPage"]).strip()
                if fallback_title and fallback_title != item["seasonPage"]:
                    fallback_page = fetch_wikitext("it", fallback_title)
                    if not fallback_page.get("missing"):
                        fallback_squad = parse_italian_squad(fallback_page["wikitext"])
                        if len(fallback_squad) >= 11:
                            page = fallback_page
                            wikitext = fallback_page["wikitext"]
                            squad = fallback_squad
                            used_fallback = True
            if len(squad) < 11:
                skipped.append(
                    {
                        "club": item["name"],
                        "reason": f"only {len(squad)} players parsed",
                        "page": item["seasonPage"],
                    }
                )
                continue
            source_page_title = page["resolvedTitle"]
            source_id = "it-" + slugify(source_page_title)
            sources_out.append(
                {
                    "id": source_id,
                    "language": "it",
                    "title": page["resolvedTitle"],
                    "url": page["url"],
                    "revisionId": page["revisionId"],
                    "revisionTimestamp": page["revisionTimestamp"],
                    "fallbackClubArticle": used_fallback,
                }
            )
            manager = (
                parse_club_manager(
                    wikitext,
                    [
                        r"\|\s*allenatore1\s*=\s*([^\n]+)",
                        r"\|\s*allenatore\s*=\s*([^\n]+)",
                    ],
                )
                or "Non documentato"
            )
            founded = parse_club_founded(wikitext) or (1900 + (stable_hash(item["id"]) % 30))
            primary, secondary = PALETTE[stable_hash(item["id"]) % len(PALETTE)]
            abbreviation = re.sub(r"[^A-Z0-9]", "", item["name"].upper())[:3]
            if len(abbreviation) < 3:
                abbreviation = (abbreviation + "X" * 3)[:3]
            club_record = {
                "id": item["id"],
                "name": item["name"],
                "abbreviation": abbreviation,
                "countryCode": "IT",
                "city": item["city"],
                "region": item.get("girone") or league["countryName"],
                "stadium": item["stadium"],
                "stadiumCapacity": 12000,
                "foundedYear": founded,
                "primaryColor": primary,
                "secondaryColor": secondary,
                "manager": manager,
                "leagueId": league["id"],
                "previousPosition": item["previousPosition"],
                "promoted": item["promoted"],
                "sourceId": source_id,
            }
            if item.get("girone"):
                club_record["girone"] = item["girone"]
            clubs_out.append(club_record)
            used_player_ids: set[str] = set()
            for player in squad:
                base_pid = f"{item['id']}-{slugify(player['name'])}"
                pid = base_pid
                counter = 2
                while pid in used_player_ids:
                    pid = f"{base_pid}-{counter}"
                    counter += 1
                used_player_ids.add(pid)
                players_out.append(
                    {
                        "id": pid,
                        "clubId": item["id"],
                        "name": player["name"],
                        "nationalityCode": player["nationalityCode"],
                        "positionGroup": player["positionGroup"],
                        "positions": POSITION_CODES_BY_GROUP[player["positionGroup"]],
                        "shirtNumber": player["shirtNumber"],
                        "birthDate": None,
                        "foot": None,
                        "sourceId": source_id,
                    }
                )
            per_league += 1
            print(f"    {item['name']}: {len(squad)} players")
        print(f"  {league['name']}: {per_league} clubs with squads")
    return clubs_out, players_out, sources_out, skipped


# ---------------------------------------------------------------------------
# Foreign leagues (English Wikipedia)
# ---------------------------------------------------------------------------


def parse_foreign_league_clubs(league: dict) -> tuple[list[dict], dict | None]:
    page = fetch_wikitext("en", league["page"])
    if page.get("missing"):
        print(f"!! Foreign league page missing: {league['page']}", file=sys.stderr)
        return [], None
    wikitext = page["wikitext"]
    source_id = "en-" + slugify(league["page"]) + "-table"
    source = {
        "id": source_id,
        "language": "en",
        "title": page["resolvedTitle"],
        "url": page["url"],
        "revisionId": page["revisionId"],
        "revisionTimestamp": page["revisionTimestamp"],
    }
    heading_match = re.search(
        r"==+\s*(Stadiums and locations|Location and stadiums)\s*==+", wikitext, re.I
    )
    if not heading_match:
        print(f"!! No stadium table heading in {league['page']}", file=sys.stderr)
        return [], source
    table = find_table_after(wikitext, heading_match.end())
    if not table:
        print(f"!! No stadium table in {league['page']}", file=sys.stderr)
        return [], source
    # Raw rows for links and raw cells.
    raw_rows = raw_table_rows(table)
    clubs: list[dict] = []
    for cells in raw_rows:
        if len(cells) < 3:
            continue
        team_cell = cells[0]
        link = first_link(team_cell)
        if not link:
            continue
        club_title, _ = link
        if not club_title or re.search(r"(?i)season$", club_title):
            continue
        name = clean_display(team_cell)
        name = re.sub(r"\s*\((?:[A-Z]{1,3}|[a-z]{2})\)\s*$", "", name).strip()
        if not name:
            name = clean_display(club_title)
        city = clean_display(cells[1]).split("(")[0].split(",")[0].strip(" ,")
        stadium = clean_display(cells[2]).split("(")[0].strip(" ,")
        capacity_text = clean_display(cells[3]) if len(cells) > 3 else ""
        digits = re.sub(r"[^\d]", "", capacity_text)
        capacity = int(digits) if digits else 0
        if not (500 <= capacity <= 200000):
            capacity = 12000
        previous = clean_display(cells[4]) if len(cells) > 4 else ""
        prev_match = re.search(r"(\d{1,2})", previous)
        prev_pos = max(1, min(20, int(prev_match.group(1)))) if prev_match else 10
        promoted = bool(re.search(r"(?i)promot|won|play-?off", previous))
        club_id = f"{league['id']}-{slugify(club_title)}"
        clubs.append(
            {
                "id": club_id,
                "leagueId": league["id"],
                "name": name,
                "city": city or name,
                "stadium": stadium or f"Stadio di {city or name}",
                "stadiumCapacity": capacity,
                "previousPosition": prev_pos,
                "promoted": promoted,
                "articleTitle": club_title,
                "tableSourceId": source_id,
            }
        )
    return clubs, source


def raw_table_rows(table: str) -> list[list[str]]:
    """Split a wikitable into rows of raw cell strings (attributes stripped)."""
    body = table
    if body.startswith("{|"):
        nl = body.find("\n")
        body = body[nl + 1 :] if nl >= 0 else ""
    if body.endswith("|}"):
        body = body[:-2]
    rows: list[list[str]] = []
    current: list[str] = []
    current_lines: list[str] = []

    def flush_cell() -> None:
        nonlocal current_lines
        if current_lines:
            joined = "\n".join(current_lines).strip()
            if joined:
                current.append(joined)
            current_lines = []

    def flush_row() -> None:
        nonlocal current
        flush_cell()
        if current:
            rows.append(current)
            current = []

    for line in body.splitlines():
        stripped = line.strip()
        if stripped.startswith("|-"):
            flush_row()
            continue
        if stripped.startswith("|}") or stripped.startswith("|+"):
            continue
        if stripped.startswith("!"):
            continue
        if stripped.startswith("|"):
            flush_cell()
            cell_part = stripped[1:]
            for piece in split_top_level(cell_part, "||"):
                piece = piece.strip()
                if piece.startswith("|"):
                    piece = piece[1:].strip()
                if piece:
                    current.append(strip_cell_attributes(piece))
            continue
        if stripped and current_lines:
            current_lines.append(line)
        elif stripped and current:
            current[-1] = current[-1] + "\n" + line
        elif stripped:
            current_lines.append(line)
    flush_row()
    return rows


def parse_foreign_squad(wikitext: str, fallback_nat: str) -> list[dict]:
    players: list[dict] = []
    seen_names: set[str] = set()
    pattern = re.compile(r"\{\{\s*(?:Fs player|football squad player)\s*[|}]", re.I)
    pos = 0
    while True:
        match = pattern.search(wikitext, pos)
        if not match:
            break
        start = match.start()
        end = find_balanced(wikitext, start, "{{", "}}")
        inner = wikitext[start + 2 : end - 2]
        parts = split_top_level(inner, "|")
        params: dict[str, str] = {}
        for part in parts[1:]:
            if "=" in part:
                key, value = part.split("=", 1)
                params[key.strip().lower()] = value.strip()
        pos = end
        name_raw = params.get("name", "")
        if not name_raw:
            continue
        other = params.get("other", "")
        if re.search(r"on loan (to|at)|out on loan", other, re.I):
            continue
        pos_raw = clean_display(params.get("pos", "")).upper()
        pos_key = re.sub(r"[^A-Z]", "", pos_raw)[:2]
        group = POS_BY_EN.get(pos_key)
        if not group:
            if pos_key.startswith("GK"):
                group = "GK"
            elif pos_key.startswith("DF"):
                group = "DEF"
            elif pos_key.startswith("MF"):
                group = "MID"
            elif pos_key.startswith("FW"):
                group = "FWD"
            else:
                continue
        # Resolve name: sortname template or wikilink or plain text.
        sortname = re.search(r"\{\{\s*sortname\s*\|([^}]*)\}\}", name_raw, re.I)
        if sortname:
            sparts = split_top_level(sortname.group(1), "|")
            name = " ".join(p.strip() for p in sparts[:2] if p.strip() and "=" not in p)
        else:
            link = first_link_anywhere(name_raw)
            if link:
                name = clean_display(link[1])
            else:
                name = clean_display(name_raw)
        name = clean_display(name)
        if not name or len(name) < 2 or re.search(r"(?i)staff|manager|coach", name):
            continue
        norm = slugify(name)
        if norm in seen_names:
            continue
        seen_names.add(norm)
        nat_raw = clean_display(params.get("nat", "")).upper()
        if not re.fullmatch(r"[A-Z]{3}", nat_raw):
            nat_raw = fallback_nat
        shirt_raw = clean_display(params.get("no", ""))
        shirt_match = re.search(r"\d{1,2}", shirt_raw)
        shirt = int(shirt_match.group(0)) if shirt_match else None
        if shirt is not None and not (1 <= shirt <= 99):
            shirt = None
        players.append(
            {
                "name": name,
                "nationalityCode": nat_raw,
                "positionGroup": group,
                "shirtNumber": shirt,
            }
        )
    return players


def build_foreign_clubs(
    leagues: list[dict],
) -> tuple[list[dict], list[dict], list[dict], list[dict]]:
    clubs_out: list[dict] = []
    players_out: list[dict] = []
    sources_out: list[dict] = []
    skipped: list[dict] = []
    for league in leagues:
        raw_clubs, table_source = parse_foreign_league_clubs(league)
        if table_source:
            sources_out.append(table_source)
        per_league = 0
        used_club_ids: set[str] = set()
        for item in raw_clubs:
            base_id = item["id"]
            suffix = 2
            while item["id"] in used_club_ids:
                item["id"] = f"{base_id}-{suffix}"
                suffix += 1
            used_club_ids.add(item["id"])
            page = fetch_wikitext("en", item["articleTitle"])
            if page.get("missing"):
                skipped.append({"club": item["name"], "reason": "club article missing"})
                continue
            wikitext = page["wikitext"]
            squad = parse_foreign_squad(wikitext, league["fallbackNat"])
            if len(squad) < 11:
                skipped.append(
                    {
                        "club": item["name"],
                        "reason": f"only {len(squad)} players parsed",
                        "page": item["articleTitle"],
                    }
                )
                continue
            source_id = "en-" + slugify(page["resolvedTitle"])
            sources_out.append(
                {
                    "id": source_id,
                    "language": "en",
                    "title": page["resolvedTitle"],
                    "url": page["url"],
                    "revisionId": page["revisionId"],
                    "revisionTimestamp": page["revisionTimestamp"],
                }
            )
            manager = (
                parse_club_manager(
                    wikitext,
                    [
                        r"\|\s*manager\s*=\s*([^\n]+)",
                        r"\|\s*head coach\s*=\s*([^\n]+)",
                    ],
                )
                or "Non documentato"
            )
            founded = parse_club_founded(wikitext) or (
                1900 + (stable_hash(item["id"]) % 30)
            )
            primary, secondary = PALETTE[stable_hash(item["id"]) % len(PALETTE)]
            abbreviation = re.sub(r"[^A-Z0-9]", "", item["name"].upper())[:3]
            if len(abbreviation) < 3:
                abbreviation = (abbreviation + "X" * 3)[:3]
            clubs_out.append(
                {
                    "id": item["id"],
                    "name": item["name"],
                    "abbreviation": abbreviation,
                    "countryCode": league["countryCode"],
                    "city": item["city"],
                    "region": league["countryName"],
                    "stadium": item["stadium"],
                    "stadiumCapacity": item["stadiumCapacity"],
                    "foundedYear": founded,
                    "primaryColor": primary,
                    "secondaryColor": secondary,
                    "manager": manager,
                    "leagueId": league["id"],
                    "previousPosition": item["previousPosition"],
                    "promoted": item["promoted"],
                    "sourceId": source_id,
                }
            )
            used_player_ids = set()
            for player in squad:
                base_pid = f"{item['id']}-{slugify(player['name'])}"
                pid = base_pid
                counter = 2
                while pid in used_player_ids:
                    pid = f"{base_pid}-{counter}"
                    counter += 1
                used_player_ids.add(pid)
                players_out.append(
                    {
                        "id": pid,
                        "clubId": item["id"],
                        "name": player["name"],
                        "nationalityCode": player["nationalityCode"],
                        "positionGroup": player["positionGroup"],
                        "positions": POSITION_CODES_BY_GROUP[player["positionGroup"]],
                        "shirtNumber": player["shirtNumber"],
                        "birthDate": None,
                        "foot": None,
                        "sourceId": source_id,
                    }
                )
            per_league += 1
            print(f"    {item['name']}: {len(squad)} players")
        print(f"  {league['name']}: {per_league} clubs with squads")
    return clubs_out, players_out, sources_out, skipped


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------


def main() -> int:
    global REFRESH
    parser = argparse.ArgumentParser()
    parser.add_argument("--refresh", action="store_true", help="ignore local cache")
    args = parser.parse_args()
    REFRESH = args.refresh

    print("Fetching Italian lower leagues (it.wikipedia)…")
    it_clubs, it_players, it_sources, it_skipped = build_italian_clubs(
        ITALIAN_LEAGUES
    )
    print("Fetching foreign leagues (en.wikipedia)…")
    fo_clubs, fo_players, fo_sources, fo_skipped = build_foreign_clubs(
        FOREIGN_LEAGUES
    )

    clubs = it_clubs + fo_clubs
    players = it_players + fo_players
    sources = it_sources + fo_sources
    skipped = it_skipped + fo_skipped

    # Deduplicate source ids defensively.
    seen_sources: set[str] = set()
    unique_sources = []
    for source in sources:
        if source["id"] in seen_sources:
            continue
        seen_sources.add(source["id"])
        unique_sources.append(source)

    leagues_meta = [
        {
            "id": league["id"],
            "name": league["name"],
            "shortName": league["shortName"],
            "countryCode": league["countryCode"],
            "countryName": league["countryName"],
            "tier": league["tier"],
            "group": "serie-b" if league["id"] == "serie-b" else "serie-c"
            if league["id"] == "serie-c"
            else "estero",
        }
        for league in ITALIAN_LEAGUES + FOREIGN_LEAGUES
    ]

    output = {
        "version": 1,
        "snapshotDate": SNAPSHOT_DATE,
        "attribution": {
            "source": "Wikipedia contributors",
            "license": "CC BY-SA 4.0",
            "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0/",
            "note": "Documented squad metadata (club, city, stadium when listed, player name, nationality, position, shirt number). Composite/estimated data uses the project's heuristic-market-v1 estimates.",
        },
        "placeholderFields": [
            "primaryColor/secondaryColor when no colour is listed in the table",
            "foundedYear fallback 1900-1929 when the page has no infobox year",
            "stadiumCapacity fallback 12000 for clubs whose table has no capacity",
            "birthDate and foot are null when the source squad list does not list them",
        ],
        "leagues": leagues_meta,
        "sources": unique_sources,
        "clubs": clubs,
        "players": players,
        "skipped": skipped,
    }

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(
        json.dumps(output, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    size_kb = OUT_PATH.stat().st_size / 1024
    print(
        f"Wrote {OUT_PATH.relative_to(ROOT)}: {len(leagues_meta)} leagues, "
        f"{len(clubs)} clubs, {len(players)} players, {len(unique_sources)} sources, "
        f"{size_kb:.0f} KB"
    )
    if skipped:
        print(f"Skipped {len(skipped)} clubs:", file=sys.stderr)
        for entry in skipped:
            print("  -", entry, file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
