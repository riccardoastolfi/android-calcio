import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Pause, Play } from "lucide-react";
import {
  ARENA_MARGIN,
  GOAL_Y_MAX,
  GOAL_Y_MIN,
  PITCH_LENGTH,
  PITCH_WIDTH,
  SHOOT_FULL_CHARGE_SECONDS,
  applyArcadeTeamTactics,
  arcadeDirectionLabel,
  buildArcadeMatchResult,
  resolveArcadeSetPiece,
  startSecondHalf,
  stepArcadeGame,
  substituteArcadePlayer,
  type ArcadeGameState,
  type ArcadeInput,
  type ArcadeMatchSetup,
  type ArcadePlayerState,
} from "../../arcade/arcadeEngine";
import { FORMATION_NAMES, type FormationName, type MatchResult, type Mentality } from "../../engine";
import { PlayerLink } from "./PlayerLink";
import ShareMatchButton from "./ShareMatchButton";
import type { MatchShareData } from "./shareCard";
import {
  playGoalCheer,
  playWhistle,
  startCrowdLoop,
  stopCrowdLoop,
} from "../../lib/matchAudio";
import "../../seriea-arcade.css";

interface ArcadeMatchViewProps {
  game: ArcadeGameState;
  setup: ArcadeMatchSetup;
  finished: boolean;
  onFinish: (result: MatchResult) => void;
  onClose: () => void;
}

const MENTALITY_OPTIONS: readonly { id: Mentality; label: string }[] = [
  { id: "veryDefensive", label: "Ultra difensiva" },
  { id: "defensive", label: "Difensiva" },
  { id: "balanced", label: "Equilibrata" },
  { id: "attacking", label: "Offensiva" },
  { id: "veryAttacking", label: "Ultra offensiva" },
];

interface HudState {
  clockMinute: number;
  half: 1 | 2;
  phase: ArcadeGameState["phase"];
  homeScore: number;
  awayScore: number;
  controlledName: string | null;
  goalKey: string | null;
  charge: number;
  setPiece: {
    kind: "penalty" | "free-kick";
    takerName: string;
    outcome: "goal" | "saved" | "missed" | null;
    outcomeText: string | null;
  } | null;
}

function findPlayerInGame(
  game: ArcadeGameState,
  playerId: string | null,
): ArcadePlayerState | null {
  if (!playerId) return null;
  for (const team of game.teams) {
    for (const player of team.players) {
      if (player.id === playerId) return player;
    }
  }
  return null;
}

function snapshotHud(game: ArcadeGameState): HudState {
  const controlled = findPlayerInGame(game, game.controlledId);
  const goal = game.lastGoal;
  const setPiece = game.setPiece;
  const taker = setPiece ? findPlayerInGame(game, setPiece.takerId) : null;
  return {
    clockMinute: Math.floor(game.clock),
    half: game.half,
    phase: game.phase,
    homeScore: game.teams[0].score,
    awayScore: game.teams[1].score,
    controlledName: controlled?.name ?? null,
    goalKey: goal
      ? `${goal.minute}-${goal.team}-${goal.scorerName}-${goal.assistName ?? ""}`
      : null,
    charge: Math.round(
      Math.min(1, game.shootCharge / SHOOT_FULL_CHARGE_SECONDS) * 20,
    ),
    setPiece: setPiece
      ? {
          kind: setPiece.kind,
          takerName: taker?.name ?? "Il tiratore",
          outcome: setPiece.outcome ?? null,
          outcomeText: setPiece.outcomeText ?? null,
        }
      : null,
  };
}

