/**
 * Kid-friendly "manager life" for the local career:
 * - manager avatar and talent
 * - stadium upgrades bought with stars
 * - fan mood and attendance
 * - team meeting before the match
 * - individual player morale with faces
 * - quiz of the manager
 */
import { getPlayerAge, getSquadForClub } from "./dataset";
import { normalizeSeason } from "./fixtures";
import { addCareerXp, managerLevel, progressOf } from "./gamification";
import { isUserDerby } from "./rivalries";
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
/* Manager avatars, talents and quiz                                   */
/* ------------------------------------------------------------------ */

export interface ManagerAvatar {
  id: string;
  icon: string;
  label: string;
  minLevel: number;
}

export const MANAGER_AVATARS: readonly ManagerAvatar[] = [
  { id: "professore", icon: "🧑‍🏫", label: "Il Professore", minLevel: 1 },
  { id: "cappellino", icon: "🧢", label: "Mister Cappellino", minLevel: 2 },
  { id: "leone", icon: "🦁", label: "Il Leone", minLevel: 3 },
  { id: "razzo", icon: "🚀", label: "Mister Razzo", minLevel: 5 },
  { id: "re", icon: "👑", label: "Re della panchina", minLevel: 7 },
  { id: "leggenda", icon: "🐐", label: "La Leggenda", minLevel: 10 },
];

export const DEFAULT_AVATAR_ID = MANAGER_AVATARS[0].id;

export function avatarOf(life: ManagerLifeState): ManagerAvatar {
  return (
    MANAGER_AVATARS.find((avatar) => avatar.id === life.avatar) ?? MANAGER_AVATARS[0]
  );
}

export function unlockedAvatars(level: number): ManagerAvatar[] {
  return MANAGER_AVATARS.filter((avatar) => avatar.minLevel <= level);
}

export type ManagerTalent = "attack" | "defense" | "youth";

export interface ManagerTalentInfo {
  id: ManagerTalent;
  icon: string;
  label: string;
  description: string;
}

export const MANAGER_TALENTS: readonly ManagerTalentInfo[] = [
  {
    id: "attack",
    icon: "⚽",
    label: "Attacco",
    description: "Con 2 o più gol segnati guadagni 1 stella in più e +2 morale.",
  },
  {
    id: "defense",
    icon: "🛡️",
    label: "Difesa",
    description: "Se non subisci gol guadagni 1 stella in più e +2 morale.",
  },
  {
    id: "youth",
    icon: "🌱",
    label: "Giovani",
    description: "I giocatori under 23 hanno morale più alto e +2 XP a partita.",
  },
];

export interface QuizQuestion {
  question: string;
  options: readonly string[];
  correct: number;
}

export const QUIZ_QUESTIONS: readonly QuizQuestion[] = [
  { question: "Quanti giocatori giocano in campo in una squadra?", options: ["9", "10", "11"], correct: 2 },
  { question: "Quanti minuti dura una partita di calcio?", options: ["60", "90", "120"], correct: 1 },
  { question: "Da quanti metri si tira un calcio di rigore?", options: ["10", "11", "12"], correct: 1 },
  { question: "Cosa riceve un giocatore con il cartellino rosso?", options: ["L'espulsione", "Un punto in più", "Un calcio d'angolo"], correct: 0 },
  { question: "Chi vince lo scudetto in Italia?", options: ["La squadra prima in classifica", "La vincitrice della Coppa Italia", "La squadra con più soldi"], correct: 0 },
  { question: "In che nazione si gioca la Serie A?", options: ["Italia", "Francia", "Spagna"], correct: 0 },
  { question: "Chi parla ai giornalisti prima della partita?", options: ["L'allenatore", "Il portiere", "L'arbitro"], correct: 0 },
  { question: "Cosa è il fuorigioco?", options: ["Un tipo di calcio d'angolo", "Un'infrazione in attacco", "Un fallo di mano"], correct: 1 },
];

export const QUIZ_REWARD_XP = 20;

/* ------------------------------------------------------------------ */
/* Stadium, fans, meetings                                             */
/* ------------------------------------------------------------------ */

export interface StadiumUpgrade {
  level: number;
  icon: string;
  label: string;
  cost: number;
  description: string;
}

