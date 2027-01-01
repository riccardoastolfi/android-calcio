/**
 * Kid-friendly matchday weather for the local career.
 * Weather is deterministic (career seed + season + matchday) and gives small
 * effects to both teams, so a rainy or snowy day plays a bit differently.
 */
import type { AttributeKey, SimPlayer, SimTeamInput } from "../engine";
import { normalizeSeason } from "./fixtures";

export type WeatherKind = "sunny" | "cloudy" | "rain" | "wind" | "snow" | "hot";

export interface WeatherDescription {
  label: string;
  icon: string;
  effect: string;
}

export const WEATHER_DESCRIPTIONS: Record<WeatherKind, WeatherDescription> = {
  sunny: {
    label: "Soleggiato",
    icon: "☀️",
    effect: "Giornata perfetta per giocare: nessun effetto.",
  },
  cloudy: {
    label: "Nuvoloso",
    icon: "☁️",
    effect: "Cielo coperto: nessun effetto.",
  },
  rain: {
    label: "Pioggia",
    icon: "🌧️",
    effect: "Campo bagnato: passaggi e tiri meno precisi.",
  },
  wind: {
    label: "Vento",
    icon: "💨",
    effect: "Vento forte: cross e tiri più difficili.",
  },
  snow: {
    label: "Neve",
    icon: "❄️",
    effect: "Campo scivoloso: gioco più lento e tiri meno precisi.",
  },
  hot: {
    label: "Caldo",
    icon: "🥵",
    effect: "Fa caldo: i giocatori si stancano prima.",
  },
};

export interface WeatherInfo extends WeatherDescription {
  kind: WeatherKind;
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Serie A matchdays run from August (8) to May (5). */
const MONTHS_BY_MATCHDAY = [8, 9, 10, 11, 12, 1, 2, 3, 4, 5] as const;

function monthForMatchday(matchday: number): number {
  const safe = Math.max(1, Math.floor(matchday));
  const index = Math.min(
    MONTHS_BY_MATCHDAY.length - 1,
    Math.floor((((safe - 1) % 38) / 38) * MONTHS_BY_MATCHDAY.length),
  );
  return MONTHS_BY_MATCHDAY[index];
}

function pickWeather(month: number, roll: number): WeatherKind {
  if (month === 12 || month === 1 || month === 2) {
    if (roll < 24) return "snow";
    if (roll < 54) return "rain";
    if (roll < 80) return "cloudy";
    return "sunny";
  }
  if (month === 8 || month === 9) {
    if (roll < 35) return "hot";
    if (roll < 55) return "cloudy";
    return "sunny";
  }
  if (month === 10 || month === 11 || month === 3 || month === 4 || month === 5) {
    if (roll < 28) return "rain";
    if (roll < 48) return "wind";
    if (roll < 74) return "cloudy";
    return "sunny";
  }
  if (roll < 50) return "cloudy";
  return "sunny";
}

/** Weather of a matchday: always the same for the same career. */
export function weatherForMatchday(
  careerSeed: string,
  season: number,
  matchday: number,
): WeatherInfo {
  const safeSeason = normalizeSeason(season);
  const safeMatchday = Math.max(1, Math.floor(matchday));
  const month = monthForMatchday(safeMatchday);
  const roll =
    hashString(`${careerSeed}:weather:s${safeSeason}:m${safeMatchday}`) % 100;
  const kind = pickWeather(month, roll);
  return { kind, ...WEATHER_DESCRIPTIONS[kind] };
}

const ATTRIBUTE_SCALE: Partial<Record<WeatherKind, Partial<Record<AttributeKey, number>>>> = {
  rain: { passing: 0.93, firstTouch: 0.93, finishing: 0.94, crossing: 0.95 },
  wind: { crossing: 0.9, finishing: 0.92, passing: 0.96 },
  snow: { pace: 0.93, agility: 0.9, finishing: 0.92, dribbling: 0.94 },
  hot: { stamina: 0.93 },
};

const CONDITION_DELTA: Partial<Record<WeatherKind, number>> = {
  rain: -4,
  wind: -1,
  snow: -6,
  hot: -4,
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function weatherPlayer(player: SimPlayer, kind: WeatherKind): SimPlayer {
  const scale = ATTRIBUTE_SCALE[kind];
  const conditionDelta = CONDITION_DELTA[kind] ?? 0;
  if (!scale && conditionDelta === 0) return player;
  const attributes = { ...player.attributes };
  if (scale) {
    for (const [key, factor] of Object.entries(scale) as [AttributeKey, number][]) {
      attributes[key] = Math.round(clamp(attributes[key] * factor, 1, 20) * 100) / 100;
    }
  }
  return {
    ...player,
    attributes,
    condition: clamp((player.condition ?? 100) + conditionDelta, 1, 100),
  };
}

/** Apply the weather effects to a team input. Sunny and cloudy do nothing. */
export function applyWeatherToTeamInput(
  input: SimTeamInput,
  weather: WeatherKind | undefined,
): SimTeamInput {
  if (!weather || weather === "sunny" || weather === "cloudy") return input;
  if (!ATTRIBUTE_SCALE[weather] && !CONDITION_DELTA[weather]) return input;
  return {
    ...input,
    players: input.players.map((player) => weatherPlayer(player, weather)),
  };
}
