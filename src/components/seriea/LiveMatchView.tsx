import { useEffect, useMemo, useRef, useState } from "react";
import type { MatchEvent, MatchSnapshot, MatchTeamPlayers } from "../../engine";
import { getClub, getPlayerName } from "../../local/dataset";
import type {
  LocalFixture,
  StoredPlayerRating,
} from "../../local/fixtures";
import ClubBadge from "./ClubBadge";
import PlayerRatings from "./PlayerRatings";
import { describeMatchEvent, MATCH_STAT_ROWS } from "./matchCommentary";
import { formatMinute, ROLE_LABELS } from "./helpers";

interface LiveMatchViewProps {
  fixture: LocalFixture;
  matchday: number;
  totalMatchdays: number;
  phase: "half-time" | "full-time";
  snapshot: MatchSnapshot;
  userClubId: string;
  userPlayers: MatchTeamPlayers;
  message: string | null;
  playerRatings?: readonly StoredPlayerRating[];
  suspendedNext?: readonly {
    id: string;
    name: string;
    suspendedMatches: number;
  }[];
  matchKey?: object;
  onSubstitute: (playerOutId: string, playerInId: string) => void;
  onPlaySecondHalf: () => void;
  onClose: () => void;
}

type PlaybackKind = "first-half" | "second-half";

interface CommentaryBeat {
  /** Milliseconds from the start of the playback when this line appears. */
  time: number;
  minute: number;
  extraMinute: number;
  event: MatchEvent | null;
  kind: "kickoff" | "event" | "end";
  text: string;
  teamId: string | null;
}

// Commentary already seen for a match session, so switching tabs does not replay it.
const playedPhases = new WeakMap<object, Set<PlaybackKind>>();

function hasPlayed(matchKey: object | undefined, kind: PlaybackKind): boolean {
  return matchKey ? (playedPhases.get(matchKey)?.has(kind) ?? false) : false;
}

function markPlayed(matchKey: object | undefined, kind: PlaybackKind): void {
  if (!matchKey) return;
  let set = playedPhases.get(matchKey);
  if (!set) {
    set = new Set<PlaybackKind>();
    playedPhases.set(matchKey, set);
  }
  set.add(kind);
}

function buildBeats(
  halfEvents: readonly MatchEvent[],
  kind: PlaybackKind,
): CommentaryBeat[] {
  const beats: CommentaryBeat[] = [];
  let time = 0;
  beats.push({
    time,
    minute: kind === "first-half" ? 0 : 45,
    extraMinute: 0,
    event: null,
    kind: "kickoff",
    text:
      kind === "first-half"
        ? "Fischio d'inizio! Si parte."
        : "Si riparte! Inizia il secondo tempo.",
    teamId: null,
  });
  time += 450;

  let previousMinute = kind === "first-half" ? 0 : 45;
  for (const event of halfEvents) {
    const text = describeMatchEvent(event);
    if (!text) continue;
    const absoluteMinute = event.minute + event.extraMinute / 10;
    const gap = Math.max(0, absoluteMinute - previousMinute);
    const step = Math.min(950, Math.max(320, gap * 110));
    time += event.type === "goal" ? step + 1100 : step;
    beats.push({
      time,
      minute: event.minute,
      extraMinute: event.extraMinute,
      event,
      kind: "event",
      text,
      teamId: event.teamId,
    });
    previousMinute = absoluteMinute;
  }

  time += 700;
  beats.push({
    time,
    minute: kind === "first-half" ? 45 : 90,
    extraMinute: 0,
    event: null,
    kind: "end",
    text:
      kind === "first-half"
        ? "Fine primo tempo. Squadre negli spogliatoi."
        : "Fischio finale!",
    teamId: null,
  });
  return beats;
}

function countGoals(
  events: readonly MatchEvent[],
  homeId: string,
  awayId: string,
): { home: number; away: number } {
  const goals = { home: 0, away: 0 };
  for (const event of events) {
    if (event.type !== "goal") continue;
    if (event.teamId === homeId) goals.home += 1;
    else if (event.teamId === awayId) goals.away += 1;
  }
  return goals;
}