export const STADIUM_LEVELS: readonly StadiumUpgrade[] = [
  {
    level: 1,
    icon: "🪑",
    label: "Tribune nuove",
    cost: 3,
    description: "Più posti e più tifo: +1 stella per ogni vittoria.",
  },
  {
    level: 2,
    icon: "☂️",
    label: "Copertura",
    cost: 6,
    description: "Pubblico al riparo: +2 stelle per vittoria e più tifosi.",
  },
  {
    level: 3,
    icon: "📺",
    label: "Maxischermo",
    cost: 12,
    description: "Stadio da Serie A: +1 morale dopo le vittorie in casa.",
  },
];

export const MAX_STADIUM_LEVEL = STADIUM_LEVELS.length;

export type MeetingTone = "carico" | "calmo" | "scherzoso";

export interface MeetingToneInfo {
  id: MeetingTone;
  icon: string;
  label: string;
  text: string;
  moraleDelta: number;
  reply: string;
}

export const MEETING_TONES: readonly MeetingToneInfo[] = [
  {
    id: "carico",
    icon: "🔥",
    label: "Carico",
    text: "«Oggi si lotta su ogni pallone!»",
    moraleDelta: 5,
    reply: "«Mister, siamo carichi!»",
  },
  {
    id: "calmo",
    icon: "🧘",
    label: "Calmo",
    text: "«Testa fredda e niente fretta: giochiamo come sappiamo.»",
    moraleDelta: 3,
    reply: "«Ok mister, giochiamo con calma.»",
  },
  {
    id: "scherzoso",
    icon: "😄",
    label: "Scherzoso",
    text: "«Se vinciamo offro io il gelato a tutti!»",
    moraleDelta: 4,
    reply: "«Ahah, allora vinciamo per forza!»",
  },
];

export interface ManagerLifeState {
  avatar: string;
  talent: ManagerTalent | null;
  stadiumLevel: number;
  stars: number;
  fanMood: number;
  playerMorale: Record<string, number>;
  meeting?: { season: number; matchday: number; tone: MeetingTone };
  quiz?: { season: number; matchday: number; correct: boolean };
}

export function emptyLife(): ManagerLifeState {
  return {
    avatar: DEFAULT_AVATAR_ID,
    talent: null,
    stadiumLevel: 0,
    stars: 0,
    fanMood: 50,
    playerMorale: {},
  };
}

function nonNegative(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;
}

function sanitizeMoraleMap(raw: unknown): Record<string, number> {
  const map: Record<string, number> = {};
  if (typeof raw !== "object" || raw === null) return map;
  for (const [playerId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === "number" && Number.isFinite(value)) {
      map[playerId] = clamp(Math.round(value), 0, 100);
    }
  }
  return map;
}

function sanitizeLife(raw: unknown): ManagerLifeState | null {
  if (typeof raw !== "object" || raw === null) return null;
  const value = raw as Partial<Record<keyof ManagerLifeState, unknown>>;
  const avatar =
    typeof value.avatar === "string" &&
    MANAGER_AVATARS.some((item) => item.id === value.avatar)
      ? value.avatar
      : DEFAULT_AVATAR_ID;
  const talent =
    typeof value.talent === "string" &&
    MANAGER_TALENTS.some((item) => item.id === value.talent)
      ? (value.talent as ManagerTalent)
      : null;
  const meetingRaw = value.meeting as Partial<Record<string, unknown>> | undefined;
  const meeting =
    meetingRaw &&
    typeof meetingRaw.season === "number" &&
    typeof meetingRaw.matchday === "number" &&
    typeof meetingRaw.tone === "string" &&
    MEETING_TONES.some((tone) => tone.id === meetingRaw.tone)
      ? {
          season: Math.floor(meetingRaw.season),
          matchday: Math.floor(meetingRaw.matchday),
          tone: meetingRaw.tone as MeetingTone,
        }
      : undefined;
  const quizRaw = value.quiz as Partial<Record<string, unknown>> | undefined;
  const quiz =
    quizRaw &&
    typeof quizRaw.season === "number" &&
    typeof quizRaw.matchday === "number"
      ? {
          season: Math.floor(quizRaw.season),
          matchday: Math.floor(quizRaw.matchday),
          correct: quizRaw.correct === true,
        }
      : undefined;
  return {
    avatar,
    talent,
    stadiumLevel: clamp(nonNegative(value.stadiumLevel), 0, MAX_STADIUM_LEVEL),
    stars: nonNegative(value.stars),
    fanMood: clamp(
      typeof value.fanMood === "number" && Number.isFinite(value.fanMood)
        ? Math.round(value.fanMood)
        : 50,
      0,
      100,
    ),
    playerMorale: sanitizeMoraleMap(value.playerMorale),
    ...(meeting ? { meeting } : {}),
    ...(quiz ? { quiz } : {}),
  };
}

