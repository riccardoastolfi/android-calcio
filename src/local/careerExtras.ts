/**
 * Extra career features for the Serie A local mode:
 * - squad morale and pre-match press conference
 * - weekly training intensity and weekly training report
 * - scouts sent to watch other clubs' players
 * - long-term career goals
 * - job offers from other clubs after a season above expectations
 */
import {
  buildAutoLineup,
  effectivePlayerAbility,
  getClub,
  getPlayer,
  getPlayerClubId,
  getSquadForClub,
} from "./dataset";
import { normalizeSeason, seasonStartYear } from "./fixtures";
import { createSeasonObjective, clubStrengthRank } from "./objectives";
import type {
  LocalCareerSave,
  ManagerOffer,
  PressAnswer,
  TrainingIntensity,
  TrainingReport,
} from "./storage";
import {
  adjustMarketValueForPerformance,
  defaultFinancesForClub,
  estimateMarketValue,
  estimatePlayerAge,
  estimatePlayerPotential,
  formatEuro,
} from "./transfers";
import { defaultCustomizationForClub } from "./customization";
import { createInitialYouth } from "./youth";
import {
  clubLifeForNewClub,
  clubLifeOf,
  staffLevel,
} from "./clubLife";
import { totalMatchdaysForClub } from "./leagues";
import { isNationalCup } from "./cups";
import { leagueOfClubInfoForSave } from "./world";

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function roundAbility(value: number): number {
  return Math.round(clamp(value, 1, 20) * 10) / 10;
}

/* ------------------------------------------------------------------ */
/* Morale and press conference                                         */
/* ------------------------------------------------------------------ */

export const DEFAULT_MORALE = 70;

export function moraleOf(save: LocalCareerSave): number {
  return clamp(
    typeof save.teamMorale === "number" && Number.isFinite(save.teamMorale)
      ? save.teamMorale
      : DEFAULT_MORALE,
    0,
    100,
  );
}

export function moraleLabel(morale: number): string {
  if (morale >= 80) return "Alto";
  if (morale >= 60) return "Buono";
  if (morale >= 40) return "Nella media";
  return "Basso";
}

export interface PressOption {
  answer: PressAnswer;
  label: string;
  text: string;
  moraleDelta: number;
}

export const PRESS_OPTIONS: readonly PressOption[] = [
  {
    answer: "carico",
    label: "Carico",
    text: "«Siamo pronti: scendiamo in campo per vincere.»",
    moraleDelta: 6,
  },
  {
    answer: "equilibrio",
    label: "Equilibrio",
    text: "«Serve concentrazione: pensiamo a una partita alla volta.»",
    moraleDelta: 3,
  },
  {
    answer: "prudente",
    label: "Prudente",
    text: "«Rispettiamo l'avversario: nessuna pressione sui ragazzi.»",
    moraleDelta: 1,
  },
];

export function hasPressThisMatchday(save: LocalCareerSave): boolean {
  const season = normalizeSeason(save.season);
  return (
    save.press !== undefined &&
    save.press.season === season &&
    save.press.matchday === save.matchday
  );
}

/** Save the press conference answer of the current matchday and update morale. */
export function applyPressAnswer(
  save: LocalCareerSave,
  answer: PressAnswer,
): LocalCareerSave {
  const option = PRESS_OPTIONS.find((entry) => entry.answer === answer);
  if (!option) return save;
  const season = normalizeSeason(save.season);
  return {
    ...save,
    teamMorale: clamp(moraleOf(save) + option.moraleDelta, 0, 100),
    press: { season, matchday: save.matchday, answer },
  };
}

/** Update morale with the result of the user's league match. */
export function applyMoraleResult(
  save: LocalCareerSave,
  outcome: "win" | "draw" | "loss",
): LocalCareerSave {
  const delta = outcome === "win" ? 4 : outcome === "draw" ? 0 : -7;
  if (delta === 0) return save;
  return { ...save, teamMorale: clamp(moraleOf(save) + delta, 0, 100) };
}

/* ------------------------------------------------------------------ */
/* Weekly training                                                     */
/* ------------------------------------------------------------------ */

