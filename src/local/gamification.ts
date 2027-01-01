/**
 * Light career gamification: manager XP, levels and unlockable badges derived
 * from what the user does on the pitch and in the market.
 */
import type { LocalCareerSave } from "./storage";

export interface CareerProgressState {
  /** Total experience points earned in the career. */
  xp: number;
  matches: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  cleanSheets: number;
  /** Current winning streak (league matches). */
  streak: number;
  bestStreak: number;
  titles: number;
  cups: number;
  /** Ids of unlocked badges. */
  badges: string[];
}

export const XP_PER_LEVEL = 400;

const LEVEL_TITLES: readonly { min: number; title: string }[] = [
  { min: 16, title: "Leggenda della panchina" },
  { min: 11, title: "Top manager" },
  { min: 7, title: "Mister di Serie A" },
  { min: 4, title: "Mister esperto" },
  { min: 2, title: "Allenatore" },
  { min: 1, title: "Esordiente" },
];

export interface ManagerLevel {
  level: number;
  title: string;
  xpIntoLevel: number;
  xpForNextLevel: number;
  /** Progress to the next level, 0..1. */
  progress: number;
}

export function managerLevel(xp: number): ManagerLevel {
  const safeXp = Number.isFinite(xp) && xp > 0 ? Math.floor(xp) : 0;
  const level = 1 + Math.floor(safeXp / XP_PER_LEVEL);
  const xpIntoLevel = safeXp % XP_PER_LEVEL;
  const title = LEVEL_TITLES.find((item) => level >= item.min)?.title ?? "Esordiente";
  return {
    level,
    title,
    xpIntoLevel,
    xpForNextLevel: XP_PER_LEVEL,
    progress: xpIntoLevel / XP_PER_LEVEL,
  };
}

export interface CareerBadgeDefinition {
  id: string;
  icon: string;
  title: string;
  description: string;
}

export const CAREER_BADGES: readonly CareerBadgeDefinition[] = [
  { id: "debut", icon: "🎬", title: "Al debutto", description: "Gioca la prima partita di campionato." },
  { id: "first-win", icon: "⚽", title: "Prima vittoria", description: "Vinci una partita di campionato." },
  { id: "streak3", icon: "🔥", title: "In serie", description: "Vinci 3 partite di fila." },
  { id: "streak5", icon: "⚡", title: "Corsa da titolo", description: "Vinci 5 partite di fila." },
  { id: "goals50", icon: "🎯", title: "Macchina da gol", description: "Segna 50 gol in carriera." },
  { id: "clean10", icon: "🧤", title: "Diga", description: "Chiudi 10 partite senza subire gol." },
  { id: "youth1", icon: "🌱", title: "Lancio giovani", description: "Promuovi un ragazzo dalla Primavera." },
  { id: "market5", icon: "💼", title: "Mercato attivo", description: "Chiudi 5 acquisti o tesseramenti." },
  { id: "cup1", icon: "🥇", title: "Coppa in bacheca", description: "Vinci una coppa." },
  { id: "title1", icon: "🏆", title: "Campione d'Italia", description: "Vinci lo scudetto." },
  { id: "title3", icon: "👑", title: "Dinastia", description: "Vinci 3 scudetti." },
  { id: "iron", icon: "🛡️", title: "Di lungo corso", description: "Gioca 100 partite di campionato." },
  { id: "season10", icon: "📅", title: "Un decennio", description: "Raggiungi la decima stagione." },
  { id: "level5", icon: "⭐", title: "Mister affermato", description: "Raggiungi il livello 5." },
];

export interface CareerBadge extends CareerBadgeDefinition {
  earned: boolean;
}

export function emptyProgress(): CareerProgressState {
  return {
    xp: 0,
    matches: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    cleanSheets: 0,
    streak: 0,
    bestStreak: 0,
    titles: 0,
    cups: 0,
    badges: [],
  };
}

function nonNegative(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;
}

function sanitizeProgress(raw: unknown): CareerProgressState | null {
  if (typeof raw !== "object" || raw === null) return null;
  const value = raw as Partial<Record<keyof CareerProgressState, unknown>>;
  if (typeof value.xp !== "number" || !Number.isFinite(value.xp)) return null;
  return {
    xp: nonNegative(value.xp),
    matches: nonNegative(value.matches),
    wins: nonNegative(value.wins),
    draws: nonNegative(value.draws),
    losses: nonNegative(value.losses),
    goalsFor: nonNegative(value.goalsFor),
    goalsAgainst: nonNegative(value.goalsAgainst),
    cleanSheets: nonNegative(value.cleanSheets),
    streak: nonNegative(value.streak),
    bestStreak: nonNegative(value.bestStreak),
    titles: nonNegative(value.titles),
    cups: nonNegative(value.cups),
    badges: Array.isArray(value.badges)
      ? value.badges.filter((item): item is string => typeof item === "string")
      : [],
  };
}

