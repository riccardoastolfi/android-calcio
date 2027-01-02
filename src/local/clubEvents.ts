/**
 * Small surprise events of the club life. They add flavour to the season and
 * give a tiny boost to fans, morale or stars. Everything is deterministic
 * from the career seed.
 */
import { normalizeSeason } from "./fixtures";
import { lifeOf } from "./managerLife";
import type { LocalCareerSave } from "./storage";

export interface ClubEventEntry {
  id: string;
  season: number;
  matchday: number;
  icon: string;
  title: string;
  text: string;
  effectText: string;
}

interface ClubEventTemplate {
  icon: string;
  title: string;
  text: string;
  fanDelta: number;
  moraleDelta: number;
  starDelta: number;
}

const TEMPLATES: readonly ClubEventTemplate[] = [
  {
    icon: "🎬",
    title: "Tifoso famoso",
    text: "Un attore famoso ha guardato la partita in tribuna e ha cantato con i tifosi.",
    fanDelta: 4,
    moraleDelta: 0,
    starDelta: 0,
  },
  {
    icon: "👋",
    title: "Visita di una bandiera",
    text: "Una vecchia bandiera del club è passata a salutare la squadra in spogliatoio.",
    fanDelta: 2,
    moraleDelta: 3,
    starDelta: 0,
  },
  {
    icon: "🍽️",
    title: "Cena di squadra",
    text: "La società ha organizzato una cena per tutto il gruppo. C'è aria di festa.",
    fanDelta: 1,
    moraleDelta: 4,
    starDelta: 0,
  },
  {
    icon: "🏫",
    title: "Scuola allo stadio",
    text: "Una classe ha visitato lo stadio e ha preparato un striscione per la squadra.",
    fanDelta: 4,
    moraleDelta: 1,
    starDelta: 1,
  },
  {
    icon: "🎨",
    title: "Murales dei tifosi",
    text: "I tifosi hanno dipinto un murales enorme con il tuo ritratto vicino allo stadio.",
    fanDelta: 5,
    moraleDelta: 0,
    starDelta: 1,
  },
  {
    icon: "🚌",
    title: "Pullman speciale",
    text: "Un gruppo di tifosi ha preparato un pullman speciale per la prossima trasferta.",
    fanDelta: 3,
    moraleDelta: 1,
    starDelta: 0,
  },
  {
    icon: "🐶",
    title: "Mascotte in campo",
    text: "La mascotte del club ha fatto il giro di campo con i bambini prima dell'allenamento.",
    fanDelta: 2,
    moraleDelta: 2,
    starDelta: 1,
  },
  {
    icon: "🎂",
    title: "Compleanno del club",
    text: "Il club festeggia un altro anno di storia con una torta gigante a bordo campo.",
    fanDelta: 4,
    moraleDelta: 2,
    starDelta: 0,
  },
];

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

function effectTextOf(template: ClubEventTemplate): string {
  const parts: string[] = [];
  if (template.fanDelta) parts.push(`Tifosi +${template.fanDelta}`);
  if (template.moraleDelta) parts.push(`Morale +${template.moraleDelta}`);
  if (template.starDelta) parts.push(`+${template.starDelta} ⭐`);
  return parts.join(" · ");
}

/**
 * Roll the surprise event of a played matchday. About one matchday in four
 * gives an event. Effects are applied to the save once.
 */
export function advanceClubEvents(
  save: LocalCareerSave,
  playedMatchday: number,
): LocalCareerSave {
  const season = normalizeSeason(save.season);
  const matchday = Math.max(1, Math.floor(playedMatchday));
  const id = `evt-${season}-${matchday}`;
  const existing = save.events ?? [];
  if (existing.some((entry) => entry.id === id)) return save;
  const roll = hashString(
    `${save.careerSeed}:club-event:${season}:${matchday}`,
  );
  if (roll % 4 !== 0) return save;
  const template = TEMPLATES[(roll >>> 4) % TEMPLATES.length];
  const life = lifeOf(save);
  const entry: ClubEventEntry = {
    id,
    season,
    matchday,
    icon: template.icon,
    title: template.title,
    text: template.text,
    effectText: effectTextOf(template),
  };
  const teamMorale =
    typeof save.teamMorale === "number" && Number.isFinite(save.teamMorale)
      ? save.teamMorale
      : 70;
  const playerMorale: Record<string, number> = {};
  for (const [playerId, value] of Object.entries(life.playerMorale)) {
    playerMorale[playerId] = clamp(
      value + Math.min(3, Math.max(0, template.moraleDelta)),
      0,
      100,
    );
  }
  return {
    ...save,
    teamMorale: clamp(teamMorale + template.moraleDelta, 0, 100),
    life: {
      ...life,
      fanMood: clamp(life.fanMood + template.fanDelta, 0, 100),
      stars: life.stars + template.starDelta,
      playerMorale,
    },
    events: [...existing, entry].slice(-30),
  };
}

/** Events of the current season, newest first. */
export function eventsOfSeason(save: LocalCareerSave): ClubEventEntry[] {
  const season = normalizeSeason(save.season);
  return (save.events ?? [])
    .filter((entry) => entry.season === season)
    .sort(
      (a, b) =>
        b.matchday - a.matchday || b.id.localeCompare(a.id),
    );
}