export function lifeOf(save: LocalCareerSave): ManagerLifeState {
  return sanitizeLife(save.life) ?? emptyLife();
}

/** Fill the manager life for older saves, starting from morale and wins. */
export function ensureManagerLife(save: LocalCareerSave): LocalCareerSave {
  const existing = sanitizeLife(save.life);
  const squad = getSquadForClub(
    save.clubId,
    save.playerClubs,
    save.playerDevelopment,
  );
  if (existing) {
    const playerMorale: Record<string, number> = {};
    for (const player of squad) {
      playerMorale[player.id] = playerMoraleOf(existing, player.id);
    }
    return { ...save, life: { ...existing, playerMorale } };
  }
  const teamMorale = clamp(
    typeof save.teamMorale === "number" && Number.isFinite(save.teamMorale)
      ? Math.round(save.teamMorale)
      : 70,
    0,
    100,
  );
  const progress = progressOf(save);
  const seeded: ManagerLifeState = {
    ...emptyLife(),
    stars: Math.min(20, Math.floor(progress.wins / 5)),
    fanMood: clamp(teamMorale, 20, 90),
    playerMorale: Object.fromEntries(
      squad.map((player) => [player.id, teamMorale]),
    ),
  };
  return { ...save, life: seeded };
}

export function playerMoraleOf(life: ManagerLifeState, playerId: string): number {
  const value = life.playerMorale[playerId];
  return typeof value === "number" && Number.isFinite(value)
    ? clamp(Math.round(value), 0, 100)
    : 70;
}

export function moraleFace(value: number): { icon: string; label: string } {
  if (value >= 80) return { icon: "😄", label: "Felice" };
  if (value >= 60) return { icon: "🙂", label: "Tranquillo" };
  if (value >= 40) return { icon: "😐", label: "Giù di morale" };
  return { icon: "😟", label: "Triste" };
}

export function fanFace(value: number): { icon: string; label: string } {
  if (value >= 80) return { icon: "🤩", label: "Tifosi entusiasti" };
  if (value >= 60) return { icon: "😄", label: "Tifosi felici" };
  if (value >= 40) return { icon: "🙂", label: "Tifosi tranquilli" };
  if (value >= 20) return { icon: "😐", label: "Tifosi delusi" };
  return { icon: "😟", label: "Tifosi arrabbiati" };
}

/** Estimated seats filled at the user's stadium. */
export function stadiumAttendance(
  capacity: number,
  stadiumLevel: number,
  fanMood: number,
): number {
  if (!Number.isFinite(capacity) || capacity <= 0) return 0;
  const fill = clamp(0.7 + fanMood / 500 + stadiumLevel * 0.05, 0.5, 1);
  const seats = Math.min(capacity, Math.round((capacity * fill) / 100) * 100);
  return Math.max(0, seats);
}

/* ------------------------------------------------------------------ */
/* Actions                                                             */
/* ------------------------------------------------------------------ */

export function setManagerAvatar(
  save: LocalCareerSave,
  avatarId: string,
): LocalCareerSave {
  const level = managerLevel(progressOf(save).xp).level;
  const avatar = MANAGER_AVATARS.find((item) => item.id === avatarId);
  if (!avatar || avatar.minLevel > level) return save;
  return { ...save, life: { ...lifeOf(save), avatar: avatar.id } };
}

export function setManagerTalent(
  save: LocalCareerSave,
  talent: ManagerTalent,
): LocalCareerSave {
  if (!MANAGER_TALENTS.some((item) => item.id === talent)) return save;
  return { ...save, life: { ...lifeOf(save), talent } };
}

