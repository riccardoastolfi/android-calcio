import { useEffect, useMemo, useRef, useState } from "react";
import type {
  MatchEvent,
  MatchSnapshot,
  MatchTeamPlayers,
  Tactics,
} from "../../engine";
import { getClub, getPlayerName } from "../../local/dataset";
import { customizedClub } from "../../local/customization";
import type { LocalCareerSave } from "../../local/storage";
import type {
  LocalFixture,
  StoredPlayerRating,
} from "../../local/fixtures";
import ClubBadge from "./ClubBadge";
import InMatchTactics from "./InMatchTactics";
import PlayerRatings from "./PlayerRatings";
import { PlayerLink } from "./PlayerLink";
import ShareMatchButton from "./ShareMatchButton";
import { describeMatchEvent, MATCH_STAT_ROWS } from "./matchCommentary";
import {
  playGoalCheer,
  playWhistle,
  startCrowdLoop,
  stopCrowdLoop,
} from "../../lib/matchAudio";
import {
  formatMinute,
  MENTALITY_LABELS,
  ROLE_LABELS,
} from "./helpers";

interface LiveMatchViewProps {
  fixture: LocalFixture;
  matchday: number;
  totalMatchdays: number;
  seasonLabel?: string;
  /** Cup label shown instead of the league matchday (for example "Coppa Italia · Ottavi di finale"). */
  competitionLabel?: string;
  /** Extra line shown at full time (for example the penalty shootout result). */
  resultNote?: string | null;
  phase: "half-time" | "second-half" | "full-time";
  snapshot: MatchSnapshot;
  userClubId: string;
  userPlayers: MatchTeamPlayers;
  userTactics: Tactics;
  message: string | null;
  playerRatings?: readonly StoredPlayerRating[];
  unavailableNext?: readonly {
    id: string;
    name: string;
    reason: string;
  }[];
  matchKey?: object;
  /** Career save: applies the manager's kit colours and stadium name. */
  save?: LocalCareerSave;
  onSubstitute: (playerOutId: string, playerInId: string) => void;
  onStartSecondHalf: () => void;
  onResumeSecondHalf: () => void;
  onUpdateTactics: (tactics: Tactics) => void;
  onClose: () => void;
}

type PlaybackKind = "first-half" | "second-half" | "final";

const SPEED_OPTIONS: readonly { value: number; label: string }[] = [
  { value: 0.5, label: "0,5×" },
  { value: 1, label: "1×" },
  { value: 1.5, label: "1,5×" },
  { value: 2, label: "2×" },
  { value: 3, label: "3×" },
];

const SPEED_STORAGE_KEY = "ofm.commentarySpeed";

function loadPlaybackSpeed(): number {
  try {
    const raw = window.localStorage.getItem(SPEED_STORAGE_KEY);
    const value = raw ? Number(raw) : NaN;
    if (SPEED_OPTIONS.some((option) => option.value === value)) return value;
  } catch {
    // localStorage can be unavailable (private mode, blocked storage).
  }
  return 1;
}

