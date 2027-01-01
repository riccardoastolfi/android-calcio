import { useEffect } from "react";
import type { MatchEvent, MatchResult, ShotSituation, TeamMatchStats } from "../../engine";
import { getClub, getPlayerName } from "../../local/dataset";
import type { LocalScorer, StoredPlayerRating } from "../../local/fixtures";
import ClubBadge from "./ClubBadge";
import PlayerRatings from "./PlayerRatings";
import { PlayerLink } from "./PlayerLink";
import { formatMinute } from "./helpers";

export interface MatchRecapStanding {
  position: number;
  points: number;
  played: number;
  leagueName: string;
  /** Position before this matchday, when known. */
  previousPosition?: number | null;
}

export interface MatchRecapOtherResult {
  fixtureId: string;
  homeId: string;
  awayId: string;
  homeGoals: number;
  awayGoals: number;
}

export interface MatchRecapData {
  kind: "league" | "cup" | "friendly";
  /** Short line with matchday or cup round. */
  label: string;
  homeId: string;
  awayId: string;
  homeGoals: number;
  awayGoals: number;
  scorers: readonly LocalScorer[];
  detail: MatchResult | null;
  ratings: readonly StoredPlayerRating[];
  userClubId: string;
  note?: string | null;
  standing?: MatchRecapStanding | null;
  /** Other results of the same matchday (league matches). */
  otherResults?: readonly MatchRecapOtherResult[];
}

const SITUATION_LABELS: Record<ShotSituation, string> = {
  openPlay: "azione manovrata",
  header: "di testa",
  longShot: "da fuori area",
  counter: "in contropiede",
  penalty: "su rigore",
  freeKick: "su punizione",
};

