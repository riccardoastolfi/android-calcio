/**
 * National team: after the first seasons the federation offers the bench of
 * the national team of the manager's league country. Once accepted, at the end
 * of every season the manager plays a European Championship or a World Cup
 * with eight national teams.
 */
import {
  effectivePlayerAbility,
  getAllPlayers,
  getPlayerClubId,
} from "./dataset";
import { normalizeSeason } from "./fixtures";
import type { LocalCareerSave } from "./storage";
import { leagueIdOfClubInSave } from "./world";

export interface NationalTeamInfo {
  id: string;
  name: string;
  code: string;
}

export const NATIONAL_TEAMS: readonly NationalTeamInfo[] = [
  { id: "italia", name: "Italia", code: "ITA" },
  { id: "inghilterra", name: "Inghilterra", code: "ENG" },
  { id: "spagna", name: "Spagna", code: "ESP" },
  { id: "germania", name: "Germania", code: "GER" },
  { id: "francia", name: "Francia", code: "FRA" },
  { id: "paesi-bassi", name: "Paesi Bassi", code: "NED" },
  { id: "portogallo", name: "Portogallo", code: "POR" },
  { id: "brasile", name: "Brasile", code: "BRA" },
];

export const NATIONAL_TEAM_BY_LEAGUE: Record<string, string> = {
  "serie-a": "italia",
  "serie-b": "italia",
  "premier-league": "inghilterra",
  "la-liga": "spagna",
  bundesliga: "germania",
  "ligue-1": "francia",
  eredivisie: "paesi-bassi",
  "primeira-liga": "portogallo",
};

export type NationalRound = "Quarti di finale" | "Semifinale" | "Finale";

export interface NationalMatch {
  round: NationalRound;
  opponentId: string;
  opponentName: string;
  homeGoals: number;
  awayGoals: number;
  penalties?: { home: number; away: number };
  winnerId: string;
  won: boolean;
}

export interface NationalTournament {
  season: number;
  competition: "Europei" | "Mondiali";
  nationId: string;
  nationName: string;
  /** Last round reached: "Campione" when the manager wins the trophy. */
  stage: NationalRound | "Campione";
  championId: string;
  championName: string;
  matches: NationalMatch[];
  won: boolean;
}

export interface NationalState {
  offeredSeason: number | null;
  acceptedSeason: number | null;
  declined: boolean;
  nationId: string | null;
  nationName: string | null;
  tournaments: NationalTournament[];
}

export function emptyNationalState(): NationalState {
  return {
    offeredSeason: null,
    acceptedSeason: null,
    declined: false,
    nationId: null,
    nationName: null,
    tournaments: [],
  };
}

function teamById(id: string | null | undefined): NationalTeamInfo | undefined {
  return NATIONAL_TEAMS.find((team) => team.id === id);
}

export function nationalOf(save: LocalCareerSave): NationalState {
  const raw = save.national;
  if (!raw || typeof raw !== "object") return emptyNationalState();
  const tournaments = Array.isArray(raw.tournaments)
    ? raw.tournaments.filter(
        (entry): entry is NationalTournament =>
          typeof entry === "object" &&
          entry !== null &&
          typeof entry.season === "number" &&
          Array.isArray(entry.matches),
      )
    : [];
  return {
    offeredSeason:
      typeof raw.offeredSeason === "number" && raw.offeredSeason >= 1
        ? Math.floor(raw.offeredSeason)
        : null,
    acceptedSeason:
      typeof raw.acceptedSeason === "number" && raw.acceptedSeason >= 1
        ? Math.floor(raw.acceptedSeason)
        : null,
    declined: raw.declined === true,
    nationId: teamById(raw.nationId)?.id ?? null,
    nationName: teamById(raw.nationId)?.name ?? null,
    tournaments,
  };
}