function drawFrame(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  game: ArcadeGameState,
): void {
  const width = canvas.width;
  const height = canvas.height;
  if (width < 2 || height < 2) return;
  const scale = Math.min(
    width / (PITCH_LENGTH + 2 * ARENA_MARGIN),
    height / (PITCH_WIDTH + 2 * ARENA_MARGIN),
  );
  const offsetX = (width - PITCH_LENGTH * scale) / 2;
  const offsetY = (height - PITCH_WIDTH * scale) / 2;
  const sx = (x: number) => offsetX + x * scale;
  const sy = (y: number) => offsetY + y * scale;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "#142a0d";
  ctx.fillRect(0, 0, width, height);

  // Mown grass stripes.
  for (let index = 0; index < 12; index += 1) {
    ctx.fillStyle = index % 2 === 0 ? "#3e7c33" : "#36702c";
    ctx.fillRect(sx(index * 10), sy(0), 10 * scale + 1, PITCH_WIDTH * scale);
  }

  const lineWidth = Math.max(1, scale * 0.28);
  ctx.strokeStyle = "rgba(240, 247, 226, 0.82)";
  ctx.fillStyle = "rgba(240, 247, 226, 0.82)";
  ctx.lineWidth = lineWidth;

  // Outer border and halfway line.
  ctx.strokeRect(sx(0), sy(0), PITCH_LENGTH * scale, PITCH_WIDTH * scale);
  ctx.beginPath();
  ctx.moveTo(sx(PITCH_LENGTH / 2), sy(0));
  ctx.lineTo(sx(PITCH_LENGTH / 2), sy(PITCH_WIDTH));
  ctx.stroke();

  // Centre circle and spot.
  ctx.beginPath();
  ctx.arc(sx(PITCH_LENGTH / 2), sy(PITCH_WIDTH / 2), 9.15 * scale, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(sx(PITCH_LENGTH / 2), sy(PITCH_WIDTH / 2), Math.max(1, scale * 0.45), 0, Math.PI * 2);
  ctx.fill();

  // Penalty areas, six-yard boxes and spots at both ends.
  for (const side of [0, 1]) {
    const x0 = side === 0 ? 0 : PITCH_LENGTH - 16.5;
    const sixX = side === 0 ? 0 : PITCH_LENGTH - 5.5;
    ctx.strokeRect(sx(x0), sy(PITCH_WIDTH / 2 - 20.15), 16.5 * scale, 40.3 * scale);
    ctx.strokeRect(sx(sixX), sy(PITCH_WIDTH / 2 - 9.15), 5.5 * scale, 18.3 * scale);
    const spotX = side === 0 ? 11 : PITCH_LENGTH - 11;
    ctx.beginPath();
    ctx.arc(sx(spotX), sy(PITCH_WIDTH / 2), Math.max(1, scale * 0.4), 0, Math.PI * 2);
    ctx.fill();
    // Goal frame and net hint.
    const goalX = side === 0 ? -2.4 : PITCH_LENGTH;
    ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
    ctx.fillRect(sx(goalX), sy(GOAL_Y_MIN), 2.4 * scale, (GOAL_Y_MAX - GOAL_Y_MIN) * scale);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
    ctx.lineWidth = Math.max(1.2, scale * 0.4);
    ctx.strokeRect(sx(goalX), sy(GOAL_Y_MIN), 2.4 * scale, (GOAL_Y_MAX - GOAL_Y_MIN) * scale);
  }

  // Players.
  for (const team of game.teams) {
    for (const player of team.players) {
      if (player.sentOff) continue;
      const px = sx(player.x);
      const py = sy(player.y);
      const radius = Math.max(3.2, scale * 1.55);
      ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
      ctx.beginPath();
      ctx.ellipse(px + radius * 0.3, py + radius * 0.6, radius, radius * 0.6, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = player.isGK ? "#f3d64b" : team.primaryColor;
      ctx.beginPath();
      ctx.arc(px, py, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = Math.max(1, scale * 0.3);
      ctx.strokeStyle = player.isGK ? "#6b5a10" : "rgba(245, 245, 232, 0.9)";
      ctx.stroke();

      // Shorts and head.
      ctx.fillStyle = player.isGK ? "#3c3c3c" : team.secondaryColor || "#202020";
      ctx.beginPath();
      ctx.ellipse(px, py + radius * 0.55, radius * 0.72, radius * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f2c9a0";
      ctx.beginPath();
      ctx.arc(px, py - radius * 0.42, radius * 0.45, 0, Math.PI * 2);
      ctx.fill();

      if (player.yellowCards > 0) {
        ctx.fillStyle = "#ffd83d";
        ctx.fillRect(px + radius * 0.75, py - radius * 1.5, radius * 0.5, radius * 0.8);
      }
      if (team.index === game.userTeam && player.id === game.controlledId) {
        ctx.strokeStyle = "#ffe36a";
        ctx.lineWidth = Math.max(1.5, scale * 0.45);
        ctx.beginPath();
        ctx.arc(px, py, radius + Math.max(1.6, scale * 0.55), 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = "#ffe36a";
        ctx.beginPath();
        ctx.moveTo(px, py - radius * 2.15);
        ctx.lineTo(px - radius * 0.6, py - radius * 3.05);
        ctx.lineTo(px + radius * 0.6, py - radius * 3.05);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  // Ball.
  const bx = sx(game.ball.x);
  const by = sy(game.ball.y);
  const ballRadius = Math.max(2.4, scale * 0.62);
  ctx.fillStyle = "rgba(0, 0, 0, 0.3)";
  ctx.beginPath();
  ctx.ellipse(bx + ballRadius * 0.3, by + ballRadius * 0.7, ballRadius, ballRadius * 0.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fdfdf2";
  ctx.beginPath();
  ctx.arc(bx, by, ballRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = Math.max(1, scale * 0.22);
  ctx.strokeStyle = "#1e1e1e";
  ctx.stroke();
  ctx.fillStyle = "#1e1e1e";
  ctx.beginPath();
  ctx.arc(bx, by, ballRadius * 0.32, 0, Math.PI * 2);
  ctx.fill();
}

function readInput(
  keys: Set<string>,
  stick: { x: number; y: number },
  flags: { pass: boolean; tackle: boolean; shoot: boolean },
): ArcadeInput {
  let dx = stick.x;
  let dy = stick.y;
  const stickLength = Math.hypot(dx, dy);
  if (stickLength < 0.15) {
    dx = 0;
    dy = 0;
    if (keys.has("arrowleft") || keys.has("a")) dx -= 1;
    if (keys.has("arrowright") || keys.has("d")) dx += 1;
    if (keys.has("arrowup") || keys.has("w")) dy -= 1;
    if (keys.has("arrowdown") || keys.has("s")) dy += 1;
  }
  return {
    dx,
    dy,
    sprint: keys.has("shift") || stickLength > 0.93,
    pass: flags.pass,
    shoot: keys.has("x") || keys.has("k") || flags.shoot,
    tackle: flags.tackle,
  };
}

export default function ArcadeMatchView({
  game,
  setup,
  finished,
  onFinish,
  onClose,
}: ArcadeMatchViewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stickBaseRef = useRef<HTMLDivElement | null>(null);
  const keysRef = useRef<Set<string>>(new Set());
  const stickRef = useRef({ x: 0, y: 0 });
  const flagsRef = useRef({ pass: false, tackle: false, shoot: false });
  const stickPointerRef = useRef<number | null>(null);
  const stickOriginRef = useRef({ x: 0, y: 0 });
  const pausedRef = useRef(false);
  const finishedRef = useRef(false);
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  const [hud, setHud] = useState<HudState>(() => snapshotHud(game));
  const [paused, setPaused] = useState(false);
  const [subOutId, setSubOutId] = useState("");
  const [subInId, setSubInId] = useState("");
  const [subMessage, setSubMessage] = useState<string | null>(null);
  const [, setBenchVersion] = useState(0);
  const [shootHeld, setShootHeld] = useState(false);
  const [stickVisual, setStickVisual] = useState({ x: 0, y: 0 });
  const [userFormation, setUserFormation] = useState<FormationName>(
    () => game.teams[setup.userTeamIndex].formation,
  );
  const [userMentality, setUserMentality] = useState<Mentality>(
    () => game.teams[setup.userTeamIndex].mentality,
  );

  // Match sounds: crowd ambience, goal cheer and referee whistle.
  const prevGoalKeyRef = useRef<string | null>(null);
  const prevPhaseRef = useRef<HudState["phase"] | null>(null);

  useEffect(() => {
    if (paused || hud.phase === "fulltime") {
      stopCrowdLoop();
      return;
    }
    startCrowdLoop();
    return () => stopCrowdLoop();
  }, [paused, hud.phase === "fulltime"]);

  useEffect(() => {
    if (hud.goalKey && hud.goalKey !== prevGoalKeyRef.current) {
      playGoalCheer();
    }
    prevGoalKeyRef.current = hud.goalKey;
  }, [hud.goalKey]);

  useEffect(() => {
    const previous = prevPhaseRef.current;
    prevPhaseRef.current = hud.phase;
    if (previous === hud.phase) return;
    if (previous === null) {
      if (hud.phase === "playing") playWhistle("start");
      return;
    }
    if (hud.phase === "halftime" || hud.phase === "fulltime") {
      playWhistle("end");
    } else if (previous === "halftime") {
      playWhistle("start");
    }
  }, [hud.phase]);

  // Canvas size follows its container.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const nextWidth = Math.max(1, Math.round(rect.width * dpr));
      const nextHeight = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== nextWidth || canvas.height !== nextHeight) {
        canvas.width = nextWidth;
        canvas.height = nextHeight;
      }
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  // Keyboard controls.
  useEffect(() => {
    const handleDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) {
        return;
      }
      if (
        ["arrowup", "arrowdown", "arrowleft", "arrowright", "z", "x", "c"].includes(key)
      ) {
        event.preventDefault();
      }
      keysRef.current.add(key);
      if (event.repeat) return;
      if (key === "z" || key === "j") flagsRef.current.pass = true;
      if (key === "c" || key === "l") flagsRef.current.tackle = true;
      if (key === "p" || key === "escape") {
        const phase = game.phase;
        if (phase === "playing" || phase === "goal") {
          pausedRef.current = !pausedRef.current;
          game.shootCharge = 0;
          game.prevShootHeld = false;
          setPaused(pausedRef.current);
        }
      }
    };
    const handleUp = (event: KeyboardEvent) => {
      keysRef.current.delete(event.key.toLowerCase());
    };
    const handleBlur = () => {
      keysRef.current.clear();
      flagsRef.current = { pass: false, tackle: false, shoot: false };
      stickRef.current = { x: 0, y: 0 };
      setShootHeld(false);
      setStickVisual({ x: 0, y: 0 });
    };
    window.addEventListener("keydown", handleDown);
    window.addEventListener("keyup", handleUp);
    window.addEventListener("blur", handleBlur);
    return () => {
      window.removeEventListener("keydown", handleDown);
      window.removeEventListener("keyup", handleUp);
      window.removeEventListener("blur", handleBlur);
    };
  }, [game]);

  // Main loop: step the engine and draw on every animation frame.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    let frame = 0;
    let last = performance.now();
    let lastHud = "";
    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      if (!pausedRef.current) {
        stepArcadeGame(game, readInput(keysRef.current, stickRef.current, flagsRef.current), dt);
      }
      flagsRef.current.pass = false;
      flagsRef.current.tackle = false;
      drawFrame(context, canvas, game);
      if (game.phase === "fulltime" && !finishedRef.current) {
        finishedRef.current = true;
        onFinishRef.current(buildArcadeMatchResult(game));
      }
      const next = snapshotHud(game);
      const serialized = JSON.stringify(next);
      if (serialized !== lastHud) {
        lastHud = serialized;
        setHud(next);
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [game]);

  const togglePause = () => {
    if (game.phase !== "playing" && game.phase !== "goal") return;
    pausedRef.current = !pausedRef.current;
    game.shootCharge = 0;
    game.prevShootHeld = false;
    setPaused(pausedRef.current);
  };

  const updateStick = (clientX: number, clientY: number) => {
    const base = stickBaseRef.current;
    if (!base) return;
    const rect = base.getBoundingClientRect();
    const radius = Math.max(20, rect.width / 2 - 14);
    let dx = (clientX - stickOriginRef.current.x) / radius;
    let dy = (clientY - stickOriginRef.current.y) / radius;
    const length = Math.hypot(dx, dy);
    if (length > 1) {
      dx /= length;
      dy /= length;
    }
    stickRef.current = { x: dx, y: dy };
    setStickVisual({ x: dx, y: dy });
  };

  const handleStickDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const base = stickBaseRef.current;
    if (!base) return;
    stickPointerRef.current = event.pointerId;
    base.setPointerCapture(event.pointerId);
    const rect = base.getBoundingClientRect();
    stickOriginRef.current = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
    updateStick(event.clientX, event.clientY);
  };

  const handleStickMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (stickPointerRef.current !== event.pointerId) return;
    event.preventDefault();
    updateStick(event.clientX, event.clientY);
  };

  const handleStickUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (stickPointerRef.current !== event.pointerId) return;
    stickPointerRef.current = null;
    stickRef.current = { x: 0, y: 0 };
    setStickVisual({ x: 0, y: 0 });
  };

  const setShoot = (held: boolean) => {
    flagsRef.current.shoot = held;
    setShootHeld(held);
  };

  const handleSecondHalf = () => {
    pausedRef.current = false;
    setPaused(false);
    startSecondHalf(game);
    setHud(snapshotHud(game));
  };

  const changeTactics = (patch: { formation?: FormationName; mentality?: Mentality }) => {
    applyArcadeTeamTactics(game, setup.userTeamIndex, patch);
    if (patch.formation) setUserFormation(patch.formation);
    if (patch.mentality) setUserMentality(patch.mentality);
  };

  const handleSubstitute = () => {
    if (!subOutId || !subInId) return;
    const result = substituteArcadePlayer(
      game,
      setup.userTeamIndex,
      subOutId,
      subInId,
    );
    setSubMessage(result.message);
    if (result.ok) {
      setSubOutId("");
      setSubInId("");
      setBenchVersion((value) => value + 1);
      setHud(snapshotHud(game));
    }
  };

  const renderSubsPanel = () => {
    const userTeam = game.teams[setup.userTeamIndex];
    const available = userTeam.bench;
    const canSub =
      userTeam.substitutionsLeft > 0 &&
      available.length > 0 &&
      userTeam.players.length > 0;
    return (
      <section className="cm-panel">
        <div className="cm-panel-head">
          Sostituzioni{" "}
          <small>{userTeam.substitutionsLeft} rimaste su 5</small>
        </div>
        <div className="cm-panel-body space-y-2">
          {subMessage && (
            <div className="cm-banner cm-banner-info" role="status">
              {subMessage}
            </div>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="cm-subpanel" style={{ padding: 6 }}>
              <p className="cm-detail-title" style={{ marginBottom: 4 }}>
                Esce dal campo ({userTeam.players.length})
              </p>
              <div style={{ maxHeight: 170, overflowY: "auto" }}>
                <table className="cm-table">
                  <tbody>
                    {userTeam.players.map((player) => {
                      const selected = subOutId === player.id;
                      return (
                        <tr
                          key={player.id}
                          className={`cm-row-click${selected ? " is-selected" : ""}`}
                          onClick={() => {
                            if (!canSub) return;
                            setSubOutId(selected ? "" : player.id);
                            setSubMessage(null);
                          }}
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
                              {player.isGK ? "Portiere" : "In campo"}
                              {player.started ? "" : " · entrato"}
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
                Entra dalla panchina ({available.length})
              </p>
              {available.length === 0 ? (
                <p className="cm-note" style={{ margin: 0 }}>
                  Nessun giocatore disponibile in panchina.
                </p>
              ) : (
                <div style={{ maxHeight: 170, overflowY: "auto" }}>
                  <table className="cm-table">
                    <tbody>
                      {available.map((player) => {
                        const selected = subInId === player.id;
                        return (
                          <tr
                            key={player.id}
                            className={`cm-row-click${selected ? " is-selected" : ""}`}
                            onClick={() => {
                              if (!canSub) return;
                              setSubInId(selected ? "" : player.id);
                              setSubMessage(null);
                            }}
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
                                {player.isGK ? "Portiere" : "Panchina"} ·{" "}
                                {player.ability.toFixed(1)}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="cm-btn"
              disabled={!canSub || !subOutId || !subInId}
              onClick={handleSubstitute}
            >
              Effettua sostituzione
            </button>
          </div>
          <p className="cm-note" style={{ margin: 0 }}>
            Puoi cambiare i giocatori quando la partita è in pausa o
            all'intervallo. Fino a 5 sostituzioni.
          </p>
        </div>
      </section>
    );
  };

  const scoreLine = `${hud.homeScore} - ${hud.awayScore}`;
  const clockLabel =
    hud.phase === "halftime"
      ? "Intervallo"
      : hud.phase === "fulltime"
        ? "Fischio finale"
        : `${hud.clockMinute}' · ${hud.half === 1 ? "1° tempo" : "2° tempo"}`;
  const namesById = new Map<string, string>();
  for (const team of game.teams) {
    for (const player of team.players) namesById.set(player.id, player.name);
  }
  const goalEvents = game.events.filter((event) => event.type === "goal");
  const lastGoal = game.lastGoal;
  const showPause = paused && (hud.phase === "playing" || hud.phase === "goal");
  const fullTime = hud.phase === "fulltime";
  const fullTimeResult = fullTime ? buildArcadeMatchResult(game) : null;
  const possessionTotal =
    game.teams[0].possessionSeconds + game.teams[1].possessionSeconds;
  const possessionPct = (teamIndex: 0 | 1) =>
    possessionTotal > 0
      ? Math.round((game.teams[teamIndex].possessionSeconds / possessionTotal) * 100)
      : 50;
  const bestPlayers = fullTimeResult
    ? Object.values(fullTimeResult.players)
        .filter((entry) => entry.minutes > 0)
        .sort((a, b) => b.rating - a.rating)
        .slice(0, 5)
    : [];

  const shareData: MatchShareData = {
    seasonLabel: setup.seasonLabel,
    ...(setup.stageLabel ? { stageLabel: setup.stageLabel } : {}),
    matchday: setup.matchday,
    totalMatchdays: setup.totalMatchdays,
    homeName: setup.home.name,
    awayName: setup.away.name,
    homeAbbr: setup.home.abbreviation,
    awayAbbr: setup.away.abbreviation,
    homeGoals: hud.homeScore,
    awayGoals: hud.awayScore,
    homeColor: setup.home.primaryColor,
    awayColor: setup.away.primaryColor,
    scorers: goalEvents.map((event) => ({
      name: namesById.get(event.playerId ?? "") ?? "Sconosciuto",
      minute: `${event.minute}${event.extraMinute ? `+${event.extraMinute}` : ""}'`,
      teamAbbr:
        event.teamId === setup.home.clubId
          ? setup.home.abbreviation
          : setup.away.abbreviation,
    })),
    userSide: setup.userTeamIndex === 0 ? "home" : "away",
  };

  return (
    <div className="cm-arcade">
      <div className="cm-arcade-top">
        <span className="cm-arcade-title">
          {setup.stageLabel ??
            `Serie A ${setup.seasonLabel} · Giornata ${setup.matchday} di ${setup.totalMatchdays}`}
        </span>
        <button
          type="button"
          className="cm-btn cm-btn-sm"
          onClick={togglePause}
          disabled={
            hud.phase === "halftime" ||
            hud.phase === "fulltime" ||
            hud.phase === "setpiece"
          }
          aria-label={paused ? "Riprendi la partita" : "Metti in pausa"}
        >
          {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}{" "}
          {paused ? "Riprendi" : "Pausa"}
        </button>
      </div>

      <div className="cm-arcade-hud" aria-live="polite">
        <div className="cm-arcade-side">
          <span
            className="cm-arcade-swatch"
            style={{
              background: setup.home.primaryColor,
              borderColor: setup.home.secondaryColor,
            }}
          />
          <span className="cm-arcade-side-name">{setup.home.name}</span>
        </div>
        <div className="cm-arcade-center">
          <span className="cm-arcade-score">{scoreLine}</span>
          <span className="cm-arcade-clock">{clockLabel}</span>
        </div>
        <div className="cm-arcade-side cm-arcade-side-away">
          <span className="cm-arcade-side-name">{setup.away.name}</span>
          <span
            className="cm-arcade-swatch"
            style={{
              background: setup.away.primaryColor,
              borderColor: setup.away.secondaryColor,
            }}
          />
        </div>
      </div>

      <div className="cm-arcade-stage">
        <canvas
          ref={canvasRef}
          className="cm-arcade-canvas"
          aria-label="Campo da gioco: partita vista dall'alto"
        />
        <div className="cm-arcade-player">
          <span>
            Controlli: <strong>{hud.controlledName ?? "—"}</strong>
          </span>
          <span className="cm-arcade-charge" aria-hidden="true">
            <span style={{ width: `${(hud.charge / 20) * 100}%` }} />
          </span>
        </div>
        {hud.phase === "goal" && lastGoal && (
          <div className="cm-arcade-goal" role="status">
            <strong>GOL!</strong> {lastGoal.scorerName} ({lastGoal.minute}'){" "}
            <span>
              {lastGoal.team === 0
                ? setup.home.abbreviation
                : setup.away.abbreviation}
              {lastGoal.assistName ? ` · assist ${lastGoal.assistName}` : ""}
            </span>
          </div>
        )}
        {hud.phase === "setpiece" && hud.setPiece && (
          <div className="cm-arcade-pause cm-arcade-setpiece" role="status">
            <strong>
              {hud.setPiece.kind === "penalty"
                ? "Rigore!"
                : "Punizione pericolosa!"}
            </strong>
            {hud.setPiece.outcome ? (
              <span>{hud.setPiece.outcomeText}</span>
            ) : (
              <>
                <span>
                  Tira {hud.setPiece.takerName}: scegli dove mandare il
                  pallone. Il portiere prova a indovinare.
                </span>
                <div className="cm-arcade-pause-actions">
                  <button
                    type="button"
                    className="cm-btn cm-btn-gold cm-btn-sm"
                    onClick={() => resolveArcadeSetPiece(game, 0)}
                  >
                    Sinistra
                  </button>
                  <button
                    type="button"
                    className="cm-btn cm-btn-sm"
                    onClick={() => resolveArcadeSetPiece(game, 1)}
                  >
                    Centro
                  </button>
                  <button
                    type="button"
                    className="cm-btn cm-btn-sm"
                    onClick={() => resolveArcadeSetPiece(game, 2)}
                  >
                    Destra
                  </button>
                </div>
              </>
            )}
          </div>
        )}
        {showPause && (
          <div className="cm-arcade-pause" role="status">
            <strong>Pausa</strong>
            <div className="cm-arcade-pause-actions">
              <button type="button" className="cm-btn cm-btn-gold" onClick={togglePause}>
                Riprendi
              </button>
              <button
                type="button"
                className="cm-btn cm-btn-sm"
                onClick={onClose}
              >
                Esci dalla partita
              </button>
            </div>
            <span className="cm-note" style={{ margin: 0 }}>
              Sotto il campo puoi fare le sostituzioni.
            </span>
          </div>
        )}
      </div>

      {(showPause || hud.phase === "halftime") && renderSubsPanel()}

      {hud.phase === "halftime" && (
        <section className="cm-panel cm-arcade-result">
          <div className="cm-panel-head">
            Intervallo <small>{clockLabel}</small>
          </div>
          <div className="cm-panel-body" style={{ textAlign: "center" }}>
            <p className="cm-arcade-result-score">
              {setup.home.abbreviation} {hud.homeScore} - {hud.awayScore}{" "}
              {setup.away.abbreviation}
            </p>
            <p className="cm-note" style={{ margin: "4px 0 10px" }}>
              {arcadeDirectionLabel(game)}
            </p>
            <div style={{ textAlign: "left", marginBottom: 10 }}>
              <p className="cm-note" style={{ margin: "0 0 4px" }}>
                Cambi tattici per il secondo tempo
              </p>
              <div
                className="cm-subtabs"
                role="group"
                aria-label="Modulo"
                style={{ flexWrap: "wrap", overflowX: "visible", marginBottom: 6 }}
              >
                {FORMATION_NAMES.map((formation) => (
                  <button
                    key={formation}
                    type="button"
                    aria-pressed={userFormation === formation}
                    className={`cm-subtab${userFormation === formation ? " is-active" : ""}`}
                    onClick={() => changeTactics({ formation })}
                  >
                    {formation}
                  </button>
                ))}
              </div>
              <div
                className="cm-subtabs"
                role="group"
                aria-label="Mentalità"
                style={{ flexWrap: "wrap", overflowX: "visible" }}
              >
                {MENTALITY_OPTIONS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={userMentality === option.id}
                    className={`cm-subtab${userMentality === option.id ? " is-active" : ""}`}
                    onClick={() => changeTactics({ mentality: option.id })}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="button"
              className="cm-btn cm-btn-gold"
              onClick={handleSecondHalf}
            >
              Inizia il secondo tempo
            </button>
          </div>
        </section>
      )}

      {fullTime && (
        <section className="cm-panel cm-arcade-result">
          <div className="cm-panel-head">
            Fischio finale <small>{setup.stageLabel ?? `Giornata ${setup.matchday}`}</small>
          </div>
          <div className="cm-panel-body">
            <p className="cm-arcade-result-score">
              {setup.home.abbreviation} {hud.homeScore} - {hud.awayScore}{" "}
              {setup.away.abbreviation}
            </p>
            {goalEvents.length > 0 ? (
              <ul className="cm-arcade-scorers">
                {goalEvents.map((event, index) => (
                  <li key={`${event.minute}-${index}`}>
                    <span>{event.minute}'</span>{" "}
                    <PlayerLink playerId={event.playerId}>
                      {namesById.get(event.playerId ?? "") ?? "Sconosciuto"}
                    </PlayerLink>{" "}
                    ({event.teamId === setup.home.clubId
                      ? setup.home.abbreviation
                      : setup.away.abbreviation}
                    )
                    {event.secondaryPlayerId ? (
                      <>
                        {", assist "}
                        <PlayerLink playerId={event.secondaryPlayerId}>
                          {namesById.get(event.secondaryPlayerId) ?? ""}
                        </PlayerLink>
                      </>
                    ) : (
                      ""
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="cm-note" style={{ textAlign: "center", margin: "4px 0" }}>
                Nessun gol.
              </p>
            )}
            <div className="cm-table-wrap" style={{ marginTop: 8 }}>
              <table className="cm-table cm-mini-table">
                <thead>
                  <tr>
                    <th>Statistica</th>
                    <th className="cm-center">{setup.home.abbreviation}</th>
                    <th className="cm-center">{setup.away.abbreviation}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Possesso palla</td>
                    <td className="cm-center">{possessionPct(0)}%</td>
                    <td className="cm-center">{possessionPct(1)}%</td>
                  </tr>
                  <tr>
                    <td>Tiri</td>
                    <td className="cm-center">{game.teams[0].shots}</td>
                    <td className="cm-center">{game.teams[1].shots}</td>
                  </tr>
                  <tr>
                    <td>Tiri in porta</td>
                    <td className="cm-center">{game.teams[0].shotsOnTarget}</td>
                    <td className="cm-center">{game.teams[1].shotsOnTarget}</td>
                  </tr>
                  <tr>
                    <td>xG attesi</td>
                    <td className="cm-center">{game.teams[0].xg.toFixed(2)}</td>
                    <td className="cm-center">{game.teams[1].xg.toFixed(2)}</td>
                  </tr>
                  <tr>
                    <td>Passaggi riusciti</td>
                    <td className="cm-center">
                      {game.teams[0].passesCompleted}/{game.teams[0].passesAttempted}
                    </td>
                    <td className="cm-center">
                      {game.teams[1].passesCompleted}/{game.teams[1].passesAttempted}
                    </td>
                  </tr>
                  <tr>
                    <td>Ammonizioni</td>
                    <td className="cm-center">{game.teams[0].yellowCards}</td>
                    <td className="cm-center">{game.teams[1].yellowCards}</td>
                  </tr>
                  <tr>
                    <td>Espulsioni</td>
                    <td className="cm-center">{game.teams[0].redCards}</td>
                    <td className="cm-center">{game.teams[1].redCards}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            {bestPlayers.length > 0 && (
              <div style={{ marginTop: 8 }}>
                <p className="cm-note" style={{ margin: "0 0 4px" }}>
                  Migliori in campo
                </p>
                <ul className="cm-arcade-scorers">
                  {bestPlayers.map((entry) => (
                    <li key={entry.playerId}>
                      <span>{entry.rating.toFixed(1)}</span>{" "}
                      <PlayerLink playerId={entry.playerId}>
                        {namesById.get(entry.playerId) ?? "Sconosciuto"}
                      </PlayerLink>{" "}
                      ({entry.teamId === setup.home.clubId
                        ? setup.home.abbreviation
                        : setup.away.abbreviation}
                      )
                      {entry.goals > 0 ? ` · ${entry.goals} gol` : ""}
                      {entry.assists > 0 ? ` · ${entry.assists} assist` : ""}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="cm-arcade-result-actions">
              <ShareMatchButton data={shareData} className="cm-btn cm-btn-sm" />
              {finished ? (
                <button type="button" className="cm-btn cm-btn-gold" onClick={onClose}>
                  Continua
                </button>
              ) : (
                <span className="cm-note" style={{ margin: 0 }}>
                  Salvataggio del risultato…
                </span>
              )}
            </div>
            <p className="cm-note" style={{ textAlign: "center", margin: "6px 0 0" }}>
              Il risultato è registrato nella carriera.
            </p>
          </div>
        </section>
      )}

      <div className="cm-arcade-controls">
        <div
          ref={stickBaseRef}
          className="cm-arcade-stick"
          onPointerDown={handleStickDown}
          onPointerMove={handleStickMove}
          onPointerUp={handleStickUp}
          onPointerCancel={handleStickUp}
          role="group"
          aria-label="Levetta di movimento"
        >
          <span
            className="cm-arcade-knob"
            style={{
              transform: `translate(calc(-50% + ${stickVisual.x * 36}px), calc(-50% + ${stickVisual.y * 36}px))`,
            }}
          />
        </div>
        <div className="cm-arcade-buttons">
          <button
            type="button"
            className="cm-arcade-btn cm-arcade-btn-pass"
            onPointerDown={(event) => {
              event.preventDefault();
              flagsRef.current.pass = true;
            }}
            onContextMenu={(event) => event.preventDefault()}
          >
            Passaggio
          </button>
          <button
            type="button"
            className="cm-arcade-btn cm-arcade-btn-shoot"
            onPointerDown={(event) => {
              event.preventDefault();
              event.currentTarget.setPointerCapture(event.pointerId);
              setShoot(true);
            }}
            onPointerUp={() => setShoot(false)}
            onPointerCancel={() => setShoot(false)}
            onContextMenu={(event) => event.preventDefault()}
          >
            {shootHeld ? "Tiro…" : "Tiro"}
          </button>
          <button
            type="button"
            className="cm-arcade-btn cm-arcade-btn-tackle"
            onPointerDown={(event) => {
              event.preventDefault();
              flagsRef.current.tackle = true;
            }}
            onContextMenu={(event) => event.preventDefault()}
          >
            Scivolata
          </button>
        </div>
      </div>

      <p className="cm-arcade-help">
        Tastiera: frecce o WASD per muoverti, Maiusc per lo scatto, Z per il
        passaggio, X (tocca per un tiro rapido, tieni premuto e rilascia per
        un tiro potente) per il tiro, C per la scivolata, P per la pausa. Con il pallone tra i piedi, muovi la levetta o le frecce
        mentre il pallone è in aria per curvarne la traiettoria.
      </p>
    </div>
  );
}