export type TrainingFocus = "balanced" | "attack" | "defense" | "fitness" | "youth";

export const TRAINING_INTENSITY_ORDER: readonly TrainingIntensity[] = [
  "light",
  "medium",
  "heavy",
];

export const TRAINING_INTENSITY_LABELS: Record<TrainingIntensity, string> = {
  light: "Leggero",
  medium: "Medio",
  heavy: "Intenso",
};

export const TRAINING_INTENSITY_DESCRIPTIONS: Record<TrainingIntensity, string> = {
  light: "Crescita più lenta, pochissimi rischi di affaticamento.",
  medium: "Crescita e rischi nella norma.",
  heavy: "Crescita più rapida, ma più rischio di affaticamento.",
};

export function normalizeTrainingIntensity(value: unknown): TrainingIntensity {
  return typeof value === "string" &&
    (TRAINING_INTENSITY_ORDER as readonly string[]).includes(value)
    ? (value as TrainingIntensity)
    : "medium";
}

function focusMultiplier(
  focus: TrainingFocus,
  group: string,
  age: number,
): number {
  if (focus === "attack") {
    if (group === "FWD") return 1.5;
    if (group === "MID") return 1.15;
    return 0.8;
  }
  if (focus === "defense") {
    if (group === "DEF" || group === "GK") return 1.45;
    if (group === "MID") return 1.05;
    return 0.8;
  }
  if (focus === "fitness") {
    if (group === "GK") return 0.9;
    return 1.15;
  }
  if (focus === "youth") {
    if (age <= 21) return 1.7;
    if (age <= 23) return 1.3;
    return 0.5;
  }
  return 1;
}

const INTENSITY_FACTOR: Record<TrainingIntensity, number> = {
  light: 0.65,
  medium: 1,
  heavy: 1.45,
};

const INTENSITY_INJURY_PERCENT: Record<TrainingIntensity, number> = {
  light: 2,
  medium: 7,
  heavy: 20,
};

/**
 * Apply one week of training to the squad: small ability gains for players
 * with room to grow and, for heavy intensity, a chance of a minor injury.
 */
