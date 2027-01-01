/**
 * Club life features of the local career (kid-friendly PC Calcio style):
 * - staff: medico, preparatore, osservatore, fisioterapista, giardiniere
 * - club money: cash, tickets, season tickets, food, merchandising, wages
 * - individual training for up to three players
 * - summer training camp (ritiro) and pre-season friendlies
 * - real sacking when the board loses patience
 */
import {
  getClub,
  sanitizeLineupForClub,
  buildAutoLineup,
  getSquadForClub,
  simulateLocalFixture,
} from "./dataset";
import {
  computeStandings,
  normalizeSeason,
  type LocalFixture,
  type StoredMatchResult,
} from "./fixtures";
import { leagueInfo, leagueOfClub } from "./leagues";
import { lifeOf, stadiumAttendance } from "./managerLife";
import { formatEuro, userWageSpend } from "./transfers";
import type { MatchResult } from "../engine";
import type { LocalCareerSave } from "./storage";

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

/* ------------------------------------------------------------------ */
/* Staff                                                               */
/* ------------------------------------------------------------------ */

export type StaffRole =
  | "medico"
  | "preparatore"
  | "osservatore"
  | "fisioterapista"
  | "giardiniere";

export interface StaffRoleInfo {
  id: StaffRole;
  icon: string;
  label: string;
  description: string;
  effect: string;
}

export const STAFF_ROLES: readonly StaffRoleInfo[] = [
  {
    id: "medico",
    icon: "🩺",
    label: "Medico",
    description: "Previene gli infortuni dei giocatori.",
    effect: "-20% probabilità di infortunio in partita per livello.",
  },
  {
    id: "preparatore",
    icon: "🏋️",
    label: "Preparatore atletico",
    description: "Fa crescere i giocatori più in fretta.",
    effect: "+15% crescita nell'allenamento settimanale per livello.",
  },
  {
    id: "osservatore",
    icon: "🔎",
    label: "Osservatore",
    description: "Trova i rinforzi e osserva gli avversari.",
    effect: "-20% costo osservatore e relazione un giorno prima per livello.",
  },
  {
    id: "fisioterapista",
    icon: "💆",
    label: "Fisioterapista",
    description: "Accorcia i tempi di recupero dagli infortuni.",
    effect: "Infortuni più brevi di una giornata per livello.",
  },
  {
    id: "giardiniere",
    icon: "🌱",
    label: "Giardiniere",
    description: "Cura il campo: più spettatori e più morale.",
    effect: "+5% spettatori in casa per livello. Con livello 2 o più: +1 morale dopo le vittorie in casa.",
  },
];

export const MAX_STAFF_LEVEL = 3;
export const STAFF_UPGRADE_COSTS: readonly number[] = [300_000, 750_000, 1_500_000];
export const STAFF_WEEKLY_WAGES: readonly number[] = [15_000, 30_000, 50_000];

export function emptyStaff(): Record<StaffRole, number> {
  return {
    medico: 0,
    preparatore: 0,
    osservatore: 0,
    fisioterapista: 0,
    giardiniere: 0,
  };
}

export function staffRoleInfo(role: StaffRole): StaffRoleInfo {
  return STAFF_ROLES.find((item) => item.id === role) ?? STAFF_ROLES[0];
}

export function staffUpgradeCost(nextLevel: number): number {
  return STAFF_UPGRADE_COSTS[nextLevel - 1] ?? 0;
}

export function staffWeeklyWage(level: number): number {
  return STAFF_WEEKLY_WAGES[level - 1] ?? 0;
}

/* ------------------------------------------------------------------ */
/* Individual training                                                 */
/* ------------------------------------------------------------------ */

export type IndividualFocus = "attack" | "defense" | "fitness" | "technique";

export const INDIVIDUAL_FOCUS_ORDER: readonly IndividualFocus[] = [
  "attack",
  "defense",
  "fitness",
  "technique",
];

export const INDIVIDUAL_FOCUS_LABELS: Record<IndividualFocus, string> = {
  attack: "Attacco",
  defense: "Difesa",
  fitness: "Condizione",
  technique: "Tecnica",
};

export const INDIVIDUAL_FOCUS_DESCRIPTIONS: Record<IndividualFocus, string> = {
  attack: "Tiri, movimenti e conclusioni per segnare di più.",
  defense: "Marcature e posizione per difendere meglio.",
  fitness: "Corsa e resistenza per giocare più minuti.",
  technique: "Passaggi e controllo del pallone.",
};

