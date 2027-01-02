/**
 * Season-opening super cups:
 * - national super cup: league champion vs national cup winner
 * - European super cup ("notte dei campioni"): Champions League winner vs
 *   Europa League winner
 * Results are deterministic and archived with the career.
 */
import { getClub } from "./dataset";
import { isNationalCup, type CupCompetition } from "./cups";

export type SuperCupKind = "national" | "european";

export interface SuperCupResult {
  id: string;
  season: number;
  kind: SuperCupKind;
  name: string;
  homeId: string;
  awayId: string;
  homeGoals: number;
  awayGoals: number;
  penalties?: { home: number; away: number };
  winnerId: string;
}

export interface SuperCupCupWinner {
  competition: CupCompetition;
  clubId: string;
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clubStrength(clubId: string): number {
  return getClub(clubId)?.estimated.squadStrength ?? 12;
}

function simulateSuperCup(params: {
  season: number;
  careerSeed: string;
  kind: SuperCupKind;
  name: string;
  homeId: string;
  awayId: string;
}): SuperCupResult {
  const { season, careerSeed, kind, name, homeId, awayId } = params;
  const hash = hashString(
    `${careerSeed}:supercup:${season}:${kind}:${homeId}:${awayId}`,
  );
  const diff = clamp(clubStrength(homeId) - clubStrength(awayId), -8, 8);
  const rollHome = (hash % 1000) / 1000;
  const rollAway = ((hash >>> 10) % 1000) / 1000;
  const homeGoals = clamp(
    Math.round(1.2 + diff * 0.2 + (rollHome - 0.5) * 2),
    0,
    5,
  );
  const awayGoals = clamp(
    Math.round(1.1 - diff * 0.2 + (rollAway - 0.5) * 2),
    0,
    5,
  );
  let penalties: { home: number; away: number } | undefined;
  let winnerId: string;
  if (homeGoals !== awayGoals) {
    winnerId = homeGoals > awayGoals ? homeId : awayId;
  } else {
    const penHash = hashString(`${careerSeed}:supercup:pen:${season}:${kind}:${homeId}:${awayId}`);
    const home = 3 + (penHash % 3);
    let away = 3 + ((penHash >>> 5) % 3);
    if (away === home) away = home < 5 ? home + 1 : home - 1;
    penalties = { home, away };
    winnerId = home > away ? homeId : awayId;
  }
  return {
    id: `supercup-${season}-${kind}`,
    season,
    kind,
    name,
    homeId,
    awayId,
    homeGoals,
    awayGoals,
    ...(penalties ? { penalties } : {}),
    winnerId,
  };
}

/** Build the super cups of a new season from the winners of the last one. */
export function buildSuperCupsForNextSeason(params: {
  season: number;
  careerSeed: string;
  leagueName: string;
  championClubId: string;
  cupWinners: readonly SuperCupCupWinner[];
}): SuperCupResult[] {
  const results: SuperCupResult[] = [];
  const { season, careerSeed, leagueName, championClubId, cupWinners } = params;
  if (!getClub(championClubId)) return results;
  const nationalWinner = cupWinners.find(
    (winner) => isNationalCup(winner.competition) && getClub(winner.clubId),
  );
  if (nationalWinner && nationalWinner.clubId !== championClubId) {
    results.push(
      simulateSuperCup({
        season,
        careerSeed,
        kind: "national",
        name: `Supercoppa ${leagueName}`,
        homeId: championClubId,
        awayId: nationalWinner.clubId,
      }),
    );
  }
  const championsWinner = cupWinners.find(
    (winner) => winner.competition === "champions" && getClub(winner.clubId),
  );
  const europaWinner = cupWinners.find(
    (winner) => winner.competition === "europa" && getClub(winner.clubId),
  );
  if (
    championsWinner &&
    europaWinner &&
    championsWinner.clubId !== europaWinner.clubId
  ) {
    results.push(
      simulateSuperCup({
        season,
        careerSeed,
        kind: "european",
        name: "Supercoppa Europea",
        homeId: championsWinner.clubId,
        awayId: europaWinner.clubId,
      }),
    );
  }
  return results;
}

/** Super cups of a season, in display order. */
export function superCupsOfSeason(
  superCups: readonly SuperCupResult[] | undefined,
  season: number,
): SuperCupResult[] {
  const list = (superCups ?? []).filter((cup) => cup.season === season);
  return [
    ...list.filter((cup) => cup.kind === "national"),
    ...list.filter((cup) => cup.kind === "european"),
  ];
}