export function applyWeeklyTraining(
  save: LocalCareerSave,
  matchdayPlayed: number,
): LocalCareerSave {
  if (matchdayPlayed > totalMatchdaysForClub(save.clubId)) return save;
  const season = normalizeSeason(save.season);
  const focus = (save.trainingFocus ?? "balanced") as TrainingFocus;
  const intensity = normalizeTrainingIntensity(save.trainingIntensity);
  const trainingBoost = 1 + 0.15 * staffLevel(save, "preparatore");
  const individualTraining = clubLifeOf(save).individualTraining;
  const squad = getSquadForClub(save.clubId, save.playerClubs, save.playerDevelopment);
  const previousDevelopment = save.playerDevelopment ?? {};
  const development = { ...previousDevelopment };
  const gains: { playerId: string; name: string; from: number; to: number }[] = [];
  const declines: { playerId: string; name: string; from: number; to: number }[] = [];

  for (const player of squad) {
    const base = getPlayer(player.id) ?? player;
    const current = roundAbility(effectivePlayerAbility(base, previousDevelopment));
    const age = estimatePlayerAge(base, season);
    const potential = estimatePlayerPotential(base, current);
    const room = potential - current;
    // Veterans can lose a small amount of ability during the week.
    if (age >= 30) {
      const declineRoll =
        hashString(
          `${save.careerSeed}:train:${season}:${matchdayPlayed}:${player.id}:decline`,
        ) % 100;
      const chance = age >= 35 ? 45 : age >= 33 ? 30 : 15;
      if (declineRoll < chance) {
        const focusRelief = focus === "fitness" ? 0.6 : 1;
        const baseLoss = age >= 35 ? 0.1 : age >= 33 ? 0.07 : 0.04;
        const noise =
          0.8 +
          ((hashString(
            `${save.careerSeed}:traindec:${season}:${matchdayPlayed}:${player.id}`,
          ) %
            41) /
            100);
        const loss = baseLoss * focusRelief * INTENSITY_FACTOR[intensity] * noise;
        const next = roundAbility(Math.max(1, current - loss));
        if (next < current - 0.001) {
          declines.push({
            playerId: player.id,
            name: base.documented.name,
            from: current,
            to: next,
          });
          if (Math.abs(next - base.estimated.currentAbility) < 0.05) {
            delete development[player.id];
          } else {
            development[player.id] = next;
          }
          continue;
        }
      }
    }
    if (room < 0.05) continue;
    const ageFactor = age <= 20 ? 1 : age <= 23 ? 0.65 : age <= 27 ? 0.35 : 0.15;
    const noise =
      0.7 +
      ((hashString(`${save.careerSeed}:train:${season}:${matchdayPlayed}:${player.id}`) %
        61) /
        100);
    const individualBoost =
      player.id in individualTraining ? 1.6 : 1;
    const delta =
      0.075 *
      ageFactor *
      focusMultiplier(focus, base.documented.positionGroup, age) *
      INTENSITY_FACTOR[intensity] *
      trainingBoost *
      individualBoost *
      noise;
    const next = roundAbility(Math.min(potential, current + delta));
    if (next <= current + 0.001) continue;
    gains.push({
      playerId: player.id,
      name: base.documented.name,
      from: current,
      to: next,
    });
    if (Math.abs(next - base.estimated.currentAbility) < 0.05) {
      delete development[player.id];
    } else {
      development[player.id] = next;
    }
  }

  gains.sort((a, b) => b.to - b.from - (a.to - a.from) || a.name.localeCompare(b.name, "it"));
  declines.sort(
    (a, b) => b.from - b.to - (a.from - a.to) || a.name.localeCompare(b.name, "it"),
  );

  const injuries = { ...(save.injuries ?? {}) };
  let injury: TrainingReport["injury"] = null;
  if (squad.length > 0) {
    const roll =
      hashString(`${save.careerSeed}:traininjury:${season}:${matchdayPlayed}`) % 100;
    if (roll < INTENSITY_INJURY_PERCENT[intensity]) {
      const candidates = squad.filter((player) => !injuries[player.id]);
      if (candidates.length > 0) {
        const picked =
          candidates[
            hashString(`${save.careerSeed}:traininjury:pick:${season}:${matchdayPlayed}`) %
              candidates.length
          ];
        injuries[picked.id] = { matchesOut: 1, label: "Affaticamento" };
        injury = {
          playerId: picked.id,
          name: picked.documented.name,
          label: "Affaticamento",
          matchesOut: 1,
        };
      }
    }
  }

  return {
    ...save,
    playerDevelopment: development,
    injuries,
    trainingReport: {
      season,
      matchday: matchdayPlayed,
      focus,
      intensity,
      gains: gains.slice(0, 8),
      declines: declines.slice(0, 5),
      injury,
    },
  };
}

/* ------------------------------------------------------------------ */
/* Scouts                                                              */
/* ------------------------------------------------------------------ */

export const SCOUT_COST = 40_000;
export const SCOUT_DELAY_MATCHDAYS = 2;

export interface ScoutStatus {
  state: "none" | "pending" | "ready";
  readyMatchday: number | null;
  label: string;
}

export function scoutStatus(save: LocalCareerSave, playerId: string): ScoutStatus {
  const entry = save.scouted?.[playerId];
  const season = normalizeSeason(save.season);
  if (!entry || entry.season !== season) {
    return { state: "none", readyMatchday: null, label: "Nessun osservatore inviato" };
  }
  if (save.matchday >= entry.readyMatchday) {
    return { state: "ready", readyMatchday: entry.readyMatchday, label: "Relazione pronta" };
  }
  return {
    state: "pending",
    readyMatchday: entry.readyMatchday,
    label: `Osservatore al lavoro: relazione alla giornata ${entry.readyMatchday}`,
  };
}