export function ensureNationalState(save: LocalCareerSave): LocalCareerSave {
  return { ...save, national: nationalOf(save) };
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

const strengthCache = new Map<string, number>();

/** Average ability of the best 23 players of a nationality. */
export function nationalStrength(
  code: string,
  development?: LocalCareerSave["playerDevelopment"],
): number {
  if (!development && strengthCache.has(code)) {
    return strengthCache.get(code) ?? 12;
  }
  const players = getAllPlayers()
    .filter(
      (player) =>
        player.documented.nationalityCode?.toUpperCase() === code &&
        getPlayerClubId(player) !== null,
    )
    .map((player) => effectivePlayerAbility(player, development))
    .sort((a, b) => b - a)
    .slice(0, 23);
  if (players.length < 11) {
    if (!development) strengthCache.set(code, 11.5);
    return 11.5;
  }
  const average =
    players.reduce((sum, ability) => sum + ability, 0) / players.length;
  const strength = Math.round(average * 100) / 100;
  if (!development) strengthCache.set(code, strength);
  return strength;
}

interface NationalSimResult {
  homeGoals: number;
  awayGoals: number;
  penalties?: { home: number; away: number };
  winnerId: string;
}

function simulateNationalMatch(params: {
  seed: string;
  home: NationalTeamInfo;
  away: NationalTeamInfo;
  homeStrength: number;
  awayStrength: number;
}): NationalSimResult {
  const { seed, home, away, homeStrength, awayStrength } = params;
  const hash = hashString(seed);
  const diff = clamp(homeStrength - awayStrength, -8, 8);
  const rollHome = (hash % 1000) / 1000;
  const rollAway = ((hash >>> 10) % 1000) / 1000;
  const homeGoals = clamp(
    Math.round(1.1 + diff * 0.2 + (rollHome - 0.5) * 2),
    0,
    5,
  );
  const awayGoals = clamp(
    Math.round(1.1 - diff * 0.2 + (rollAway - 0.5) * 2),
    0,
    5,
  );
  if (homeGoals !== awayGoals) {
    return {
      homeGoals,
      awayGoals,
      winnerId: homeGoals > awayGoals ? home.id : away.id,
    };
  }
  const penHash = hashString(`${seed}:pen`);
  const homePen = 3 + (penHash % 3);
  let awayPen = 3 + ((penHash >>> 5) % 3);
  if (awayPen === homePen) awayPen = homePen < 5 ? homePen + 1 : homePen - 1;
  return {
    homeGoals,
    awayGoals,
    penalties: { home: homePen, away: awayPen },
    winnerId: homePen > awayPen ? home.id : away.id,
  };
}

const ROUND_LABELS: readonly NationalRound[] = [
  "Quarti di finale",
  "Semifinale",
  "Finale",
];

/** Simulate a national tournament for the manager's nation. */
export function simulateNationalTournament(
  save: LocalCareerSave,
  season: number,
  state: NationalState,
): { national: NationalState; tournament: NationalTournament } | null {
  if (!state.acceptedSeason || !state.nationId) return null;
  const nation = teamById(state.nationId);
  if (!nation) return null;
  const normalizedSeason = normalizeSeason(season);
  if (state.tournaments.some((entry) => entry.season === normalizedSeason)) {
    return null;
  }
  const competition = normalizedSeason % 2 === 0 ? "Mondiali" : "Europei";
  const strengths = new Map<string, number>();
  for (const team of NATIONAL_TEAMS) {
    strengths.set(team.id, nationalStrength(team.code, save.playerDevelopment));
  }
  const seeded = [...NATIONAL_TEAMS].sort(
    (a, b) =>
      (strengths.get(b.id) ?? 0) - (strengths.get(a.id) ?? 0) ||
      a.id.localeCompare(b.id),
  );
  let roundTeams = [
    seeded[0],
    seeded[7],
    seeded[1],
    seeded[6],
    seeded[2],
    seeded[5],
    seeded[3],
    seeded[4],
  ];
  const userMatches: NationalMatch[] = [];
  let eliminatedRound: NationalRound | null = null;
  let champion: NationalTeamInfo | null = null;
  for (let round = 0; round < 3; round += 1) {
    const winners: NationalTeamInfo[] = [];
    for (let index = 0; index < roundTeams.length; index += 2) {
      const home = roundTeams[index];
      const away = roundTeams[index + 1];
      if (!home || !away) continue;
      const result = simulateNationalMatch({
        seed: `${save.careerSeed}:national:${normalizedSeason}:${competition}:r${round}:${home.id}:${away.id}`,
        home,
        away,
        homeStrength: strengths.get(home.id) ?? 12,
        awayStrength: strengths.get(away.id) ?? 12,
      });
      const winner = result.winnerId === home.id ? home : away;
      winners.push(winner);
      if (home.id === nation.id || away.id === nation.id) {
        const opponent = home.id === nation.id ? away : home;
        const userIsHome = home.id === nation.id;
        const won = result.winnerId === nation.id;
        userMatches.push({
          round: ROUND_LABELS[round],
          opponentId: opponent.id,
          opponentName: opponent.name,
          homeGoals: userIsHome ? result.homeGoals : result.awayGoals,
          awayGoals: userIsHome ? result.awayGoals : result.homeGoals,
          ...(result.penalties
            ? {
                penalties: userIsHome
                  ? result.penalties
                  : {
                      home: result.penalties.away,
                      away: result.penalties.home,
                    },
              }
            : {}),
          winnerId: result.winnerId,
          won,
        });
        if (!won && eliminatedRound === null) {
          eliminatedRound = ROUND_LABELS[round];
        }
      }
    }
    roundTeams = winners;
    if (round === 2) {
      champion = winners[0] ?? null;
    }
  }
  if (!champion) return null;
  const won = champion.id === nation.id;
  const tournament: NationalTournament = {
    season: normalizedSeason,
    competition,
    nationId: nation.id,
    nationName: nation.name,
    stage: won ? "Campione" : eliminatedRound ?? "Quarti di finale",
    championId: champion.id,
    championName: champion.name,
    matches: userMatches,
    won,
  };
  const national: NationalState = {
    ...state,
    tournaments: [...state.tournaments, tournament],
  };
  return { national, tournament };
}

/** Accept the national team offer. */
export function acceptNationalOffer(save: LocalCareerSave): LocalCareerSave {
  const state = nationalOf(save);
  if (!state.offeredSeason || state.acceptedSeason || !state.nationId) {
    return save;
  }
  return {
    ...save,
    national: {
      ...state,
      acceptedSeason: normalizeSeason(save.season),
      declined: false,
    },
  };
}

/** Decline the national team offer. */
export function declineNationalOffer(save: LocalCareerSave): LocalCareerSave {
  const state = nationalOf(save);
  if (!state.offeredSeason || state.acceptedSeason) return save;
  return { ...save, national: { ...state, declined: true } };
}

export interface NationalOffer {
  nationId: string;
  nationName: string;
  offeredSeason: number;
}

/** Pending offer for the manager, if any. */
export function nationalOfferForSave(save: LocalCareerSave): NationalOffer | null {
  const state = nationalOf(save);
  if (!state.offeredSeason || state.acceptedSeason || state.declined) {
    return null;
  }
  if (!state.nationId || !state.nationName) return null;
  return {
    nationId: state.nationId,
    nationName: state.nationName,
    offeredSeason: state.offeredSeason,
  };
}

/**
 * End of season for the national team: simulate the tournament of the season
 * just closed (if the manager is the coach) and offer the job from the second
 * season when there is no national team yet.
 */
export function advanceNationalForNextSeason(
  save: LocalCareerSave,
  finishedSeason: number,
  nextSeason: number,
): LocalCareerSave {
  let state = nationalOf(save);
  let changed = false;
  if (
    state.acceptedSeason !== null &&
    state.acceptedSeason <= finishedSeason &&
    state.nationId
  ) {
    const simulated = simulateNationalTournament(save, finishedSeason, state);
    if (simulated) {
      state = simulated.national;
      changed = true;
    }
  }
  const shouldOffer =
    state.acceptedSeason === null &&
    (state.offeredSeason === null ||
      (state.declined && nextSeason >= state.offeredSeason + 3));
  if (shouldOffer && nextSeason >= 2) {
    const leagueId = leagueIdOfClubInSave(save, save.clubId);
    const nation =
      teamById(NATIONAL_TEAM_BY_LEAGUE[leagueId]) ?? NATIONAL_TEAMS[0];
    state = {
      ...state,
      offeredSeason: nextSeason,
      declined: false,
      nationId: nation.id,
      nationName: nation.name,
    };
    changed = true;
  }
  return changed ? { ...save, national: state } : save;
}
