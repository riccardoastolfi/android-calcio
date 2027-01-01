import { useEffect, useMemo, useRef, useState } from "react";
import type { CupPenalties } from "../../local/cups";
import {
  effectivePlayerAbility,
  getClub,
  getSquadForClub,
} from "../../local/dataset";
import type { LocalCareerSave } from "../../local/storage";
import {
  CORNER_LABELS,
  SHOOTOUT_CORNERS,
  createShootout,
  isUserShootoutTurn,
  shootoutAiKick,
  shootoutPenalties,
  shootoutUserKick,
  type ShootoutCorner,
  type ShootoutState,
  type ShootoutTeamInfo,
} from "../../local/shootout";
import ClubBadge from "./ClubBadge";

interface PenaltyShootoutProps {
  save: LocalCareerSave;
  fixture: { homeId: string; awayId: string };
  /** Short line with the cup and the round. */
  label: string;
  userClubId: string;
  seed: string;
  onComplete: (penalties: CupPenalties) => void;
}

function shootoutTeamInfo(
  save: LocalCareerSave,
  clubId: string,
): ShootoutTeamInfo {
  const squad = getSquadForClub(clubId, save.playerClubs, save.playerDevelopment);
  const sorted = [...squad].sort(
    (a, b) =>
      effectivePlayerAbility(b, save.playerDevelopment) -
      effectivePlayerAbility(a, save.playerDevelopment),
  );
  const keeper = sorted.find(
    (player) => player.documented.positionGroup === "GK",
  );
  const shooters = sorted
    .filter((player) => player.documented.positionGroup !== "GK")
    .slice(0, 5)
    .map((player) => ({
      name: player.documented.name,
      ability: effectivePlayerAbility(player, save.playerDevelopment),
    }));
  return {
    shooters,
    keeperAbility: keeper
      ? effectivePlayerAbility(keeper, save.playerDevelopment)
      : 8,
  };
}

function TeamBadge({ clubId }: { clubId: string }) {
  const club = getClub(clubId);
  if (!club) return <span>{clubId}</span>;
  return <ClubBadge club={club} size="lg" />;
}