export function upgradeStadium(save: LocalCareerSave): {
  save: LocalCareerSave;
  ok: boolean;
  message: string;
} {
  const life = lifeOf(save);
  const next = STADIUM_LEVELS[life.stadiumLevel];
  if (!next) {
    return { save, ok: false, message: "Lo stadio è già al massimo!" };
  }
  if (life.stars < next.cost) {
    return {
      save,
      ok: false,
      message: `Servono ${next.cost} stelle: ne hai ${life.stars}.`,
    };
  }
  return {
    save: {
      ...save,
      life: {
        ...life,
        stars: life.stars - next.cost,
        stadiumLevel: life.stadiumLevel + 1,
      },
    },
    ok: true,
    message: `Stadio migliorato: ${next.label}!`,
  };
}

export function hasMeetingThisMatchday(save: LocalCareerSave): boolean {
  const life = lifeOf(save);
  return (
    life.meeting !== undefined &&
    life.meeting.season === normalizeSeason(save.season) &&
    life.meeting.matchday === save.matchday
  );
}

/** Talk with the players before the match: changes morale, once per matchday. */
export function holdTeamMeeting(
  save: LocalCareerSave,
  tone: MeetingTone,
): LocalCareerSave {
  const option = MEETING_TONES.find((item) => item.id === tone);
  if (!option) return save;
  if (hasMeetingThisMatchday(save)) return save;
  const life = lifeOf(save);
  const season = normalizeSeason(save.season);
  const playerMorale: Record<string, number> = {};
  for (const [playerId, value] of Object.entries(life.playerMorale)) {
    playerMorale[playerId] = clamp(value + Math.max(2, option.moraleDelta - 1), 0, 100);
  }
  const teamMorale = clamp(
    (typeof save.teamMorale === "number" && Number.isFinite(save.teamMorale)
      ? save.teamMorale
      : 70) + option.moraleDelta,
    0,
    100,
  );
  return {
    ...save,
    teamMorale,
    life: {
      ...life,
      playerMorale,
      meeting: { season, matchday: save.matchday, tone },
    },
  };
}

export interface QuizView {
  question: string;
  options: readonly string[];
  correct: number;
  season: number;
  matchday: number;
  answered: boolean;
  correctAnswer: number | null;
}

function quizQuestionFor(save: LocalCareerSave): QuizQuestion {
  const season = normalizeSeason(save.season);
  const index =
    hashString(`${save.careerSeed}:quiz:s${season}:m${save.matchday}`) %
    QUIZ_QUESTIONS.length;
  return QUIZ_QUESTIONS[index];
}

export function quizViewForSave(save: LocalCareerSave): QuizView {
  const season = normalizeSeason(save.season);
  const question = quizQuestionFor(save);
  const life = lifeOf(save);
  const entry = life.quiz;
  const answered =
    entry !== undefined &&
    entry.season === season &&
    entry.matchday === save.matchday;
  return {
    question: question.question,
    options: question.options,
    correct: question.correct,
    season,
    matchday: save.matchday,
    answered,
    correctAnswer: answered ? question.correct : null,
  };
}

export function answerManagerQuiz(
  save: LocalCareerSave,
  optionIndex: number,
): { save: LocalCareerSave; correct: boolean; alreadyAnswered: boolean } {
  const view = quizViewForSave(save);
  if (view.answered) {
    return { save, correct: false, alreadyAnswered: true };
  }
  const correct = Math.floor(optionIndex) === view.correct;
  const life = lifeOf(save);
  const withAnswer: LocalCareerSave = {
    ...save,
    life: {
      ...life,
      quiz: { season: view.season, matchday: view.matchday, correct },
    },
  };
  return {
    save: correct ? addCareerXp(withAnswer, QUIZ_REWARD_XP) : withAnswer,
    correct,
    alreadyAnswered: false,
  };
}

/* ------------------------------------------------------------------ */
/* Matchday and season updates                                         */
/* ------------------------------------------------------------------ */

export interface LifeMatchdayInput {
  outcome: "win" | "draw" | "loss";
  goalsFor: number;
  goalsAgainst: number;
  isHome: boolean;
  playedPlayerIds: readonly string[];
  scorers: readonly string[];
  /** Opponent club id, used to detect derbies. */
  opponentClubId?: string;
}

