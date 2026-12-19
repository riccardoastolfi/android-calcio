import type { MatchEvent, ShotSituation, TeamMatchStats } from "../../engine";
import { getPlayerName } from "../../local/dataset";

const SITUATION_LABELS: Record<ShotSituation, string> = {
  openPlay: "azione manovrata",
  header: "di testa",
  longShot: "da fuori area",
  counter: "in contropiede",
  penalty: "su rigore",
  freeKick: "su punizione",
};

export const MATCH_STAT_ROWS: readonly {
  label: string;
  value: (stats: TeamMatchStats) => string;
}[] = [
  { label: "Possesso palla", value: (stats) => `${Math.round(stats.possessionPct)}%` },
  { label: "Tiri", value: (stats) => `${stats.shots}` },
  { label: "Tiri in porta", value: (stats) => `${stats.shotsOnTarget}` },
  { label: "xG attesi", value: (stats) => stats.xg.toFixed(2) },
  {
    label: "Passaggi riusciti",
    value: (stats) => `${stats.passesCompleted}/${stats.passesAttempted}`,
  },
  { label: "Falli", value: (stats) => `${stats.fouls}` },
  { label: "Angoli", value: (stats) => `${stats.corners}` },
  { label: "Ammonizioni", value: (stats) => `${stats.yellowCards}` },
  { label: "Espulsioni", value: (stats) => `${stats.redCards}` },
];

function situationSuffix(event: MatchEvent): string {
  return event.situation ? ` (${SITUATION_LABELS[event.situation]})` : "";
}

function playerName(playerId: string | undefined): string {
  return getPlayerName(playerId) ?? "Sconosciuto";
}

/**
 * Italian commentary line for the key match actions. Returns null for events
 * that are not shown in the main feed (kickoff, fouls, half-time, full-time).
 */
export function describeMatchEvent(event: MatchEvent): string | null {
  switch (event.type) {
    case "goal": {
      const assist = event.secondaryPlayerId
        ? getPlayerName(event.secondaryPlayerId)
        : undefined;
      return `Gol di ${playerName(event.playerId)}${situationSuffix(event)}${
        assist ? `, assist di ${assist}` : ""
      }`;
    }
    case "shotSaved": {
      const keeper = event.secondaryPlayerId
        ? getPlayerName(event.secondaryPlayerId)
        : undefined;
      return `Tiro parato: ${playerName(event.playerId)}${situationSuffix(event)}${
        keeper ? `, para ${keeper}` : ""
      }`;
    }
    case "shotMissed":
      return `Tiro fuori di ${playerName(event.playerId)}${situationSuffix(event)}`;
    case "shotBlocked":
      return `Tiro bloccato: ${playerName(event.playerId)}${situationSuffix(event)}`;
    case "penaltyAwarded":
      return "Rigore assegnato";
    case "penaltyMissed":
      return `Rigore sbagliato da ${playerName(event.playerId)}`;
    case "corner":
      return event.playerId
        ? `Calcio d'angolo battuto da ${playerName(event.playerId)}`
        : "Calcio d'angolo";
    case "offside":
      return `Fuorigioco: ${playerName(event.playerId)}`;
    case "yellowCard":
      return `Ammonizione: ${playerName(event.playerId)}`;
    case "secondYellow":
      return `Secondo giallo: ${playerName(event.playerId)}`;
    case "redCard":
      return `Espulsione: ${playerName(event.playerId)}`;
    case "injury":
      return `Infortunio: ${playerName(event.playerId)}`;
    case "substitution":
      return `Sostituzione: entra ${playerName(event.secondaryPlayerId)} per ${playerName(
        event.playerId,
      )}`;
    default:
      return null;
  }
}