const STAT_ROWS: readonly { label: string; value: (stats: TeamMatchStats) => string }[] = [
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

function describeEvent(event: MatchEvent): string | null {
  switch (event.type) {
    case "goal": {
      const scorer = getPlayerName(event.playerId) ?? "Sconosciuto";
      const assist = event.secondaryPlayerId
        ? getPlayerName(event.secondaryPlayerId)
        : undefined;
      const situation = event.situation ? SITUATION_LABELS[event.situation] : undefined;
      return `Gol di ${scorer}${situation ? ` (${situation})` : ""}${
        assist ? `, assist di ${assist}` : ""
      }`;
    }
    case "yellowCard":
      return `Ammonizione: ${getPlayerName(event.playerId) ?? "—"}`;
    case "secondYellow":
      return `Secondo giallo: ${getPlayerName(event.playerId) ?? "—"}`;
    case "redCard":
      return `Espulsione: ${getPlayerName(event.playerId) ?? "—"}`;
    case "penaltyMissed":
      return `Rigore sbagliato da ${getPlayerName(event.playerId) ?? "—"}`;
    default:
      return null;
  }
}

function ratingsFromDetail(detail: MatchResult | null): StoredPlayerRating[] {
  if (!detail?.players) return [];
  return Object.values(detail.players)
    .filter((entry) => entry.minutes > 0)
    .map((entry) => ({
      playerId: entry.playerId,
      teamId: entry.teamId,
      started: entry.started,
      minutes: entry.minutes,
      rating: entry.rating,
      goals: entry.goals,
      assists: entry.assists,
      yellowCards: entry.yellowCards,
      redCards: entry.redCards,
    }));
}

/** End-of-match recap screen: score, scorers, stats, ratings and "Avanti". */
export default function MatchRecap({
  data,
  onContinue,
}: {
  data: MatchRecapData;
  onContinue: () => void;
}) {
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  const home = getClub(data.homeId);
  const away = getClub(data.awayId);
  if (!home || !away) return null;

  const homeAbbr = home.documented.abbreviation;
  const awayAbbr = away.documented.abbreviation;
  const userIsHome = data.homeId === data.userClubId;
  const goalsFor = userIsHome ? data.homeGoals : data.awayGoals;
  const goalsAgainst = userIsHome ? data.awayGoals : data.homeGoals;
  const outcome =
    goalsFor > goalsAgainst ? "win" : goalsFor < goalsAgainst ? "loss" : "draw";
  const outcomeLabel =
    outcome === "win" ? "Vittoria!" : outcome === "loss" ? "Sconfitta." : "Pareggio.";
  const outcomeBanner =
    outcome === "win"
      ? "cm-banner-success"
      : outcome === "loss"
        ? "cm-banner-danger"
        : "cm-banner-info";
  const ratings = data.ratings.length > 0 ? data.ratings : ratingsFromDetail(data.detail);
  const events = data.detail
    ? data.detail.events
        .map((event) => ({ event, text: describeEvent(event) }))
        .filter((item): item is { event: MatchEvent; text: string } => item.text !== null)
    : [];

  return (
    <div
      className="cm-modal-backdrop cm-recap-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Riepilogo partita"
    >
      <div className="cm-recap">
        <div className="cm-recap-head">
          <h2>Riepilogo partita</h2>
          <small>{data.label}</small>
        </div>
        <div className="cm-recap-body">
          <div className="cm-recap-score">
            <div className="cm-recap-team">
              <ClubBadge club={home} size="lg" />
              <span>{home.documented.name}</span>
            </div>
            <div className="cm-recap-result">
              <strong>
                {data.homeGoals} - {data.awayGoals}
              </strong>
              <span>Finale</span>
            </div>
            <div className="cm-recap-team">
              <ClubBadge club={away} size="lg" />
              <span>{away.documented.name}</span>
            </div>
          </div>

          <div className={`cm-banner ${outcomeBanner}`} role="status">
            <strong>{outcomeLabel}</strong>{" "}
            {userIsHome
              ? `In casa contro ${away.documented.name}.`
              : `In trasferta contro ${home.documented.name}.`}
          </div>

          {data.note && (
            <div className="cm-banner cm-banner-info" role="status">
              {data.note}
            </div>
          )}

          {data.standing && (
            <p className="cm-recap-line">
              {typeof data.standing.previousPosition === "number" ? (
                <>
                  Classifica: prima <strong>{data.standing.previousPosition}°</strong>, ora{" "}
                  <strong>{data.standing.position}°</strong>{" "}
                  {data.standing.position < data.standing.previousPosition
                    ? "(▲)"
                    : data.standing.position > data.standing.previousPosition
                      ? "(▼)"
                      : "(=)"}{" "}
                </>
              ) : (
                <>
                  Dopo la giornata: <strong>{data.standing.position}° posto</strong>{" "}
                </>
              )}
              in {data.standing.leagueName} con{" "}
              <strong>{data.standing.points} punti</strong> in {data.standing.played}{" "}
              {data.standing.played === 1 ? "partita" : "partite"}.
            </p>
          )}

          {data.otherResults && data.otherResults.length > 0 && (
            <div className="cm-recap-others">
              <p className="cm-stat-label" style={{ margin: "0 0 4px" }}>
                Altri risultati
              </p>
              <ul>
                {data.otherResults.map((result) => {
                  const otherHome = getClub(result.homeId);
                  const otherAway = getClub(result.awayId);
                  return (
                    <li key={result.fixtureId}>
                      <span className="cm-recap-other-team">
                        {otherHome?.documented.name ?? result.homeId}
                      </span>
                      <span className="cm-recap-other-score">
                        {result.homeGoals} - {result.awayGoals}
                      </span>
                      <span className="cm-recap-other-away">
                        {otherAway?.documented.name ?? result.awayId}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {data.scorers.length > 0 ? (
            <div className="cm-scorers" aria-label="Marcatori">
              {data.scorers.map((scorer, index) => (
                <span
                  key={`${scorer.minute}-${scorer.extraMinute}-${index}`}
                  className="cm-scorer-pill"
                >
                  <span aria-hidden="true">⚽</span>
                  <span className="cm-scorer-minute">
                    {formatMinute(scorer.minute, scorer.extraMinute)}
                  </span>
                  <span>
                    {scorer.playerId ? (
                      <PlayerLink playerId={scorer.playerId}>
                        {scorer.playerName}
                      </PlayerLink>
                    ) : (
                      scorer.playerName
                    )}
                  </span>
                  <span className="cm-scorer-team">
                    {getClub(scorer.teamId)?.documented.abbreviation ?? ""}
                  </span>
                </span>
              ))}
            </div>
          ) : (
            <p className="cm-note" style={{ textAlign: "center", margin: 0 }}>
              Nessun gol.
            </p>
          )}

          {events.length > 0 && (
            <ul className="cm-recap-events">
              {events.map(({ event, text }, index) => {
                const forUser = event.teamId === data.userClubId;
                return (
                  <li
                    key={`${event.minute}-${event.extraMinute}-${index}`}
                    className={event.type === "goal" ? "cm-event-goal" : undefined}
                  >
                    <span className="cm-recap-minute">
                      {formatMinute(event.minute, event.extraMinute)}
                    </span>
                    <span className={`shrink-0 cm-chip${forUser ? " cm-chip-gold" : ""}`}>
                      {getClub(event.teamId)?.documented.abbreviation ?? ""}
                    </span>
                    <span>
                      {event.type === "goal" ? "⚽ " : ""}
                      {text}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}

          {data.detail && (
            <div className="cm-table-wrap">
              <table className="cm-table cm-recap-stats">
                <thead>
                  <tr>
                    <th className="cm-num">{homeAbbr}</th>
                    <th className="cm-center">Statistica</th>
                    <th>{awayAbbr}</th>
                  </tr>
                </thead>
                <tbody>
                  {STAT_ROWS.map((row) => (
                    <tr key={row.label}>
                      <td className="cm-num" style={{ fontWeight: 700 }}>
                        {row.value(data.detail!.stats.home)}
                      </td>
                      <td className="cm-center" style={{ color: "#dce8c8" }}>
                        {row.label}
                      </td>
                      <td style={{ fontWeight: 700 }}>
                        {row.value(data.detail!.stats.away)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {ratings.length > 0 && (
            <div className="cm-recap-ratings">
              <p className="cm-stat-label" style={{ margin: "0 0 4px" }}>
                Voti giocatori
              </p>
              <PlayerRatings
                ratings={ratings}
                homeId={data.homeId}
                awayId={data.awayId}
                userClubId={data.userClubId}
              />
            </div>
          )}
        </div>
        <div className="cm-recap-actions">
          <button
            type="button"
            className="cm-btn cm-btn-gold"
            onClick={onContinue}
          >
            Avanti
          </button>
        </div>
      </div>
    </div>
  );
}