export default function PenaltyShootout({
  save,
  fixture,
  label,
  userClubId,
  seed,
  onComplete,
}: PenaltyShootoutProps) {
  const home = getClub(fixture.homeId);
  const away = getClub(fixture.awayId);
  const homeInfo = useMemo(
    () => shootoutTeamInfo(save, fixture.homeId),
    [save, fixture.homeId],
  );
  const awayInfo = useMemo(
    () => shootoutTeamInfo(save, fixture.awayId),
    [save, fixture.awayId],
  );
  const [state, setState] = useState<ShootoutState>(() =>
    createShootout({
      seed,
      userIsHome: fixture.homeId === userClubId,
      home: homeInfo,
      away: awayInfo,
    }),
  );
  const userTurn = isUserShootoutTurn(state);
  const [step, setStep] = useState<"choose" | "power" | "result">(() =>
    isUserShootoutTurn(state) ? "choose" : "result",
  );
  const [corner, setCorner] = useState<ShootoutCorner | null>(null);
  const [power, setPower] = useState(0);
  const powerStartRef = useRef(0);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  // Power meter: the marker moves left-right until the user shoots.
  useEffect(() => {
    if (step !== "power") return;
    powerStartRef.current = Date.now();
    setPower(0);
    const timer = window.setInterval(() => {
      const t = ((Date.now() - powerStartRef.current) / 850) % 2;
      setPower(t <= 1 ? t : 2 - t);
    }, 24);
    return () => window.clearInterval(timer);
  }, [step]);

  // AI kicks and pause between kicks.
  useEffect(() => {
    if (state.finished) return;
    if (isUserShootoutTurn(state)) {
      if (step === "result") {
        const timer = window.setTimeout(() => {
          setStep("choose");
          setCorner(null);
        }, 550);
        return () => window.clearTimeout(timer);
      }
      return;
    }
    const timer = window.setTimeout(
      () => {
        setState((previous) =>
          previous.finished ? previous : shootoutAiKick(previous),
        );
        setStep("result");
      },
      step === "result" ? 800 : 650,
    );
    return () => window.clearTimeout(timer);
  }, [state, step]);

  if (!home || !away) return null;

  const userTeam = state.userIsHome ? "home" : "away";
  const homeAbbr = home.documented.abbreviation;
  const awayAbbr = away.documented.abbreviation;
  const lastKick = state.kicks[state.kicks.length - 1];
  const userShooters = (userTeam === "home" ? state.home : state.away).shooters;
  const userKickCount = state.kicks.filter((kick) => kick.team === userTeam).length;
  const currentShooter = userShooters[userKickCount % Math.max(1, userShooters.length)];
  const winnerClub =
    state.winner === "home"
      ? home
      : state.winner === "away"
        ? away
        : null;
  const userWon = state.winner !== null && state.winner === userTeam;
  const suddenDeathLabel = state.suddenDeath ? "Ad oltranza" : "5 rigori";

  const chooseCorner = (choice: ShootoutCorner) => {
    if (!userTurn || step !== "choose" || state.finished) return;
    setCorner(choice);
    setStep("power");
  };

  const shoot = () => {
    const choice = corner;
    if (!choice || step !== "power" || state.finished) return;
    const t = ((Date.now() - powerStartRef.current) / 850) % 2;
    const value = t <= 1 ? t : 2 - t;
    setState((previous) =>
      previous.finished ? previous : shootoutUserKick(previous, choice, value),
    );
    setStep("result");
  };

  return (
    <div
      className="cm-modal-backdrop cm-recap-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Calci di rigore"
    >
      <div className="cm-recap cm-shootout">
        <div className="cm-recap-head">
          <h2>Calci di rigore</h2>
          <small>{label}</small>
        </div>
        <div className="cm-recap-body">
          <div className="cm-recap-score">
            <div className="cm-recap-team">
              <TeamBadge clubId={fixture.homeId} />
              <span>{home.documented.name}</span>
            </div>
            <div className="cm-recap-result">
              <strong className="cm-shootout-score">
                {state.homeScore} - {state.awayScore}
              </strong>
              <span>{suddenDeathLabel}</span>
            </div>
            <div className="cm-recap-team">
              <TeamBadge clubId={fixture.awayId} />
              <span>{away.documented.name}</span>
            </div>
          </div>

          {state.finished ? (
            <>
              <div
                className={`cm-banner ${userWon ? "cm-banner-success" : "cm-banner-danger"}`}
                role="status"
              >
                <strong>{userWon ? "Passi il turno!" : "Sei eliminato."}</strong>{" "}
                {winnerClub?.documented.name ?? ""} vince ai rigori{" "}
                {state.homeScore} - {state.awayScore}.
              </div>
              {lastKick && (
                <p className="cm-recap-line">{lastKick.text}</p>
              )}
            </>
          ) : step === "result" ? (
            lastKick ? (
              <div
                className={`cm-banner ${lastKick.scored ? "cm-banner-success" : "cm-banner-danger"}`}
                role="status"
              >
                <strong>
                  {lastKick.team === "home" ? homeAbbr : awayAbbr}
                </strong>{" "}
                {lastKick.text}
              </div>
            ) : (
              <p className="cm-recap-line">
                Tocca all'avversario: il portiere si prepara.
              </p>
            )
          ) : step === "choose" ? (
            <>
              <p className="cm-recap-line">
                Tocca un angolo per tirare con{" "}
                <strong>{currentShooter?.name ?? "il tuo giocatore"}</strong>.
              </p>
              <div className="cm-shootout-goal" role="group" aria-label="Dove tirare">
                {SHOOTOUT_CORNERS.map((choice) => (
                  <button
                    key={choice}
                    type="button"
                    className="cm-shootout-zone"
                    onClick={() => chooseCorner(choice)}
                  >
                    {CORNER_LABELS[choice]}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <p className="cm-recap-line">
                Tiro verso <strong>{corner ? CORNER_LABELS[corner] : "—"}</strong>:
                ferma la barra nella zona verde e tira.
              </p>
              <div className="cm-shootout-meter" aria-hidden="true">
                <span className="cm-shootout-meter-green" />
                <span
                  className="cm-shootout-meter-marker"
                  style={{ left: `${Math.round(power * 100)}%` }}
                />
              </div>
              <div className="cm-shootout-actions">
                <button
                  type="button"
                  className="cm-btn cm-btn-gold cm-shootout-shoot"
                  onClick={shoot}
                >
                  Tira!
                </button>
              </div>
            </>
          )}

          {state.kicks.length > 0 && (
            <ul className="cm-recap-events cm-shootout-kicks">
              {state.kicks.map((kick, index) => (
                <li key={index}>
                  <span className={`shrink-0 cm-chip${kick.team === userTeam ? " cm-chip-gold" : ""}`}>
                    {kick.team === "home" ? homeAbbr : awayAbbr}
                  </span>
                  <span aria-hidden="true">{kick.scored ? "✅" : "❌"}</span>
                  <span>{kick.text}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="cm-recap-actions">
          {state.finished ? (
            <button
              type="button"
              className="cm-btn cm-btn-gold"
              onClick={() => onComplete(shootoutPenalties(stateRef.current))}
            >
              Avanti
            </button>
          ) : (
            <span className="cm-note" style={{ margin: 0 }}>
              {state.nextTeam === userTeam
                ? `Tocca a te · ${homeAbbr} ${state.homeScore} - ${state.awayScore} ${awayAbbr}`
                : `Tocca all'avversario · ${homeAbbr} ${state.homeScore} - ${state.awayScore} ${awayAbbr}`}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