function savePlaybackSpeed(value: number): void {
  try {
    window.localStorage.setItem(SPEED_STORAGE_KEY, String(value));
  } catch {
    // Ignore storage errors.
  }
}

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
  const startMinute = kind === "first-half" ? 0 : kind === "second-half" ? 45 : 60;
  const endMinute = kind === "first-half" ? 45 : kind === "second-half" ? 60 : 90;
  const startText =
    kind === "first-half"
      ? "Fischio d'inizio! Si parte."
      : kind === "second-half"
        ? "Si riparte! Inizia il secondo tempo."
        : "Si riparte! Minuto 60.";
  const endText =
    kind === "first-half"
      ? "Fine primo tempo. Squadre negli spogliatoi."
      : kind === "second-half"
        ? "Minuto 60: pausa tattica. Puoi cambiare tattica e giocatori."
        : "Fischio finale!";
  let time = 0;
  beats.push({
    time,
    minute: startMinute,
    extraMinute: 0,
    event: null,
    kind: "kickoff",
    text: startText,
    teamId: null,
  });
  time += 450;

  let previousMinute = startMinute;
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
    minute: endMinute,
    extraMinute: 0,
    event: null,
    kind: "end",
    text: endText,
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
            <span>
              <PlayerLink playerId={goal.playerId}>
                {getPlayerName(goal.playerId) ?? "Sconosciuto"}
              </PlayerLink>
            </span>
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
  seasonLabel = "",
  competitionLabel,
  resultNote = null,
  phase,
  snapshot,
  userClubId,
  userPlayers,
  userTactics,
  message,
  playerRatings,
  unavailableNext,
  matchKey,
  save,
  onSubstitute,
  onStartSecondHalf,
  onResumeSecondHalf,
  onUpdateTactics,
  onClose,
}: LiveMatchViewProps) {
  const homeClub = save
    ? customizedClub(save, fixture.homeId)
    : getClub(fixture.homeId);
  const awayClub = save
    ? customizedClub(save, fixture.awayId)
    : getClub(fixture.awayId);
  const [outId, setOutId] = useState("");
  const [inId, setInId] = useState("");
  const initialPlayback: PlaybackKind =
    phase === "half-time"
      ? "first-half"
      : phase === "second-half"
        ? "second-half"
        : "final";
  const [playback, setPlayback] = useState<PlaybackKind | null>(() =>
    hasPlayed(matchKey, initialPlayback) ? null : initialPlayback,
  );
  const [elapsed, setElapsed] = useState(0);
  const [speed, setSpeed] = useState<number>(loadPlaybackSpeed);
  const [paused, setPaused] = useState(false);
  const speedRef = useRef(speed);
  const elapsedRef = useRef(0);
  const feedRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  const handleSpeedChange = (value: number) => {
    speedRef.current = value;
    setSpeed(value);
    savePlaybackSpeed(value);
  };

  const commentary = useMemo(() => {
    if (!playback) return null;
    const events = snapshot.events;
    const halftimeIndex = events.findIndex((event) => event.type === "halftime");
    const firstHalfEvents =
      halftimeIndex >= 0 ? events.slice(0, halftimeIndex) : events;
    let chunk: MatchEvent[];
    let initialGoals: { home: number; away: number };
    if (playback === "first-half") {
      chunk = firstHalfEvents.filter((event) => event.type !== "fulltime");
      initialGoals = { home: 0, away: 0 };
    } else if (playback === "second-half") {
      const afterHalftime =
        halftimeIndex >= 0 ? events.slice(halftimeIndex + 1) : [];
      chunk = afterHalftime.filter(
        (event) => event.minute <= 60 && event.type !== "fulltime",
      );
      initialGoals = countGoals(
        firstHalfEvents,
        fixture.homeId,
        fixture.awayId,
      );
    } else {
      chunk = events.filter(
        (event) => event.minute > 60 && event.type !== "fulltime",
      );
      initialGoals = countGoals(
        events.filter((event) => event.minute <= 60),
        fixture.homeId,
        fixture.awayId,
      );
    }
    const beats = buildBeats(chunk, playback);
    const total = beats[beats.length - 1]?.time ?? 0;
    return { beats, total, initialGoals };
  }, [playback, snapshot.events, fixture.homeId, fixture.awayId]);

  useEffect(() => {
    elapsedRef.current = 0;
    setElapsed(0);
    setPaused(false);
  }, [playback, matchKey]);

  useEffect(() => {
    if (!playback || !commentary || paused) return;
    let last = performance.now();
    let elapsedMs = elapsedRef.current;
    const timer = window.setInterval(() => {
      const now = performance.now();
      elapsedMs += (now - last) * speedRef.current;
      last = now;
      elapsedRef.current = elapsedMs;
      if (elapsedMs >= commentary.total + 700) {
        window.clearInterval(timer);
        markPlayed(matchKey, playback);
        setPlayback(null);
      } else {
        setElapsed(elapsedMs);
      }
    }, 80);
    return () => window.clearInterval(timer);
  }, [playback, commentary, matchKey, paused]);

  const visibleBeats = useMemo(
    () =>
      commentary
        ? commentary.beats.filter((beat) => beat.time <= elapsed)
        : [],
    [commentary, elapsed],
  );

  // Match sounds: crowd ambience while the commentary plays, whistle and cheer.
  const soundBeatRef = useRef(0);
  useEffect(() => {
    if (!playback || paused) return;
    soundBeatRef.current = 0;
    startCrowdLoop();
    return () => stopCrowdLoop();
  }, [playback, paused]);

  useEffect(() => {
    if (!playback) return;
    if (visibleBeats.length <= soundBeatRef.current) return;
    const fresh = visibleBeats.slice(soundBeatRef.current);
    soundBeatRef.current = visibleBeats.length;
    for (const beat of fresh) {
      if (beat.kind === "kickoff") playWhistle("start");
      else if (beat.kind === "end") playWhistle("end");
      else if (beat.event?.type === "goal") playGoalCheer();
    }
  }, [playback, visibleBeats]);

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
    phase !== "full-time" &&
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

  const togglePause = () => {
    setPaused((value) => !value);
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
            Telecronaca ·{" "}
            {playback === "first-half"
              ? "Primo tempo"
              : playback === "second-half"
                ? "Secondo tempo · 46'-60'"
                : "Secondo tempo · 60'-90'"}
            <small>
              {competitionLabel ?? `Giornata ${matchday} di ${totalMatchdays}`}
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

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="cm-note" style={{ margin: 0, fontWeight: 700 }}>
                Velocità telecronaca
              </span>
              <div
                className="flex flex-wrap items-center gap-1"
                role="group"
                aria-label="Velocità telecronaca"
              >
                {SPEED_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={speed === option.value}
                    onClick={() => handleSpeedChange(option.value)}
                    className={`cm-btn cm-btn-sm${speed === option.value ? " cm-btn-gold" : ""}`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            {goalBeat?.event && (
              <div className="cm-goal-banner" role="status">
                ⚽ GOL! {formatMinute(goalBeat.minute, goalBeat.extraMinute)}{" "}
                <PlayerLink playerId={goalBeat.event.playerId}>
                  {getPlayerName(goalBeat.event.playerId) ?? "Sconosciuto"}
                </PlayerLink>
                <small>
                  {homeAbbr} {liveScore.home} - {liveScore.away} {awayAbbr}
                  {goalBeat.event.secondaryPlayerId ? (
                    <>
                      {" · assist "}
                      <PlayerLink playerId={goalBeat.event.secondaryPlayerId}>
                        {getPlayerName(goalBeat.event.secondaryPlayerId) ?? "—"}
                      </PlayerLink>
                    </>
                  ) : (
                    ""
                  )}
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
                {paused
                  ? "Telecronaca in pausa: puoi cambiare tattica e giocatori."
                  : "Scegli tu la velocità: da 0,5× a 3×."}
              </span>
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  className={`cm-btn cm-btn-sm${paused ? " cm-btn-gold" : ""}`}
                  onClick={togglePause}
                >
                  {paused ? "Riprendi" : "Pausa"}
                </button>
                <button
                  type="button"
                  className="cm-btn cm-btn-sm"
                  onClick={handleSkipPlayback}
                >
                  {playback === "first-half"
                    ? "Salta all'intervallo"
                    : playback === "second-half"
                      ? "Salta alla pausa tattica"
                      : "Salta al fischio finale"}
                </button>
              </div>
            </div>
          </div>
        </section>

        {paused && phase !== "full-time" && (
          <section className="cm-panel">
            <div className="cm-panel-head">
              Pausa · Sostituzioni{" "}
              <small>{userPlayers.substitutionsLeft} rimaste su 5</small>
            </div>
            <div className="cm-panel-body space-y-2">
              {message && (
                <div className="cm-banner cm-banner-info">{message}</div>
              )}
              {canSub ? (
                <>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div className="cm-subpanel" style={{ padding: 6 }}>
                      <p className="cm-detail-title" style={{ marginBottom: 4 }}>
                        Esce dal campo ({userPlayers.onPitch.length})
                      </p>
                      <div style={{ maxHeight: 170, overflowY: "auto" }}>
                        <table className="cm-table">
                          <tbody>
                            {userPlayers.onPitch.map((player) => {
                              const selected = outId === player.playerId;
                              return (
                                <tr
                                  key={player.playerId}
                                  className={`cm-row-click${selected ? " is-selected" : ""}`}
                                  onClick={() =>
                                    setOutId(selected ? "" : player.playerId)
                                  }
                                >
                                  <td>
                                    <span style={{ fontWeight: 700 }}>
                                      {player.name}
                                    </span>
                                    <span
                                      style={{
                                        display: "block",
                                        fontSize: 10,
                                        color: selected
                                          ? "#1e2b0e"
                                          : "var(--cm-muted)",
                                      }}
                                    >
                                      {ROLE_LABELS[player.role]} · {player.stamina}%
                                    </span>
                                  </td>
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
                      <div style={{ maxHeight: 170, overflowY: "auto" }}>
                        <table className="cm-table">
                          <tbody>
                            {userPlayers.bench.map((player) => {
                              const selected = inId === player.playerId;
                              return (
                                <tr
                                  key={player.playerId}
                                  className={`cm-row-click${selected ? " is-selected" : ""}`}
                                  onClick={() =>
                                    setInId(selected ? "" : player.playerId)
                                  }
                                >
                                  <td>
                                    <span style={{ fontWeight: 700 }}>
                                      {player.name}
                                    </span>
                                    <span
                                      style={{
                                        display: "block",
                                        fontSize: 10,
                                        color: selected
                                          ? "#1e2b0e"
                                          : "var(--cm-muted)",
                                      }}
                                    >
                                      {ROLE_LABELS[player.role]} · {player.stamina}%
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      className="cm-btn"
                      onClick={handleSubstitute}
                      disabled={!outId || !inId}
                    >
                      Effettua sostituzione
                    </button>
                  </div>
                  <p className="cm-note" style={{ margin: 0 }}>
                    Tocca un giocatore in campo e uno in panchina, poi premi
                    Effettua sostituzione. La telecronaca resta ferma finché non
                    premi Riprendi.
                  </p>
                </>
              ) : (
                <p className="cm-note" style={{ margin: 0 }}>
                  {userPlayers.substitutionsLeft <= 0
                    ? "Hai già usato tutte le sostituzioni."
                    : "Panchina vuota: nessuna sostituzione disponibile."}
                </p>
              )}
            </div>
          </section>
        )}

        {paused && phase !== "full-time" && (
          <section className="cm-panel">
            <div className="cm-panel-head">
              Pausa · Tattica{" "}
              <small>
                {userTactics.formation} · {MENTALITY_LABELS[userTactics.mentality]}
              </small>
            </div>
            <div className="cm-panel-body">
              <InMatchTactics tactics={userTactics} onChange={onUpdateTactics} />
            </div>
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <section className="cm-panel">
        <div className="cm-panel-head">
          {phase === "half-time"
            ? "Intervallo"
            : phase === "second-half"
              ? "Pausa tattica · 60'"
              : "Fischio finale"}
          <small>
            {competitionLabel ?? `Giornata ${matchday} di ${totalMatchdays}`}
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
              ? "Primo tempo finito. Cambia tattica o giocatori, poi gioca il secondo tempo."
              : phase === "second-half"
                ? "Minuto 60: cambia tattica o giocatori, poi continua il secondo tempo."
                : `${resultText} ${userGoals} - ${opponentGoals}`}
          </p>
          {phase === "full-time" && resultNote && (
            <p
              role="status"
              style={{
                textAlign: "center",
                margin: "4px 0 0",
                fontSize: 12,
                fontWeight: 700,
                color: "var(--cm-yellow)",
              }}
            >
              {resultNote}
            </p>
          )}
          <ScorersList events={snapshot.events} />
          {phase === "full-time" &&
            unavailableNext &&
            unavailableNext.length > 0 && (
              <div
                className="cm-banner cm-banner-danger"
                role="status"
                style={{ marginTop: 8 }}
              >
                <strong>Non disponibili per la prossima giornata:</strong>{" "}
                {unavailableNext.map((entry, index) => (
                  <span key={entry.id}>
                    {index > 0 ? " · " : ""}
                    <PlayerLink playerId={entry.id}>{entry.name}</PlayerLink> (
                    {entry.reason})
                  </span>
                ))}
              </div>
            )}
        </div>
      </section>

      {phase !== "full-time" && (
        <section className="cm-panel">
          <div className="cm-panel-head">
            {phase === "half-time"
              ? "Sostituzioni · intervallo"
              : "Sostituzioni · pausa tattica"}{" "}
            <small>{userPlayers.substitutionsLeft} rimaste su 5</small>
          </div>
          <div className="cm-panel-body space-y-2">
            {message && <div className="cm-banner cm-banner-info">{message}</div>}

            {userSubs.length > 0 && (
              <ul style={{ margin: 0, padding: 0, listStyle: "none" }} className="space-y-1">
                {userSubs.map((event, index) => (
                  <li key={index} style={{ fontSize: 11 }}>
                    <span className="cm-chip cm-chip-gold" style={{ marginRight: 5 }}>
                      <PlayerLink playerId={event.secondaryPlayerId}>
                        {getPlayerName(event.secondaryPlayerId) ?? "—"}
                      </PlayerLink>
                    </span>
                    <span style={{ color: "var(--cm-muted)" }}>
                      entra per{" "}
                      <PlayerLink playerId={event.playerId}>
                        {getPlayerName(event.playerId) ?? "—"}
                      </PlayerLink>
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
                Esce{" "}
                <PlayerLink playerId={outId}>{getPlayerName(outId) ?? "—"}</PlayerLink>{" "}
                · Entra{" "}
                <PlayerLink playerId={inId}>{getPlayerName(inId) ?? "—"}</PlayerLink>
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
                onClick={
                  phase === "half-time"
                    ? onStartSecondHalf
                    : onResumeSecondHalf
                }
              >
                {phase === "half-time"
                  ? "Inizia secondo tempo"
                  : "Continua secondo tempo"}
              </button>
            </div>

            {!canSub && (
              <p className="cm-note" style={{ margin: 0 }}>
                {userPlayers.substitutionsLeft <= 0
                  ? "Hai già usato tutte le sostituzioni."
                  : userPlayers.bench.length === 0
                    ? "Panchina vuota: nessuna sostituzione disponibile."
                    : "Sostituzioni disponibili solo nei break della partita."}
              </p>
            )}
            {canSub && !(outId && inId) && (
              <p className="cm-note" style={{ margin: 0 }}>
                Fino a 5 sostituzioni. Tocca un giocatore in campo e uno in
                panchina, poi premi Effettua sostituzione. Puoi farlo in pausa,
                all'intervallo e alla pausa tattica del 60'.
              </p>
            )}
          </div>
        </section>
      )}

      {phase !== "full-time" && (
        <section className="cm-panel">
          <div className="cm-panel-head">
            Tattica in partita{" "}
            <small>
              {userTactics.formation} · {" "}
              {MENTALITY_LABELS[userTactics.mentality]}
            </small>
          </div>
          <div className="cm-panel-body">
            <InMatchTactics tactics={userTactics} onChange={onUpdateTactics} />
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
            <ShareMatchButton
              data={{
                seasonLabel,
                stageLabel: competitionLabel,
                matchday,
                totalMatchdays,
                homeName: homeClub?.documented.name ?? fixture.homeId,
                awayName: awayClub?.documented.name ?? fixture.awayId,
                homeAbbr,
                awayAbbr,
                homeGoals: snapshot.homeGoals,
                awayGoals: snapshot.awayGoals,
                homeColor: homeClub?.documented.primaryColor ?? "#2f5525",
                awayColor: awayClub?.documented.primaryColor ?? "#2f5525",
                scorers: snapshot.events
                  .filter((event) => event.type === "goal")
                  .map((goal) => ({
                    name: getPlayerName(goal.playerId) ?? "Sconosciuto",
                    minute: formatMinute(goal.minute, goal.extraMinute),
                    teamAbbr: getClub(goal.teamId)?.documented.abbreviation ?? "",
                  })),
                userSide: userIsHome ? "home" : "away",
              }}
            />
          </div>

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