export const MAX_INDIVIDUAL_PLAYERS = 3;

/* ------------------------------------------------------------------ */
/* Summer camp (ritiro) and friendlies                                 */
/* ------------------------------------------------------------------ */

export type RitiroOptionId = "montagna" | "mare" | "citta";

export interface RitiroOptionInfo {
  id: RitiroOptionId;
  icon: string;
  label: string;
  cost: number;
  moraleDelta: number;
  description: string;
}

export const RITIRO_OPTIONS: readonly RitiroOptionInfo[] = [
  {
    id: "montagna",
    icon: "🏔️",
    label: "Ritiro in montagna",
    cost: 400_000,
    moraleDelta: 8,
    description: "Aria buona e corsa: +8 morale a tutti i giocatori.",
  },
  {
    id: "mare",
    icon: "🏖️",
    label: "Ritiro al mare",
    cost: 250_000,
    moraleDelta: 5,
    description: "Sole e relax: +5 morale a tutti i giocatori.",
  },
  {
    id: "citta",
    icon: "🏙️",
    label: "Ritiro in città",
    cost: 0,
    moraleDelta: 2,
    description: "Si resta a casa: +2 morale a tutti i giocatori.",
  },
];

export interface FriendlyResult {
  opponentId: string;
  home: boolean;
  goalsFor: number;
  goalsAgainst: number;
}

export const MAX_FRIENDLIES = 3;

/* ------------------------------------------------------------------ */
/* Finances                                                            */
/* ------------------------------------------------------------------ */

export interface FinanceEntry {
  id: string;
  season: number;
  matchday: number;
  label: string;
  /** Positive income, negative expense. */
  amount: number;
  kind: "income" | "expense";
}

export interface FiredRecord {
  season: number;
  matchday: number;
  position: number;
  targetPosition: number;
  message: string;
}

export interface ClubLifeState {
  staff: Record<StaffRole, number>;
  cash: number;
  ledger: FinanceEntry[];
  individualTraining: Record<string, IndividualFocus>;
  ritiro?: { season: number; option: RitiroOptionId };
  friendlies: { season: number; results: FriendlyResult[] };
  fired?: FiredRecord;
}

const MAX_LEDGER_ENTRIES = 80;

/** Starting cash of a club, based on its reputation. */
export function initialCashForClub(clubId: string): number {
  const reputation = getClub(clubId)?.estimated.reputation ?? 10;
  return Math.max(
    500_000,
    Math.round((reputation * reputation * 60_000) / 10_000) * 10_000,
  );
}

export function emptyClubLife(clubId: string): ClubLifeState {
  return {
    staff: emptyStaff(),
    cash: initialCashForClub(clubId),
    ledger: [],
    individualTraining: {},
    friendlies: { season: 1, results: [] },
  };
}

function sanitizeStaff(raw: unknown): Record<StaffRole, number> {
  const staff = emptyStaff();
  if (typeof raw !== "object" || raw === null) return staff;
  const value = raw as Record<string, unknown>;
  for (const role of STAFF_ROLES) {
    const level = Number(value[role.id]);
    if (Number.isFinite(level)) {
      staff[role.id] = clamp(Math.floor(level), 0, MAX_STAFF_LEVEL);
    }
  }
  return staff;
}

function sanitizeLedger(raw: unknown): FinanceEntry[] {
  if (!Array.isArray(raw)) return [];
  const entries: FinanceEntry[] = [];
  for (const item of raw) {
    if (typeof item !== "object" || item === null) continue;
    const entry = item as Partial<FinanceEntry>;
    if (
      typeof entry.id !== "string" ||
      typeof entry.label !== "string" ||
      typeof entry.amount !== "number" ||
      !Number.isFinite(entry.amount)
    ) {
      continue;
    }
    entries.push({
      id: entry.id,
      season: normalizeSeason(entry.season),
      matchday: Math.max(0, Math.floor(Number(entry.matchday) || 0)),
      label: entry.label,
      amount: Math.round(entry.amount),
      kind: entry.amount >= 0 ? "income" : "expense",
    });
  }
  return entries.slice(-MAX_LEDGER_ENTRIES);
}