function ScorersList({ events }: { events: readonly MatchEvent[] }) {
  const goals = events.filter((event) => event.type === "goal");
  if (goals.length === 0) {
    return (
      <p className="cm-note" style={{ textAlign: "center", margin: "6px 0 0" }}>
        Nessun gol.
      </p>
    );
  }
  return (
    <div className="cm-scorers" aria-label="Marcatori">
      {goals.map((goal, index) => {
        const club = getClub(goal.teamId);
        return (
          <span
            key={`${goal.minute}-${goal.extraMinute}-${index}`}
            className="cm-scorer-pill"
            title={describeMatchEvent(goal) ?? undefined}
          >
            <span aria-hidden="true">⚽</span>
            <span className="cm-scorer-minute">
              {formatMinute(goal.minute, goal.extraMinute)}
            </span>
            <span>{getPlayerName(goal.playerId) ?? "Sconosciuto"}</span>
            <span className="cm-scorer-team">
              {club?.documented.abbreviation ?? goal.teamId}
            </span>
          </span>
        );
      })}
    </div>
  );
}

export default function LiveMatchView({
  fixture,
  matchday,
  totalMatchdays,
  phase,
  snapshot,
  userClubId,
  userPlayers,
  message,
  playerRatings,
  suspendedNext,
  matchKey,
  onSubstitute,
  onPlaySecondHalf,
  onClose,
}: LiveMatchViewProps) {
  const homeClub = getClub(fixture.homeId);
  const awayClub = getClub(fixture.awayId);
  const [outId, setOutId] = useState("");
  const [inId, setInId] = useState("");
  const initialPlayback: PlaybackKind =
    phase === "half-time" ? "first-half" : "second-half";
  const [playback, setPlayback] = useState<PlaybackKind | null>(() =>
    hasPlayed(matchKey, initialPlayback) ? null : initialPlayback,
  );
  const [elapsed, setElapsed] = useState(0);
  const feedRef = useRef<HTMLDivElement | null>(null);

  const commentary = useMemo(() => {
    if (!playback) return null;
    const halftimeIndex = snapshot.events.findIndex(
      (event) => event.type === "halftime",
    );
    const firstHalfEvents =
      halftimeIndex >= 0
        ? snapshot.events.slice(0, halftimeIndex)
        : snapshot.events;
    const secondHalfEvents =
      halftimeIndex >= 0
        ? snapshot.events
            .slice(halftimeIndex + 1)
            .filter((event) => event.type !== "fulltime")
        : [];
    const beats = buildBeats(
      playback === "first-half" ? firstHalfEvents : secondHalfEvents,
      playback,
    );
    const initialGoals =
      playback === "first-half"
        ? { home: 0, away: 0 }
        : countGoals(firstHalfEvents, fixture.homeId, fixture.awayId);
    const total = beats[beats.length - 1]?.time ?? 0;
    return { beats, total, initialGoals };
  }, [playback, snapshot.events, fixture.homeId, fixture.awayId]);

  useEffect(() => {
    if (!playback || !commentary) return;
    const startedAt = performance.now();
    setElapsed(0);
    const timer = window.setInterval(() => {
      const next = performance.now() - startedAt;
      if (next >= commentary.total + 700) {
        window.clearInterval(timer);
        markPlayed(matchKey, playback);
        setPlayback(null);
      } else {
        setElapsed(next);
      }
    }, 80);
    return () => window.clearInterval(timer);
  }, [playback, commentary, matchKey]);

  const visibleBeats = useMemo(
    () =>
      commentary
        ? commentary.beats.filter((beat) => beat.time <= elapsed)
        : [],
    [commentary, elapsed],
  );

  const liveScore = useMemo(() => {
    const score = commentary
      ? { ...commentary.initialGoals }
      : { home: 0, away: 0 };
    for (const beat of visibleBeats) {
      if (beat.event?.type !== "goal") continue;
      if (beat.event.teamId === fixture.homeId) score.home += 1;
      else if (beat.event.teamId === fixture.awayId) score.away += 1;
    }
    return score;
  }, [commentary, visibleBeats, fixture.homeId, fixture.awayId]);

  useEffect(() => {
    const node = feedRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [visibleBeats.length, playback]);

  const keyEvents = snapshot.events.filter(
    (event) => describeMatchEvent(event) !== null,
  );
  const userSubs = snapshot.events.filter(
    (event) => event.type === "substitution" && event.teamId === userClubId,
  );
  const userIsHome = fixture.homeId === userClubId;
  const userGoals = userIsHome ? snapshot.homeGoals : snapshot.awayGoals;
  const opponentGoals = userIsHome ? snapshot.awayGoals : snapshot.homeGoals;
  const resultText =
    userGoals > opponentGoals
      ? "Vittoria!"
      : userGoals < opponentGoals
        ? "Sconfitta."
        : "Pareggio.";
  const canSub =
    phase === "half-time" &&
    userPlayers.substitutionsLeft > 0 &&
    userPlayers.onPitch.length > 0 &&
    userPlayers.bench.length > 0;
  const homeAbbr = homeClub?.documented.abbreviation ?? fixture.homeId;
  const awayAbbr = awayClub?.documented.abbreviation ?? fixture.awayId;

  const handleSubstitute = () => {
    if (!outId || !inId) return;
    onSubstitute(outId, inId);
    setOutId("");
    setInId("");
  };

  const handleSkipPlayback = () => {
    if (playback) markPlayed(matchKey, playback);
    setPlayback(null);
  };

  if (playback && commentary) {
    const latestBeat = visibleBeats[visibleBeats.length - 1];
    const progressPct = Math.min(
      100,
      Math.round((elapsed / Math.max(1, commentary.total)) * 100),
    );
    const goalBeat =
      latestBeat?.event?.type === "goal" ? latestBeat : null;
    return (
      <div className="space-y-2.5">
        <section className="cm-panel">
          <div className="cm-panel-head">
            Telecronata ·{" "}
            {playback === "first-half" ? "Primo tempo" : "Secondo tempo"}
            <small>
              Giornata {matchday} di {totalMatchdays}
            </small>
          </div>
          <div className="cm-panel-body space-y-2.5">
            <div className="flex items-center justify-center gap-2 sm:gap-5">
              <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
                <span
                  className="truncate"
                  style={{ fontWeight: 700, fontSize: 13 }}
                >
                  {homeClub?.documented.name ?? fixture.homeId}
                </span>
                {homeClub && <ClubBadge club={homeClub} size="md" />}
              </div>
              <div className="shrink-0 text-center">
                <span
                  style={{
                    display: "inline-block",
                    padding: "2px 12px",
                    borderRadius: 6,
                    border: "1px solid #9ab27c",
                    background: "rgba(14, 36, 12, 0.8)",
                    boxShadow: "inset 0 1px 3px rgba(0,0,0,.6)",
                    color: "var(--cm-yellow)",
                    fontSize: 22,
                    fontWeight: 800,
                    fontVariantNumeric: "tabular-nums",
                    textShadow: "0 1px 2px #000",
                  }}
                >
                  {liveScore.home} - {liveScore.away}
                </span>
                <div className="cm-live-clock">
                  <span className="cm-live-dot" />
                  LIVE {formatMinute(latestBeat?.minute ?? 0, latestBeat?.extraMinute ?? 0)}
                </div>
              </div>
              <div className="flex min-w-0 flex-1 items-center gap-2">
                {awayClub && <ClubBadge club={awayClub} size="md" />}
                <span
                  className="truncate"
                  style={{ fontWeight: 700, fontSize: 13 }}
                >
                  {awayClub?.documented.name ?? fixture.awayId}
                </span>
              </div>
            </div>

            <div className="cm-progress" aria-hidden="true">
              <div
                className="cm-progress-fill"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {goalBeat?.event && (
              <div className="cm-goal-banner" role="status">
                ⚽ GOL! {formatMinute(goalBeat.minute, goalBeat.extraMinute)}{" "}
                {getPlayerName(goalBeat.event.playerId) ?? "Sconosciuto"}
                <small>
                  {homeAbbr} {liveScore.home} - {liveScore.away} {awayAbbr}
                  {goalBeat.event.secondaryPlayerId
                    ? ` · assist ${getPlayerName(goalBeat.event.secondaryPlayerId) ?? "—"}`
                    : ""}
                </small>
              </div>
            )}

            <div className="cm-comm-feed" ref={feedRef} aria-live="polite">
              <ul style={{ margin: 0, padding: 0, listStyle: "none" }}>
                {visibleBeats.map((beat, index) => {
                  const club = beat.teamId ? getClub(beat.teamId) : undefined;
                  const isGoal = beat.event?.type === "goal";
                  const isUserEvent = beat.teamId === userClubId;
                  return (
                    <li
                      key={`${beat.time}-${index}`}
                      className={`cm-comm-line${isGoal ? " is-goal" : ""}${
                        beat.kind !== "event"
                          ? ` is-${beat.kind}`
                          : ""
                      }`}
                    >
                      {beat.kind === "event" && (
                        <span className="cm-comm-minute">
                          {formatMinute(beat.minute, beat.extraMinute)}
                        </span>
                      )}
                      {club && (
                        <span
                          className={`shrink-0 cm-chip${isUserEvent ? " cm-chip-gold" : ""}`}
                        >
                          {club.documented.abbreviation}
                        </span>
                      )}
                      <span>
                        {isGoal ? "⚽ " : ""}
                        {beat.text}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="cm-note" style={{ margin: 0 }}>
                Durata ridotta: ogni azione compare in pochi secondi.
              </span>
              <button
                type="button"
                className="cm-btn cm-btn-sm"
                onClick={handleSkipPlayback}
              >
                {playback === "first-half"
                  ? "Salta all'intervallo"
                  : "Salta al fischio finale"}
              </button>
            </div>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <section className="cm-panel">
        <div className="cm-panel-head">
          {phase === "half-time" ? "Intervallo" : "Fischio finale"}
          <small>
            Giornata {matchday} di {totalMatchdays}
          </small>
        </div>
        <div className="cm-panel-body">
          <div className="flex items-center justify-center gap-2 sm:gap-5">
            <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
              <span className="truncate" style={{ fontWeight: 700, fontSize: 13 }}>
                {homeClub?.documented.name ?? fixture.homeId}
              </span>
              {homeClub && <ClubBadge club={homeClub} size="md" />}
            </div>
            <span
              className="shrink-0"
              style={{
                padding: "2px 12px",
                borderRadius: 6,
                border: "1px solid #9ab27c",
                background: "rgba(14, 36, 12, 0.8)",
                boxShadow: "inset 0 1px 3px rgba(0,0,0,.6)",
                color: "var(--cm-yellow)",
                fontSize: 22,
                fontWeight: 800,
                fontVariantNumeric: "tabular-nums",
                textShadow: "0 1px 2px #000",
              }}
            >
              {snapshot.homeGoals} - {snapshot.awayGoals}
            </span>
            <div className="flex min-w-0 flex-1 items-center gap-2">
              {awayClub && <ClubBadge club={awayClub} size="md" />}
              <span className="truncate" style={{ fontWeight: 700, fontSize: 13 }}>
                {awayClub?.documented.name ?? fixture.awayId}
              </span>
            </div>
          </div>
          <p
            style={{
              textAlign: "center",
              margin: "8px 0 0",
              fontSize: 12,
              fontWeight: 700,
              color: phase === "full-time" ? "var(--cm-yellow)" : "#e3eed2",
            }}
          >
            {phase === "half-time"
              ? "Primo tempo finito. Scegli le sostituzioni e poi gioca il secondo tempo."
              : `${resultText} ${userGoals} - ${opponentGoals}`}
          </p>
          <ScorersList events={snapshot.events} />
          {phase === "full-time" &&
            suspendedNext &&
            suspendedNext.length > 0 && (
              <div
                className="cm-banner cm-banner-danger"
                role="status"
                style={{ marginTop: 8 }}
              >
                <strong>Non disponibili per la prossima giornata:</strong>{" "}
                {suspendedNext.map(
                  (entry, index) =>
                    `${index > 0 ? " · " : ""}${entry.name} (${entry.suspendedMatches} ${
                      entry.suspendedMatches === 1 ? "giornata" : "giornate"
                    })`,
                )}
              </div>
            )}
        </div>
      </section>

      {phase === "half-time" && (
        <section className="cm-panel">
          <div className="cm-panel-head">
            Sostituzioni{" "}
            <small>{userPlayers.substitutionsLeft} rimaste su 5</small>
          </div>
          <div className="cm-panel-body space-y-2">
            {message && <div className="cm-banner cm-banner-info">{message}</div>}

            {userSubs.length > 0 && (
              <ul style={{ margin: 0, padding: 0, listStyle: "none" }} className="space-y-1">
                {userSubs.map((event, index) => (
                  <li key={index} style={{ fontSize: 11 }}>
                    <span className="cm-chip cm-chip-gold" style={{ marginRight: 5 }}>
                      {getPlayerName(event.secondaryPlayerId) ?? "—"}
                    </span>
                    <span style={{ color: "var(--cm-muted)" }}>
                      entra per {getPlayerName(event.playerId) ?? "—"}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <div className="grid gap-2 sm:grid-cols-2">
              <div className="cm-subpanel" style={{ padding: 6 }}>
                <p className="cm-detail-title" style={{ marginBottom: 4 }}>
                  Esce dal campo ({userPlayers.onPitch.length})
                </p>
                <div style={{ maxHeight: 190, overflowY: "auto" }}>
                  <table className="cm-table">
                    <thead>
                      <tr>
                        <th>Giocatore</th>
                        <th className="cm-center">Cond.</th>
                      </tr>
                    </thead>
                    <tbody>
                      {userPlayers.onPitch.map((player) => {
                        const selected = outId === player.playerId;
                        return (
                          <tr
                            key={player.playerId}
                            className={`cm-row-click${selected ? " is-selected" : ""}`}
                            onClick={() => {
                              if (!canSub) return;
                              setOutId(selected ? "" : player.playerId);
                            }}
                            onKeyDown={(event) => {
                              if (!canSub) return;
                              if (event.key === "Enter" || event.key === " ") {
                                event.preventDefault();
                                setOutId(selected ? "" : player.playerId);
                              }
                            }}
                            tabIndex={0}
                            aria-pressed={selected}
                          >
                            <td>
                              <span style={{ fontWeight: 700 }}>{player.name}</span>
                              <span
                                style={{
                                  display: "block",
                                  fontSize: 10,
                                  color: selected ? "#1e2b0e" : "var(--cm-muted)",
                                }}
                              >
                                {ROLE_LABELS[player.role]}
                              </span>
                            </td>
                            <td className="cm-center">{player.stamina}%</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="cm-subpanel" style={{ padding: 6 }}>
                <p className="cm-detail-title" style={{ marginBottom: 4 }}>
                  Entra dalla panchina ({userPlayers.bench.length})
                </p>
                {userPlayers.bench.length === 0 ? (
                  <p className="cm-note" style={{ margin: 0 }}>
                    Nessun giocatore disponibile in panchina.
                  </p>
                ) : (
                  <div style={{ maxHeight: 190, overflowY: "auto" }}>
                    <table className="cm-table">
                      <thead>
                        <tr>
                          <th>Giocatore</th>
                          <th className="cm-center">Cond.</th>
                        </tr>
                      </thead>
                      <tbody>
                        {userPlayers.bench.map((player) => {
                          const selected = inId === player.playerId;
                          return (
                            <tr
                              key={player.playerId}
                              className={`cm-row-click${selected ? " is-selected" : ""}`}
                              onClick={() => {
                                if (!canSub) return;
                                setInId(selected ? "" : player.playerId);
                              }}
                              onKeyDown={(event) => {
                                if (!canSub) return;
                                if (event.key === "Enter" || event.key === " ") {
                                  event.preventDefault();
                                  setInId(selected ? "" : player.playerId);
                                }
                              }}
                              tabIndex={0}
                              aria-pressed={selected}
                            >
                              <td>
                                <span style={{ fontWeight: 700 }}>{player.name}</span>
                                <span
                                  style={{
                                    display: "block",
                                    fontSize: 10,
                                    color: selected ? "#1e2b0e" : "var(--cm-muted)",
                                  }}
                                >
                                  {ROLE_LABELS[player.role]}
                                </span>
                              </td>
                              <td className="cm-center">{player.stamina}%</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            {canSub && outId && inId && (
              <p className="cm-banner cm-banner-info" style={{ margin: 0 }}>
                Esce {getPlayerName(outId) ?? "—"} · Entra{" "}
                {getPlayerName(inId) ?? "—"}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="cm-btn"
                onClick={handleSubstitute}
                disabled={!canSub || !outId || !inId}
              >
                Effettua sostituzione
              </button>
              <button
                type="button"
                className="cm-btn cm-btn-gold"
                onClick={onPlaySecondHalf}
              >
                Inizia secondo tempo
              </button>
            </div>

            {!canSub && (
              <p className="cm-note" style={{ margin: 0 }}>
                {userPlayers.substitutionsLeft <= 0
                  ? "Hai già usato tutte le sostituzioni."
                  : userPlayers.bench.length === 0
                    ? "Panchina vuota: nessuna sostituzione disponibile."
                    : "Le sostituzioni si fanno solo all'intervallo."}
              </p>
            )}
            {canSub && !(outId && inId) && (
              <p className="cm-note" style={{ margin: 0 }}>
                Fino a 5 sostituzioni. Tocca un giocatore in campo e uno in
                panchina, poi premi Effettua sostituzione. Oppure inizia subito
                il secondo tempo.
              </p>
            )}
          </div>
        </section>
      )}

      <section className="cm-panel">
        <div className="cm-panel-head">
          Azioni principali{" "}
          <small>
            {phase === "half-time" ? "Primo tempo" : "Primo e secondo tempo"}
          </small>
        </div>
        <div className="cm-panel-body" style={{ maxHeight: 330, overflowY: "auto" }}>
          {keyEvents.length === 0 ? (
            <p className="cm-note" style={{ margin: 0 }}>
              Nessuna azione rilevante finora.
            </p>
          ) : (
            <ul
              style={{ margin: 0, padding: 0, listStyle: "none" }}
              className="space-y-1"
            >
              {keyEvents.map((event, index) => {
                const text = describeMatchEvent(event);
                if (!text) return null;
                const club = getClub(event.teamId);
                const isUserEvent = event.teamId === userClubId;
                const isGoal = event.type === "goal";
                return (
                  <li
                    key={`${event.minute}-${event.extraMinute}-${event.type}-${index}`}
                    className={`flex items-start gap-2${isGoal ? " cm-event-goal" : ""}`}
                    style={{ fontSize: 12 }}
                  >
                    <span
                      className="w-9 shrink-0 text-right"
                      style={{
                        color: "var(--cm-muted)",
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      {formatMinute(event.minute, event.extraMinute)}
                    </span>
                    <span
                      className={`shrink-0 cm-chip${isUserEvent ? " cm-chip-gold" : ""}`}
                    >
                      {club?.documented.abbreviation ?? event.teamId}
                    </span>
                    <span>
                      {isGoal ? "⚽ " : ""}
                      {text}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      {phase === "full-time" && (
        <>
          <section className="cm-panel">
            <div className="cm-panel-head">Statistiche</div>
            <div className="cm-table-wrap">
              <table className="cm-table" style={{ maxWidth: 520, margin: "0 auto" }}>
                <thead>
                  <tr>
                    <th className="cm-num">
                      {homeClub?.documented.abbreviation ?? fixture.homeId}
                    </th>
                    <th className="cm-center">Statistica</th>
                    <th>
                      {awayClub?.documented.abbreviation ?? fixture.awayId}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {MATCH_STAT_ROWS.map((row) => (
                    <tr key={row.label}>
                      <td className="cm-num" style={{ fontWeight: 700 }}>
                        {row.value(snapshot.stats.home)}
                      </td>
                      <td className="cm-center" style={{ color: "#dce8c8" }}>
                        {row.label}
                      </td>
                      <td style={{ fontWeight: 700 }}>
                        {row.value(snapshot.stats.away)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {playerRatings && playerRatings.length > 0 && (
            <section className="cm-panel">
              <div className="cm-panel-head">
                Voti giocatori <small>stime del motore</small>
              </div>
              <div className="cm-panel-body">
                <PlayerRatings
                  ratings={playerRatings}
                  homeId={fixture.homeId}
                  awayId={fixture.awayId}
                  userClubId={userClubId}
                />
              </div>
            </section>
          )}

          <div className="flex justify-center">
            <button type="button" className="cm-btn cm-btn-gold" onClick={onClose}>
              Continua
            </button>
          </div>
        </>
      )}
    </div>
  );
}