/** Send a scout to watch a player of another club. Returns the new save. */
export function sendScout(
  save: LocalCareerSave,
  playerId: string,
): { ok: boolean; message: string; save: LocalCareerSave } {
  const player = getPlayer(playerId);
  if (!player) {
    return { ok: false, message: "Giocatore non trovato.", save };
  }
  const clubId = getPlayerClubId(player, save.playerClubs);
  if (!clubId || clubId === save.clubId) {
    return { ok: false, message: "Puoi mandare un osservatore solo su giocatori di altri club.", save };
  }
  if (scoutStatus(save, playerId).state !== "none") {
    return { ok: true, message: `Osservatore già inviato su ${player.documented.name}.`, save };
  }
  const scoutLevel = staffLevel(save, "osservatore");
  const cost = Math.max(
    0,
    Math.round((SCOUT_COST * (1 - 0.2 * scoutLevel)) / 1000) * 1000,
  );
  const delay = Math.max(1, SCOUT_DELAY_MATCHDAYS - scoutLevel);
  if (save.transferBudget < cost) {
    return {
      ok: false,
      message: `Budget insufficiente: servono ${formatEuro(cost)} per l'osservatore.`,
      save,
    };
  }
  const season = normalizeSeason(save.season);
  const readyMatchday = save.matchday + delay;
  return {
    ok: true,
    message: `Osservatore inviato su ${player.documented.name}: relazione pronta dalla giornata ${readyMatchday}.`,
    save: {
      ...save,
      transferBudget: save.transferBudget - cost,
      scouted: {
        ...(save.scouted ?? {}),
        [playerId]: { season, readyMatchday },
      },
    },
  };
}

/* ------------------------------------------------------------------ */
/* Career goals                                                        */
/* ------------------------------------------------------------------ */

export interface CareerGoal {
  id: string;
  label: string;
  detail: string;
  done: boolean;
}

/** Long-term goals derived from the archived seasons and the current save. */
export function computeCareerGoals(save: LocalCareerSave): CareerGoal[] {
  const history = save.seasonHistory ?? [];
  const clubId = save.clubId;
  const wonLeague = history.some((entry) => entry.userPosition === 1);
  const wonCoppa = history.some((entry) =>
    (entry.cupWinners ?? []).some(
      (winner) =>
        isNationalCup(winner.competition) &&
        winner.clubId === (entry.userClubId ?? clubId),
    ),
  );
  const wonEurope = history.some((entry) =>
    (entry.cupWinners ?? []).some(
      (winner) =>
        !isNationalCup(winner.competition) &&
        winner.clubId === (entry.userClubId ?? clubId),
    ),
  );
  const topFourSeasons = history.filter((entry) => entry.userPosition <= 4).length;
  const totalPoints = history.reduce((sum, entry) => sum + entry.userPoints, 0);
  const clubs = new Set<string>(history.map((entry) => entry.userClubId ?? clubId));
  clubs.add(clubId);
  const promotedYouth = (save.youthAlumni?.length ?? 0) > 0;

  return [
    {
      id: "scudetto",
      label: "Vincere il campionato",
      detail: wonLeague ? "Titolo conquistato." : "Chiudi una stagione al 1° posto.",
      done: wonLeague,
    },
    {
      id: "coppa-italia",
      label: "Vincere la coppa nazionale",
      detail: wonCoppa ? "Coppa nazionale vinta." : "Vinci la coppa nazionale con la tua squadra.",
      done: wonCoppa,
    },
    {
      id: "coppa-europa",
      label: "Vincere una coppa europea",
      detail: wonEurope
        ? "Coppa europea vinta."
        : "Vinci Champions League, Europa League o Conference League.",
      done: wonEurope,
    },
    {
      id: "top-four",
      label: "3 stagioni tra le prime 4",
      detail: `${topFourSeasons}/3 stagioni chiuse tra le prime 4.`,
      done: topFourSeasons >= 3,
    },
    {
      id: "points",
      label: "300 punti in carriera",
      detail: `${Math.min(300, totalPoints)}/300 punti in campionato.`,
      done: totalPoints >= 300,
    },
    {
      id: "clubs",
      label: "Allenare due club diversi",
      detail:
        clubs.size >= 2
          ? `${clubs.size} club allenati.`
          : "Accetta un'offerta di un altro club a fine stagione.",
      done: clubs.size >= 2,
    },
    {
      id: "youth",
      label: "Promuovere un giovane della Primavera",
      detail: promotedYouth
        ? "Un ragazzo della Primavera è in prima squadra."
        : "Promuovi un ragazzo dalla Primavera.",
      done: promotedYouth,
    },
  ];
}