function unlockedBadgeIds(
  save: LocalCareerSave,
  progress: CareerProgressState,
): string[] {
  const signings = (save.transferLog ?? []).filter(
    (entry) => entry.type === "buy" || entry.type === "free-agent",
  ).length;
  const youthPromoted = save.youthAlumni?.length ?? 0;
  const level = managerLevel(progress.xp).level;
  const season = save.season ?? 1;
  const earned = new Set<string>();
  const check = (id: string, condition: boolean) => {
    if (condition) earned.add(id);
  };
  check("debut", progress.matches >= 1);
  check("first-win", progress.wins >= 1);
  check("streak3", progress.bestStreak >= 3);
  check("streak5", progress.bestStreak >= 5);
  check("goals50", progress.goalsFor >= 50);
  check("clean10", progress.cleanSheets >= 10);
  check("youth1", youthPromoted >= 1);
  check("market5", signings >= 5);
  check("cup1", progress.cups >= 1);
  check("title1", progress.titles >= 1);
  check("title3", progress.titles >= 3);
  check("iron", progress.matches >= 100);
  check("season10", season >= 10);
  check("level5", level >= 5);
  return [...earned];
}

export function careerBadges(
  save: LocalCareerSave,
  progress: CareerProgressState,
): CareerBadge[] {
  const earned = new Set(unlockedBadgeIds(save, progress));
  return CAREER_BADGES.map((badge) => ({ ...badge, earned: earned.has(badge.id) }));
}

export function progressOf(save: LocalCareerSave): CareerProgressState {
  return sanitizeProgress(save.progress) ?? emptyProgress();
}

/** Add XP (for example from the manager quiz) and refresh the badges. */
export function addCareerXp(save: LocalCareerSave, amount: number): LocalCareerSave {
  const gain = Math.max(0, Math.floor(amount));
  if (gain === 0) return save;
  const progress = progressOf(save);
  const next: CareerProgressState = { ...progress, xp: progress.xp + gain };
  return {
    ...save,
    progress: { ...next, badges: unlockedBadgeIds(save, next) },
  };
}

/** Add the progress field to older saves, starting from the season history. */
export function ensureProgressState(save: LocalCareerSave): LocalCareerSave {
  const existing = sanitizeProgress(save.progress);
  if (existing) {
    return {
      ...save,
      progress: { ...existing, badges: unlockedBadgeIds(save, existing) },
    };
  }
  const history = save.seasonHistory ?? [];
  const titles = history.filter((entry) => entry.userPosition === 1).length;
  const cups = history.reduce(
    (total, entry) =>
      total +
      (entry.cupWinners ?? []).filter((winner) => winner.clubId === entry.userClubId)
        .length,
    0,
  );
  const seeded: CareerProgressState = {
    ...emptyProgress(),
    xp:
      history.reduce(
        (total, entry) =>
          total + entry.userPoints * 4 + (entry.objective?.reached ? 100 : 0),
        0,
      ) +
      titles * 500 +
      cups * 250,
    matches: history.length * 38,
    goalsFor: history.reduce((total, entry) => total + entry.userGoalsFor, 0),
    goalsAgainst: history.reduce((total, entry) => total + entry.userGoalsAgainst, 0),
    titles,
    cups,
  };
  return {
    ...save,
    progress: { ...seeded, badges: unlockedBadgeIds(save, seeded) },
  };
}

/** Update XP, counters and badges after a league match. */
export function applyMatchProgress(
  save: LocalCareerSave,
  result: { goalsFor: number; goalsAgainst: number },
): LocalCareerSave {
  const progress = progressOf(save);
  const win = result.goalsFor > result.goalsAgainst;
  const draw = result.goalsFor === result.goalsAgainst;
  const streak = win ? progress.streak + 1 : 0;
  const xpGain =
    (win ? 30 : draw ? 12 : 4) +
    result.goalsFor * 3 +
    (result.goalsAgainst === 0 ? 5 : 0) +
    (streak >= 3 ? 10 : 0);
  const next: CareerProgressState = {
    ...progress,
    xp: progress.xp + xpGain,
    matches: progress.matches + 1,
    wins: progress.wins + (win ? 1 : 0),
    draws: progress.draws + (draw ? 1 : 0),
    losses: progress.losses + (win || draw ? 0 : 1),
    goalsFor: progress.goalsFor + result.goalsFor,
    goalsAgainst: progress.goalsAgainst + result.goalsAgainst,
    cleanSheets: progress.cleanSheets + (result.goalsAgainst === 0 ? 1 : 0),
    streak,
    bestStreak: Math.max(progress.bestStreak, streak),
  };
  return {
    ...save,
    progress: { ...next, badges: unlockedBadgeIds(save, next) },
  };
}

/** Update XP, titles, cups and badges when a season ends. */
export function applySeasonProgress(
  save: LocalCareerSave,
  result: { champion: boolean; cupsWon: number; objectiveReached: boolean },
): LocalCareerSave {
  const progress = progressOf(save);
  const cupsWon = Math.max(0, Math.floor(result.cupsWon));
  const xpGain =
    (result.champion ? 500 : 0) + cupsWon * 250 + (result.objectiveReached ? 120 : 0);
  const next: CareerProgressState = {
    ...progress,
    xp: progress.xp + xpGain,
    titles: progress.titles + (result.champion ? 1 : 0),
    cups: progress.cups + cupsWon,
  };
  return {
    ...save,
    progress: { ...next, badges: unlockedBadgeIds(save, next) },
  };
}
