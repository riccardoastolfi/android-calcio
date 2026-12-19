import type {
  AttributeKey,
  Mentality,
  PlayerRole,
  Tactics,
} from "../../engine";
import type { PositionGroup } from "../../data/schema";

export const POSITION_GROUP_ORDER: readonly PositionGroup[] = ["GK", "DEF", "MID", "FWD"];

export const POSITION_GROUP_LABELS: Record<PositionGroup, string> = {
  GK: "Portieri",
  DEF: "Difensori",
  MID: "Centrocampisti",
  FWD: "Attaccanti",
};

export const ROLE_LABELS: Record<PlayerRole, string> = {
  GK: "Portiere",
  RB: "Terzino destro",
  CB: "Difensore centrale",
  LB: "Terzino sinistro",
  RWB: "Esterno destro",
  LWB: "Esterno sinistro",
  DM: "Mediano",
  CM: "Centrocampista",
  AM: "Trequartista",
  RM: "Esterno destro",
  LM: "Esterno sinistro",
  RW: "Ala destra",
  LW: "Ala sinistra",
  ST: "Attaccante",
};

export const MENTALITY_LABELS: Record<Mentality, string> = {
  veryDefensive: "Molto difensiva",
  defensive: "Difensiva",
  balanced: "Equilibrata",
  attacking: "Offensiva",
  veryAttacking: "Molto offensiva",
};

export const MENTALITY_ORDER: readonly Mentality[] = [
  "veryDefensive",
  "defensive",
  "balanced",
  "attacking",
  "veryAttacking",
];

export const ATTRIBUTE_LABELS: Record<AttributeKey, string> = {
  finishing: "Finalizzazione",
  passing: "Passaggio",
  firstTouch: "Controllo",
  dribbling: "Dribbling",
  crossing: "Cross",
  tackling: "Contrasto",
  marking: "Marcatura",
  heading: "Colpo di testa",
  technique: "Tecnica",
  setPieces: "Calci piazzati",
  pace: "Velocità",
  acceleration: "Accelerazione",
  stamina: "Resistenza",
  strength: "Forza",
  agility: "Agilità",
  balance: "Equilibrio",
  jumping: "Elevazione",
  decisions: "Decisioni",
  concentration: "Concentrazione",
  vision: "Visione",
  positioning: "Posizionamento",
  flair: "Fantasia",
  determination: "Determinazione",
  teamwork: "Spirito di squadra",
  aggression: "Aggressività",
  composure: "Freddezza",
  leadership: "Leadership",
  reflexes: "Riflessi",
  handling: "Presa",
  gkPositioning: "Posizionamento portiere",
  rushingOut: "Uscite",
  oneOnOne: "Uno contro uno",
  distribution: "Distribuzione",
};

export const ATTRIBUTE_GROUPS: readonly {
  label: string;
  keys: readonly AttributeKey[];
}[] = [
  {
    label: "Tecnica",
    keys: [
      "finishing",
      "passing",
      "firstTouch",
      "dribbling",
      "crossing",
      "tackling",
      "marking",
      "heading",
      "technique",
      "setPieces",
    ],
  },
  {
    label: "Fisico",
    keys: ["pace", "acceleration", "stamina", "strength", "agility", "balance", "jumping"],
  },
  {
    label: "Mente",
    keys: [
      "decisions",
      "concentration",
      "vision",
      "positioning",
      "flair",
      "determination",
      "teamwork",
      "aggression",
      "composure",
      "leadership",
    ],
  },
  {
    label: "Portiere",
    keys: [
      "reflexes",
      "handling",
      "gkPositioning",
      "rushingOut",
      "oneOnOne",
      "distribution",
    ],
  },
];

export type TacticSliderKey = Exclude<keyof Tactics, "formation" | "mentality">;

export const TACTIC_SLIDERS: readonly {
  key: TacticSliderKey;
  label: string;
  lowLabel: string;
  highLabel: string;
}[] = [
  { key: "pressing", label: "Pressing", lowLabel: "Basso", highLabel: "Alto" },
  { key: "intensity", label: "Intensità", lowLabel: "Bassa", highLabel: "Alta" },
  { key: "tempo", label: "Ritmo", lowLabel: "Lento", highLabel: "Alto" },
  { key: "width", label: "Ampiezza", lowLabel: "Stretta", highLabel: "Larga" },
  { key: "defensiveLine", label: "Linea difensiva", lowLabel: "Bassa", highLabel: "Alta" },
  { key: "directness", label: "Verticalità", lowLabel: "Palleggio", highLabel: "Lungo" },
  { key: "possession", label: "Possesso palla", lowLabel: "Poco", highLabel: "Molto" },
  { key: "counterAttack", label: "Ripartenze", lowLabel: "Poco", highLabel: "Molto" },
  { key: "overlaps", label: "Sovrapposizioni", lowLabel: "Poco", highLabel: "Molto" },
  { key: "marking", label: "Marcatura", lowLabel: "Zonale", highLabel: "A uomo" },
  { key: "creativeFreedom", label: "Libertà creativa", lowLabel: "Bassa", highLabel: "Alta" },
  { key: "gameManagement", label: "Gestione partita", lowLabel: "Bassa", highLabel: "Alta" },
];

export function formatBirthDate(isoDate: string | null): string {
  if (!isoDate) return "Non disponibile";
  const [year, month, day] = isoDate.split("-");
  if (!year || !month || !day) return isoDate;
  return `${day}/${month}/${year}`;
}

export function formatUpdatedAt(isoDateTime: string): string {
  const date = new Date(isoDateTime);
  if (Number.isNaN(date.getTime())) return isoDateTime;
  return date.toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" });
}

export function formatFoot(foot: "left" | "right" | "both" | null): string {
  if (foot === "left") return "Sinistro";
  if (foot === "right") return "Destro";
  if (foot === "both") return "Entrambi";
  return "Non disponibile";
}

export function formatMinute(minute: number, extraMinute: number): string {
  return extraMinute > 0 ? `${minute}+${extraMinute}'` : `${minute}'`;
}