function sanitizeIndividualTraining(raw: unknown): Record<string, IndividualFocus> {
  const map: Record<string, IndividualFocus> = {};
  if (typeof raw !== "object" || raw === null) return map;
  for (const [playerId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (
      typeof value === "string" &&
      (INDIVIDUAL_FOCUS_ORDER as readonly string[]).includes(value)
    ) {
      map[playerId] = value as IndividualFocus;
    }
    if (Object.keys(map).length >= MAX_INDIVIDUAL_PLAYERS) break;
  }
  return map;
}

function sanitizeLife(raw: unknown, clubId: string): ClubLifeState {
  const empty = emptyClubLife(clubId);
  if (typeof raw !== "object" || raw === null) return empty;
  const value = raw as Partial<Record<keyof ClubLifeState, unknown>>;
  const cash =
    typeof value.cash === "number" && Number.isFinite(value.cash)
      ? Math.round(value.cash)
      : empty.cash;
  const ritiroRaw = value.ritiro as Partial<Record<string, unknown>> | undefined;
  const ritiro =
    ritiroRaw &&
    typeof ritiroRaw.season === "number" &&
    typeof ritiroRaw.option === "string" &&
    RITIRO_OPTIONS.some((option) => option.id === ritiroRaw.option)
      ? {
          season: normalizeSeason(ritiroRaw.season),
          option: ritiroRaw.option as RitiroOptionId,
        }
      : undefined;
  const friendliesRaw = value.friendlies as
    | Partial<Record<string, unknown>>
    | undefined;
  const results: FriendlyResult[] = [];
  if (friendliesRaw && Array.isArray(friendliesRaw.results)) {
    for (const item of friendliesRaw.results) {
      if (typeof item !== "object" || item === null) continue;
      const result = item as Partial<FriendlyResult>;
      if (
        typeof result.opponentId === "string" &&
        typeof result.home === "boolean" &&
        typeof result.goalsFor === "number" &&
        typeof result.goalsAgainst === "number"
      ) {
        results.push({
          opponentId: result.opponentId,
          home: result.home,
          goalsFor: Math.max(0, Math.floor(result.goalsFor)),
          goalsAgainst: Math.max(0, Math.floor(result.goalsAgainst)),
        });
      }
    }
  }
  const firedRaw = value.fired as Partial<Record<string, unknown>> | undefined;
  const fired =
    firedRaw &&
    typeof firedRaw.season === "number" &&
    typeof firedRaw.message === "string"
      ? {
          season: normalizeSeason(firedRaw.season),
          matchday: Math.max(0, Math.floor(Number(firedRaw.matchday) || 0)),
          position: Math.max(1, Math.floor(Number(firedRaw.position) || 1)),
          targetPosition: Math.max(
            1,
            Math.floor(Number(firedRaw.targetPosition) || 1),
          ),
          message: firedRaw.message,
        }
      : undefined;
  return {
    staff: sanitizeStaff(value.staff),
    cash,
    ledger: sanitizeLedger(value.ledger),
    individualTraining: sanitizeIndividualTraining(value.individualTraining),
    ...(ritiro ? { ritiro } : {}),
    friendlies: {
      season: friendliesRaw
        ? normalizeSeason(friendliesRaw.season)
        : normalizeSeason(1),
      results: results.slice(0, MAX_FRIENDLIES),
    },
    ...(fired ? { fired } : {}),
  };
}

export function clubLifeOf(save: LocalCareerSave): ClubLifeState {
  return sanitizeLife(save.club, save.clubId);
}

/** Fill the club life fields for older saves. */
export function ensureClubLife(save: LocalCareerSave): LocalCareerSave {
  const sanitized = sanitizeLife(save.club, save.clubId);
  return { ...save, club: sanitized };
}

/** Clean state for a manager who starts to coach a new club. */
export function clubLifeForNewClub(
  save: LocalCareerSave,
  clubId: string,
): ClubLifeState {
  return {
    ...clubLifeOf(save),
    cash: initialCashForClub(clubId),
    staff: emptyStaff(),
    ledger: [],
    individualTraining: {},
    friendlies: { season: normalizeSeason(save.season), results: [] },
    ritiro: undefined,
    fired: undefined,
  };
}

export function staffLevel(save: LocalCareerSave, role: StaffRole): number {
  return clubLifeOf(save).staff[role] ?? 0;
}

export function weeklyStaffCost(save: LocalCareerSave): number {
  const staff = clubLifeOf(save).staff;
  let total = 0;
  for (const role of STAFF_ROLES) {
    total += staffWeeklyWage(staff[role.id] ?? 0);
  }
  return total;
}

/* ------------------------------------------------------------------ */
/* Staff actions                                                       */
/* ------------------------------------------------------------------ */

function appendLedger(
  ledger: readonly FinanceEntry[],
  entries: readonly Omit<FinanceEntry, "id" | "kind">[],
): FinanceEntry[] {
  const next = [...ledger];
  entries.forEach((entry, index) => {
    next.push({
      ...entry,
      id: `fin-${entry.season}-${entry.matchday}-${next.length}-${index}`,
      kind: entry.amount >= 0 ? "income" : "expense",
    });
  });
  return next.slice(-MAX_LEDGER_ENTRIES);
}

export function hireOrUpgradeStaff(
  save: LocalCareerSave,
  role: StaffRole,
): { ok: boolean; message: string; save: LocalCareerSave } {
  const info = staffRoleInfo(role);
  const club = clubLifeOf(save);
  const current = club.staff[role] ?? 0;
  if (current >= MAX_STAFF_LEVEL) {
    return { ok: false, message: `${info.label} è già al livello massimo!`, save };
  }
  const nextLevel = current + 1;
  const cost = staffUpgradeCost(nextLevel);
  if (club.cash < cost) {
    return {
      ok: false,
      message: `${info.label} costa ${formatEuro(cost)}: in cassa hai ${formatEuro(club.cash)}.`,
      save,
    };
  }
  const season = normalizeSeason(save.season);
  const ledger = appendLedger(club.ledger, [
    {
      season,
      matchday: save.matchday,
      label: `${info.label} livello ${nextLevel}`,
      amount: -cost,
    },
  ]);
  return {
    ok: true,
    message: `${info.icon} ${info.label} arriva al livello ${nextLevel}!`,
    save: {
      ...save,
      club: {
        ...club,
        cash: club.cash - cost,
        staff: { ...club.staff, [role]: nextLevel },
        ledger,
      },
    },
  };
}

/* ------------------------------------------------------------------ */
/* Individual training actions                                         */
/* ------------------------------------------------------------------ */

export function setIndividualTraining(
  save: LocalCareerSave,
  playerId: string,
  focus: IndividualFocus | null,
): { ok: boolean; message: string; save: LocalCareerSave } {
  const club = clubLifeOf(save);
  const squad = getSquadForClub(save.clubId, save.playerClubs, save.playerDevelopment);
  const player = squad.find((item) => item.id === playerId);
  if (!player) {
    return { ok: false, message: "Giocatore non trovato nella tua rosa.", save };
  }
  const map = { ...club.individualTraining };
  if (focus === null) {
    if (!(playerId in map)) return { ok: true, message: "", save };
    delete map[playerId];
    return {
      ok: true,
      message: `${player.documented.name} non ha più un programma personale.`,
      save: { ...save, club: { ...club, individualTraining: map } },
    };
  }
  if (!(INDIVIDUAL_FOCUS_ORDER as readonly string[]).includes(focus)) {
    return { ok: false, message: "Allenamento non valido.", save };
  }
  if (!(playerId in map) && Object.keys(map).length >= MAX_INDIVIDUAL_PLAYERS) {
    return {
      ok: false,
      message: `Puoi seguire al massimo ${MAX_INDIVIDUAL_PLAYERS} giocatori alla volta.`,
      save,
    };
  }
  map[playerId] = focus;
  return {
    ok: true,
    message: `${player.documented.name}: allenamento individuale ${INDIVIDUAL_FOCUS_LABELS[focus]}.`,
    save: { ...save, club: { ...club, individualTraining: map } },
  };
}

/* ------------------------------------------------------------------ */
/* Ritiro and friendlies                                               */
/* ------------------------------------------------------------------ */

export function isPreSeason(save: LocalCareerSave): boolean {
  return (
    normalizeSeason(save.season) >= 1 &&
    save.matchday <= 1 &&
    Object.keys(save.results ?? {}).length === 0
  );
}

export function ritiroForSeason(save: LocalCareerSave): RitiroOptionInfo | null {
  const club = clubLifeOf(save);
  const season = normalizeSeason(save.season);
  if (!club.ritiro || club.ritiro.season !== season) return null;
  return RITIRO_OPTIONS.find((option) => option.id === club.ritiro?.option) ?? null;
}

export function canChooseRitiro(save: LocalCareerSave): boolean {
  return isPreSeason(save) && ritiroForSeason(save) === null;
}

export function chooseRitiro(
  save: LocalCareerSave,
  optionId: RitiroOptionId,
): { ok: boolean; message: string; save: LocalCareerSave } {
  const option = RITIRO_OPTIONS.find((item) => item.id === optionId);
  if (!option) return { ok: false, message: "Ritiro non valido.", save };
  if (!canChooseRitiro(save)) {
    return {
      ok: false,
      message:
        ritiroForSeason(save) !== null
          ? "Hai già scelto il ritiro di questa stagione."
          : "Il ritiro si sceglie prima della prima giornata di campionato.",
      save,
    };
  }
  const club = clubLifeOf(save);
  if (club.cash < option.cost) {
    return {
      ok: false,
      message: `${option.label} costa ${formatEuro(option.cost)}: in cassa hai ${formatEuro(club.cash)}.`,
      save,
    };
  }
  const season = normalizeSeason(save.season);
  const teamMorale = clamp(
    (typeof save.teamMorale === "number" && Number.isFinite(save.teamMorale)
      ? save.teamMorale
      : 70) + option.moraleDelta,
    0,
    100,
  );
  const life = lifeOf(save);
  const playerMorale: Record<string, number> = {};
  for (const [playerId, value] of Object.entries(life.playerMorale)) {
    playerMorale[playerId] = clamp(Math.round(value + option.moraleDelta), 0, 100);
  }
  const ledger =
    option.cost > 0
      ? appendLedger(club.ledger, [
          {
            season,
            matchday: 0,
            label: option.label,
            amount: -option.cost,
          },
        ])
      : club.ledger;
  return {
    ok: true,
    message: `${option.icon} ${option.label}: +${option.moraleDelta} morale a tutta la squadra!`,
    save: {
      ...save,
      teamMorale,
      life: { ...life, playerMorale },
      club: {
        ...club,
        cash: club.cash - option.cost,
        ledger,
        ritiro: { season, option: option.id },
      },
    },
  };
}

export function friendliesOfSeason(save: LocalCareerSave): FriendlyResult[] {
  const club = clubLifeOf(save);
  return club.friendlies.season === normalizeSeason(save.season)
    ? club.friendlies.results
    : [];
}

export function friendlyOpponents(save: LocalCareerSave) {
  const league = leagueInfo(leagueOfClub(save.clubId));
  return league.clubs.filter((club) => club.id !== save.clubId);
}

export function playFriendly(
  save: LocalCareerSave,
  opponentId: string,
): {
  ok: boolean;
  message: string;
  save: LocalCareerSave;
  result?: FriendlyResult;
  detail?: MatchResult | null;
} {
  const opponent = getClub(opponentId);
  if (!opponent || opponent.id === save.clubId) {
    return { ok: false, message: "Scegli un avversario valido.", save };
  }
  if (!isPreSeason(save)) {
    return {
      ok: false,
      message: "Le amichevoli si giocano prima della prima giornata di campionato.",
      save,
    };
  }
  const club = clubLifeOf(save);
  const season = normalizeSeason(save.season);
  const results = friendliesOfSeason(save);
  if (results.length >= MAX_FRIENDLIES) {
    return {
      ok: false,
      message: `Hai già giocato ${MAX_FRIENDLIES} amichevoli in questa stagione.`,
      save,
    };
  }
  const home = results.length % 2 === 0;
  const fixture: LocalFixture = {
    id: `friendly:s${season}:${results.length}:${home ? save.clubId : opponentId}:${home ? opponentId : save.clubId}`,
    matchday: 0,
    homeId: home ? save.clubId : opponentId,
    awayId: home ? opponentId : save.clubId,
  };
  let lineup: Record<string, string>;
  try {
    lineup = sanitizeLineupForClub({
      clubId: save.clubId,
      formation: save.tactics.formation,
      lineup: save.lineup,
      playerClubs: save.playerClubs,
      discipline: save.discipline,
      playerDevelopment: save.playerDevelopment,
      injuries: save.injuries,
    });
  } catch {
    lineup = buildAutoLineup(
      save.clubId,
      save.tactics.formation,
      save.playerClubs,
      save.discipline,
      save.playerDevelopment,
      save.injuries,
    );
  }
  const simulation = simulateLocalFixture({
    fixture,
    userClubId: save.clubId,
    userTactics: save.tactics,
    userLineup: lineup,
    seed: `${save.careerSeed}:friendly:s${season}`,
    playerClubs: save.playerClubs,
    discipline: save.discipline,
    injuries: save.injuries,
    playerDevelopment: save.playerDevelopment,
    userMorale:
      typeof save.teamMorale === "number" && Number.isFinite(save.teamMorale)
        ? save.teamMorale
        : 70,
    playerMorale: lifeOf(save).playerMorale,
  });
  const stored: StoredMatchResult = simulation.result;
  const goalsFor = home ? stored.homeGoals : stored.awayGoals;
  const goalsAgainst = home ? stored.awayGoals : stored.homeGoals;
  const result: FriendlyResult = {
    opponentId,
    home,
    goalsFor,
    goalsAgainst,
  };
  const moraleDelta = goalsFor > goalsAgainst ? 2 : goalsFor < goalsAgainst ? -1 : 0;
  const teamMorale = clamp(
    (typeof save.teamMorale === "number" && Number.isFinite(save.teamMorale)
      ? save.teamMorale
      : 70) + moraleDelta,
    0,
    100,
  );
  const clubInfo = getClub(save.clubId);
  const capacity = clubInfo?.documented.stadiumCapacity ?? 0;
  const reputation = clubInfo?.estimated.reputation ?? 10;
  const ticketPrice = 300 + reputation * 15;
  const life = lifeOf(save);
  let cashDelta = 0;
  let financeLabel = "";
  if (home) {
    const attendance = Math.min(
      capacity,
      Math.round(stadiumAttendance(capacity, life.stadiumLevel, life.fanMood) * 0.6),
    );
    cashDelta = attendance * Math.round(ticketPrice * 0.6);
    financeLabel = `Amichevole con ${opponent.documented.name}`;
  } else {
    cashDelta = -(50_000 + reputation * 3_000);
    financeLabel = `Trasferta amichevole con ${opponent.documented.name}`;
  }
  const ledger = appendLedger(club.ledger, [
    {
      season,
      matchday: 0,
      label: financeLabel,
      amount: cashDelta,
    },
  ]);
  const ownName = clubInfo?.documented.name ?? save.clubId;
  const scoreLine = home
    ? `${ownName} ${goalsFor} - ${goalsAgainst} ${opponent.documented.name}`
    : `${opponent.documented.name} ${goalsAgainst} - ${goalsFor} ${ownName}`;
  const outcomeText =
    goalsFor > goalsAgainst ? "Vittoria!" : goalsFor < goalsAgainst ? "Sconfitta." : "Pareggio.";
  return {
    ok: true,
    message: `Amichevole: ${scoreLine}. ${outcomeText}`,
    result,
    detail: simulation.detail,
    save: {
      ...save,
      teamMorale,
      club: {
        ...club,
        cash: club.cash + cashDelta,
        ledger,
        friendlies: { season, results: [...results, result] },
      },
    },
  };
}

/* ------------------------------------------------------------------ */
/* Finances                                                            */
/* ------------------------------------------------------------------ */

export function ticketPriceForClub(clubId: string): number {
  const reputation = getClub(clubId)?.estimated.reputation ?? 10;
  return 300 + reputation * 15;
}

/** Season tickets income at the start of a season (paid once per season). */
export function applySeasonFinances(save: LocalCareerSave): LocalCareerSave {
  const season = normalizeSeason(save.season);
  const club = clubLifeOf(save);
  if (
    club.ledger.some(
      (entry) =>
        entry.season === season &&
        entry.matchday === 0 &&
        entry.label === "Abbonamenti stagione",
    )
  ) {
    return save;
  }
  const clubInfo = getClub(save.clubId);
  const capacity = clubInfo?.documented.stadiumCapacity ?? 0;
  const ticketPrice = ticketPriceForClub(save.clubId);
  const amount = Math.round(capacity * 0.55 * ticketPrice);
  if (amount <= 0) return save;
  const ledger = appendLedger(club.ledger, [
    {
      season,
      matchday: 0,
      label: "Abbonamenti stagione",
      amount,
    },
  ]);
  return {
    ...save,
    club: { ...club, cash: club.cash + amount, ledger },
  };
}

/** Matchday income and expenses: tickets, food, merchandise, wages, staff. */
export function applyMatchdayFinances(
  save: LocalCareerSave,
  input: { isHome: boolean; matchday?: number },
): LocalCareerSave {
  const season = normalizeSeason(save.season);
  const club = clubLifeOf(save);
  const clubInfo = getClub(save.clubId);
  const capacity = clubInfo?.documented.stadiumCapacity ?? 0;
  const reputation = clubInfo?.estimated.reputation ?? 10;
  const life = lifeOf(save);
  const gardenLevel = staffLevel(save, "giardiniere");
  const baseAttendance = stadiumAttendance(capacity, life.stadiumLevel, life.fanMood);
  const attendance = input.isHome
    ? Math.min(
        capacity,
        Math.round(baseAttendance * (1 + 0.05 * gardenLevel)),
      )
    : 0;
  const matchday = input.matchday ?? save.matchday;
  const lines: { label: string; amount: number }[] = [];
  if (input.isHome) {
    lines.push({
      label: "Biglietti",
      amount: attendance * ticketPriceForClub(save.clubId),
    });
    lines.push({ label: "Ristorazione", amount: attendance * 6 });
  } else {
    lines.push({
      label: "Trasferta",
      amount: -(60_000 + reputation * 5_000),
    });
  }
  lines.push({
    label: "Merchandising",
    amount: reputation * reputation * 6_000,
  });
  const wages = userWageSpend(save);
  if (wages > 0) lines.push({ label: "Ingaggi", amount: -wages });
  const staffCost = weeklyStaffCost(save);
  if (staffCost > 0) lines.push({ label: "Staff", amount: -staffCost });

  const net = lines.reduce((sum, line) => sum + line.amount, 0);
  const ledger = appendLedger(
    club.ledger,
    lines.map((line) => ({
      season,
      matchday,
      label: line.label,
      amount: line.amount,
    })),
  );
  return {
    ...save,
    club: { ...club, cash: club.cash + net, ledger },
  };
}

export interface FinanceSummary {
  cash: number;
  income: number;
  expense: number;
  balance: number;
}

/** Current-season totals of the club balance sheet. */
export function financeSummary(save: LocalCareerSave): FinanceSummary {
  const season = normalizeSeason(save.season);
  const club = clubLifeOf(save);
  let income = 0;
  let expense = 0;
  for (const entry of club.ledger) {
    if (entry.season !== season) continue;
    if (entry.amount >= 0) income += entry.amount;
    else expense -= entry.amount;
  }
  return { cash: club.cash, income, expense, balance: income - expense };
}

/* ------------------------------------------------------------------ */
/* Sacking                                                             */
/* ------------------------------------------------------------------ */

export function isSaveFired(save: LocalCareerSave): boolean {
  return clubLifeOf(save).fired !== undefined;
}

export function firedRecordOf(save: LocalCareerSave): FiredRecord | null {
  return clubLifeOf(save).fired ?? null;
}

export function fireManager(
  save: LocalCareerSave,
  record: FiredRecord,
): LocalCareerSave {
  const club = clubLifeOf(save);
  if (club.fired) return save;
  return { ...save, club: { ...club, fired: record } };
}

/**
 * Mid-season sacking: after 27 matchdays, a manager who is far below the
 * board objective (more than 8 positions behind) is fired.
 */
export function maybeFireDuringSeason(
  save: LocalCareerSave,
  totalMatchdays: number,
): LocalCareerSave {
  if (isSaveFired(save)) return save;
  const objective = save.objective;
  if (!objective) return save;
  const played = save.matchday - 1;
  if (played < 27 || save.matchday > totalMatchdays) return save;
  if (Object.keys(save.results ?? {}).length === 0) return save;
  const league = leagueInfo(leagueOfClub(save.clubId));
  const standings = computeStandings(
    league.clubIds,
    league.fixtures,
    save.results ?? {},
  );
  const index = standings.findIndex((row) => row.clubId === save.clubId);
  if (index < 0) return save;
  const position = index + 1;
  if (position <= objective.targetPosition + 8) return save;
  return fireManager(save, {
    season: normalizeSeason(save.season),
    matchday: played,
    position,
    targetPosition: objective.targetPosition,
    message: `La società ti ha esonerato: sei ${position}° in ${league.name}, ma l'obiettivo era entro il ${objective.targetPosition}° posto.`,
  });
}

/** Deterministic friendly seed helper (exposed for tests). */
export function friendlySeed(save: LocalCareerSave, index: number): string {
  return `${hashString(`${save.careerSeed}:friendly:${normalizeSeason(save.season)}:${index}`)}`;
}