/* ------------------------------------------------------------------ */
/* Manager job offers                                                  */
/* ------------------------------------------------------------------ */

/**
 * Offers from other clubs after the season: only when the manager finished
 * well above the expectations of his club.
 */
export function generateManagerOffers(
  save: LocalCareerSave,
  userPosition: number,
  season: number,
): ManagerOffer[] {
  const league = leagueOfClubInfoForSave(save);
  const leagueId = league.id;
  const ownRank = clubStrengthRank(save.clubId, leagueId, league.clubs);
  const boost = ownRank - userPosition;
  if (boost < 3) return [];
  const candidates = league.clubs.filter((club) => {
    if (club.id === save.clubId) return false;
    return clubStrengthRank(club.id, leagueId, league.clubs) <= Math.max(1, ownRank - 1);
  }).sort((a, b) => clubStrengthRank(a.id, leagueId, league.clubs) - clubStrengthRank(b.id, leagueId, league.clubs));
  const wanted = Math.min(2, Math.max(1, Math.floor(boost / 3)));
  const picked: ManagerOffer[] = [];
  for (let index = 0; index < Math.min(wanted, candidates.length); index += 1) {
    const club = candidates[index];
    const objective = createSeasonObjective({
      clubId: club.id,
      season: season + 1,
      leagueId,
      clubs: league.clubs,
    });
    picked.push({
      clubId: club.id,
      reason: `Ti ha seguito: ${userPosition}° posto con ${getClub(save.clubId)?.documented.name ?? save.clubId} e un progetto ambizioso per te.`,
      targetPosition: objective.targetPosition,
    });
  }
  return picked;
}

/** Accept a job offer: the manager moves to the new club for next season. */
export function acceptManagerOffer(
  save: LocalCareerSave,
  clubId: string,
): LocalCareerSave {
  const club = getClub(clubId);
  if (!club) return save;
  const season = normalizeSeason(save.season);
  const finances = defaultFinancesForClub(clubId);
  let lineup: Record<string, string>;
  try {
    lineup = buildAutoLineup(
      clubId,
      save.tactics.formation,
      save.playerClubs,
      save.discipline,
      save.playerDevelopment,
      save.injuries,
    );
  } catch {
    lineup = buildAutoLineup(
      clubId,
      save.tactics.formation,
      save.playerClubs,
      undefined,
      save.playerDevelopment,
    );
  }
  return {
    ...save,
    clubId,
    name: `${save.managerName} — ${club.documented.name}`,
    lineup,
    transferBudget: finances.transferBudget,
    wageBudget: finances.wageBudget,
    club: clubLifeForNewClub(save, clubId),
    objective: createSeasonObjective({ clubId, season }),
    customization: defaultCustomizationForClub(clubId),
    youth: createInitialYouth({ clubId, season, careerSeed: save.careerSeed }),
    managerOffers: [],
    press: undefined,
    updatedAt: new Date().toISOString(),
  };
}

export function declineManagerOffers(save: LocalCareerSave): LocalCareerSave {
  return { ...save, managerOffers: [] };
}

/** Estimated market value helper re-exported for the market UI. */
export function playerValueForSave(save: LocalCareerSave, playerId: string): number {
  const player = getPlayer(playerId);
  if (!player) return 0;
  const base = estimateMarketValue(player, {
    season: normalizeSeason(save.season),
    ability: effectivePlayerAbility(player, save.playerDevelopment),
  });
  return adjustMarketValueForPerformance(base, save.seasonStats?.[playerId]);
}

/** Season label year used in the loan messages. */
export function seasonStartYearOf(save: LocalCareerSave): number {
  return seasonStartYear(normalizeSeason(save.season));
}