/** Update player morale, fan mood and stars after a league match. */
export function applyLifeMatchday(
  save: LocalCareerSave,
  input: LifeMatchdayInput,
): LocalCareerSave {
  const life = lifeOf(save);
  const season = normalizeSeason(save.season);
  const squad = getSquadForClub(
    save.clubId,
    save.playerClubs,
    save.playerDevelopment,
  );
  const played = new Set(input.playedPlayerIds);
  const scorers = new Set(input.scorers);
  const playerMorale: Record<string, number> = {};
  for (const player of squad) {
    const previous = playerMoraleOf(life, player.id);
    let delta = 0;
    const didPlay = played.has(player.id);
    if (input.outcome === "win") delta += didPlay ? 4 : 1;
    else if (input.outcome === "draw") delta += didPlay ? 2 : 0;
    else delta += didPlay ? -1 : -3;
    if (scorers.has(player.id)) delta += 3;
    const age = getPlayerAge(player, season);
    if (life.talent === "youth" && age !== undefined && age <= 23) delta += 2;
    if (life.talent === "defense" && didPlay && input.goalsAgainst === 0) delta += 1;
    playerMorale[player.id] = clamp(Math.round(previous + delta), 0, 100);
  }

  const derby = input.opponentClubId
    ? isUserDerby(save.clubId, input.opponentClubId)
    : false;
  const baseFanDelta =
    input.outcome === "win"
      ? 6 + (input.isHome ? 2 : 0)
      : input.outcome === "draw"
        ? 1
        : -7;
  // A derby moves the crowd much more than a normal match.
  const fanDelta = derby
    ? input.outcome === "win"
      ? baseFanDelta + 6
      : input.outcome === "draw"
        ? 2
        : baseFanDelta - 6
    : baseFanDelta;
  const fanMood = clamp(life.fanMood + fanDelta, 0, 100);

  let stars = 0;
  if (input.outcome === "win") {
    stars += 1;
    if (derby) stars += 1;
    if (life.stadiumLevel >= 1) stars += 1;
    if (life.stadiumLevel >= 2) stars += 1;
  }
  if (life.talent === "attack" && input.goalsFor >= 2) stars += 1;
  if (life.talent === "defense" && input.goalsAgainst === 0) stars += 1;

  let moraleDelta = 0;
  if (life.talent === "attack" && input.goalsFor >= 2) moraleDelta += 2;
  if (life.talent === "defense" && input.goalsAgainst === 0) moraleDelta += 2;
  if (life.stadiumLevel >= 3 && input.outcome === "win" && input.isHome) {
    moraleDelta += 1;
  }

  const baseTeamMorale =
    typeof save.teamMorale === "number" && Number.isFinite(save.teamMorale)
      ? save.teamMorale
      : 70;
  const withLife: LocalCareerSave = {
    ...save,
    ...(moraleDelta !== 0
      ? { teamMorale: clamp(baseTeamMorale + moraleDelta, 0, 100) }
      : {}),
    life: {
      ...life,
      fanMood,
      stars: life.stars + stars,
      playerMorale,
    },
  };
  return life.talent === "youth" ? addCareerXp(withLife, 2) : withLife;
}

/** Cup match of the user: a win gives one star and lifts the fans. */
export function applyLifeCupResult(
  save: LocalCareerSave,
  won: boolean,
): LocalCareerSave {
  const life = lifeOf(save);
  return {
    ...save,
    life: {
      ...life,
      fanMood: clamp(life.fanMood + (won ? 4 : -3), 0, 100),
      stars: life.stars + (won ? 1 : 0),
    },
  };
}

/** End of season: trophies give stars and make the fans happy. */
export function applyLifeSeason(
  save: LocalCareerSave,
  result: { champion: boolean; cupsWon: number; objectiveReached: boolean },
): LocalCareerSave {
  const life = lifeOf(save);
  const cupsWon = Math.max(0, Math.floor(result.cupsWon));
  const fanDelta =
    (result.champion ? 15 : 0) + cupsWon * 8 + (result.objectiveReached ? 6 : 0);
  const starDelta =
    (result.champion ? 5 : 0) + cupsWon * 3 + (result.objectiveReached ? 2 : 0);
  return {
    ...save,
    life: {
      ...life,
      fanMood: clamp(life.fanMood + fanDelta, 0, 100),
      stars: life.stars + starDelta,
      // A new season starts with everyone in a good mood.
      playerMorale: {},
    },
  };
}
