import type { ReactNode } from "react";
import type {
  MatchEvent,
  MatchResult,
  PlayerMatchStats,
  ShotSituation,
  TeamMatchStats,
} from "../../engine";
import { TRAINING_FOCUS_LABELS, type SeasonReport } from "../../local/development";
import {
  CUP_LABELS,
  CUP_ORDER,
  getNextUserCupMatch,
  type CupCompetition,
  type PendingCupMatch,
} from "../../local/cups";
import {
  getAiFormation,
  getClub,
  getPlayer,
  getPlayerClubId,
  getPlayerName,
  getSquadForClub,
} from "../../local/dataset";
import { firedRecordOf, isSaveFired } from "../../local/clubLife";
import { customizedClub } from "../../local/customization";
import {
  getPlayerDiscipline,
  YELLOW_SUSPENSION_THRESHOLD,
} from "../../local/discipline";
import { getPlayerInjury } from "../../local/injuries";
import {
  createSeasonObjective,
  evaluateSeasonObjective,
  objectiveStatus,
} from "../../local/objectives";
import {
  computeStandings,
  fixturesForMatchday,
  formatSeasonLabel,
  type LocalFixture,
  type StoredMatchResult,
  type StoredPlayerRating,
} from "../../local/fixtures";
import type { LocalCareerSave, PressAnswer } from "../../local/storage";
import {
  hasPressThisMatchday,
  moraleLabel,
  moraleOf,
  PRESS_OPTIONS,
} from "../../local/careerExtras";
import {
  fanFace,
  hasMeetingThisMatchday,
  lifeOf,
  MEETING_TONES,
  stadiumAttendance,
  type MeetingTone,
} from "../../local/managerLife";
import { weatherForMatchday } from "../../local/weather";
import { isUserDerby } from "../../local/rivalries";
import { eventsOfSeason } from "../../local/clubEvents";
import { formatEuro } from "../../local/transfers";
import ClubBadge from "./ClubBadge";
import PlayerRatings from "./PlayerRatings";
import { PlayerLink } from "./PlayerLink";
import ShareMatchButton from "./ShareMatchButton";
import { formatMinute } from "./helpers";

interface MatchdayTabProps {
  save: LocalCareerSave;
  fixtures: readonly LocalFixture[];
  clubIds: readonly string[];
  leagueName: string;
  totalMatchdays: number;
  isSimulating: boolean;
  lastSimulation: { matchday: number; detail: MatchResult | null } | null;
  seasonReport?: SeasonReport | null;
  onDismissSeasonReport?: () => void;
  onSimulate: () => void;
  onQuickSimulate: () => void;
  onStartNextSeason?: () => void;
  onExitToLanding: () => void;
  /** Cup match of the user waiting to be played (arcade, live or quick). */
  pendingCup?: PendingCupMatch | null;
  /** Play the league match in the top-down arcade view. */
  onPlayArcadeMatch?: () => void;
  /** Play a cup tie in the top-down arcade view. */
  onPlayArcadeCup?: (competition: CupCompetition) => void;
  onStartCupMatch?: (competition: CupCompetition) => void;
  onQuickSimulateCup?: (competition: CupCompetition) => void;
  /** Answer of the pre-match press conference. */
  onPressAnswer?: (answer: PressAnswer) => void;
  /** Tone of the pre-match team meeting. */
  onMeetingTone?: (tone: MeetingTone) => void;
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

function ratingsFromPlayers(
  players: Record<string, PlayerMatchStats>,
): StoredPlayerRating[] {
  return Object.values(players)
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

export default function MatchdayTab({
  save,
  fixtures,
  clubIds,
  leagueName,
  totalMatchdays,
  isSimulating,
  lastSimulation,
  seasonReport,
  onDismissSeasonReport,
  onSimulate,
  onQuickSimulate,
  onStartNextSeason,
  onExitToLanding,
  pendingCup = null,
  onPlayArcadeMatch,
  onPlayArcadeCup,
  onStartCupMatch,
  onQuickSimulateCup,
  onPressAnswer,
  onMeetingTone,
}: MatchdayTabProps) {
  if (save.matchday > totalMatchdays) {
    const standings = computeStandings(clubIds, fixtures, save.results);
    const position = standings.findIndex((row) => row.clubId === save.clubId) + 1;
    const row = standings[position - 1];
    const club = getClub(save.clubId);
    const seasonLabel = formatSeasonLabel(save.season ?? 1);
    const nextLabel = formatSeasonLabel((save.season ?? 1) + 1);
    const expiredCount = save.transferLog.filter(
      (entry) => entry.type === "expire" && entry.matchday === save.matchday,
    ).length;
    const objective =
      save.objective ??
      createSeasonObjective({ clubId: save.clubId, season: save.season ?? 1 });
    const verdict = evaluateSeasonObjective(objective, position);
    const fired = isSaveFired(save);
    const firedRecord = firedRecordOf(save);
    const cupWinners = (save.cups ?? [])
      .filter((cup) => cup.winnerId !== null)
      .sort(
        (a, b) =>
          CUP_ORDER.indexOf(a.competition) - CUP_ORDER.indexOf(b.competition),
      );
    return (
      <div className="space-y-2.5">
        {seasonReport && (
          <SeasonReportPanel
            report={seasonReport}
            onDismiss={onDismissSeasonReport}
          />
        )}
        {pendingCup && (
          <PendingCupPanel
            pendingCup={pendingCup}
            userClubId={save.clubId}
            isSimulating={isSimulating}
            onStartCupMatch={onStartCupMatch}
            onQuickSimulateCup={onQuickSimulateCup}
            onPlayArcadeCup={onPlayArcadeCup}
          />
        )}
        <section className="cm-panel">
          <div className="cm-panel-head">
            Stagione {seasonLabel} conclusa <small>Fine stagione</small>
          </div>
          <div className="cm-panel-body" style={{ textAlign: "center", padding: 20 }}>
            <p
              style={{
                fontSize: 20,
                fontWeight: 800,
                color: "var(--cm-yellow)",
                textShadow: "0 1px 2px #000",
                margin: 0,
              }}
            >
              {fired ? "Sei stato esonerato" : "Stagione conclusa"}
            </p>
            <p style={{ margin: "8px 0 0", fontSize: 13 }}>
              {club?.documented.name ?? save.clubId}: <strong>{position}° posto</strong>{" "}
              con <strong>{row?.points ?? 0} punti</strong>.
            </p>
            <div
              className={`cm-banner cm-banner-${verdict.severity}`}
              role="status"
              style={{ marginTop: 10, textAlign: "left" }}
            >
              <strong>{verdict.title}:</strong> {verdict.message}
            </div>
            {fired && firedRecord && (
              <div
                className="cm-banner cm-banner-danger"
                role="status"
                style={{ marginTop: 8, textAlign: "left" }}
              >
                <strong>Esonerato:</strong> {firedRecord.message}
              </div>
            )}
            <p className="cm-note" style={{ margin: "6px auto 0", maxWidth: 520 }}>
              Obiettivo della stagione: {objective.label} ({objective.description})
            </p>
            {expiredCount > 0 && (
              <p style={{ margin: "8px 0 0", fontSize: 12, color: "#ffe36a" }}>
                {expiredCount}{" "}
                {expiredCount === 1
                  ? "contratto è scaduto"
                  : "contratti sono scaduti"}
                : ora i giocatori sono svincolati. Puoi tesserarli dalla sezione
                Mercato della nuova stagione.
              </p>
            )}
            {cupWinners.length > 0 && (
              <p className="cm-note" style={{ margin: "8px auto 0", maxWidth: 520 }}>
                Coppe:{" "}
                {cupWinners
                  .map(
                    (cup) =>
                      `${CUP_LABELS[cup.competition]} ${getClub(cup.winnerId ?? "")?.documented.name ?? cup.winnerId}`,
                  )
                  .join(" · ")}
              </p>
            )}
            <p className="cm-note" style={{ margin: "8px auto 0", maxWidth: 520 }}>
              I giocatori crescono o calano in base a età, minuti giocati e
              rendimento: il valore di mercato cambia di conseguenza.
            </p>
            <div
              className="flex flex-wrap justify-center gap-2"
              style={{ marginTop: 14 }}
            >
              {onStartNextSeason && !fired && (
                <button
                  type="button"
                  onClick={onStartNextSeason}
                  className="cm-btn cm-btn-gold"
                >
                  Inizia stagione {nextLabel}
                </button>
              )}
              <button
                type="button"
                onClick={onExitToLanding}
                className="cm-btn"
              >
                Torna alle carriere
              </button>
            </div>
          </div>
        </section>
      </div>
    );
  }

  const currentFixtures = fixturesForMatchday(fixtures, save.matchday);
  const userFixture = currentFixtures.find(
    (fixture) => fixture.homeId === save.clubId || fixture.awayId === save.clubId,
  );
  const userHomeClub = userFixture
    ? customizedClub(save, userFixture.homeId)
    : undefined;
  const userAwayClub = userFixture
    ? customizedClub(save, userFixture.awayId)
    : undefined;

  const userSquad = getSquadForClub(
    save.clubId,
    save.playerClubs,
    save.playerDevelopment,
  );
  const suspendedPlayers = userSquad.flatMap((player) => {
    const entry = getPlayerDiscipline(save.discipline, player.id);
    return entry.suspendedMatches > 0
      ? [{ player, suspendedMatches: entry.suspendedMatches }]
      : [];
  });
  const injuredPlayers = userSquad.flatMap((player) => {
    const injury = getPlayerInjury(save.injuries, player.id);
    return injury ? [{ player, injury }] : [];
  });
  const warningPlayers = userSquad.filter(
    (player) =>
      getPlayerDiscipline(save.discipline, player.id).yellowCards ===
      YELLOW_SUSPENSION_THRESHOLD - 1,
  );

  const lastMatchday = save.matchday - 1;
  const hasLastMatchday = lastMatchday >= 1;
  const lastFixtures = hasLastMatchday
    ? fixturesForMatchday(fixtures, lastMatchday)
    : [];
  const lastUserFixture = lastFixtures.find(
    (fixture) => fixture.homeId === save.clubId || fixture.awayId === save.clubId,
  );
  const lastUserResult = lastUserFixture ? save.results[lastUserFixture.id] : undefined;
  const lastDetail =
    lastSimulation && lastSimulation.matchday === lastMatchday
      ? lastSimulation.detail
      : null;
  const standings = computeStandings(clubIds, fixtures, save.results);
  const userPosition =
    standings.findIndex((row) => row.clubId === save.clubId) + 1;
  const objective =
    save.objective ??
    createSeasonObjective({ clubId: save.clubId, season: save.season ?? 1 });
  const objectiveState = objectiveStatus(objective, userPosition);
  const seasonStarted = standings.some((row) => row.played > 0);
  const opponentId = userFixture
    ? userFixture.homeId === save.clubId
      ? userFixture.awayId
      : userFixture.homeId
    : null;

  const seasonLabel = formatSeasonLabel(save.season ?? 1);
  const userRow = userPosition > 0 ? standings[userPosition - 1] : undefined;
  const userForm: ("V" | "N" | "P")[] = [];
  for (const fixture of [...fixtures]
    .filter(
      (item) =>
        item.matchday < save.matchday &&
        (item.homeId === save.clubId || item.awayId === save.clubId) &&
        save.results[item.id],
    )
    .sort((a, b) => a.matchday - b.matchday)
    .slice(-5)) {
    const result = save.results[fixture.id];
    if (!result) continue;
    const isHome = fixture.homeId === save.clubId;
    const goalsFor = isHome ? result.homeGoals : result.awayGoals;
    const goalsAgainst = isHome ? result.awayGoals : result.homeGoals;
    userForm.push(
      goalsFor > goalsAgainst ? "V" : goalsFor < goalsAgainst ? "P" : "N",
    );
  }
  const topScorer = Object.entries(save.seasonStats ?? {})
    .flatMap(([playerId, stats]) => {
      if (stats.goals <= 0) return [];
      const player = getPlayer(playerId);
      if (!player || getPlayerClubId(player, save.playerClubs) !== save.clubId) {
        return [];
      }
      return [{ playerId, name: getPlayerName(playerId) ?? playerId, goals: stats.goals }];
    })
    .sort((a, b) => b.goals - a.goals)[0];
  const derbyNext = opponentId ? isUserDerby(save.clubId, opponentId) : false;
  const clubEvents = eventsOfSeason(save).slice(0, 3);
  const nextCup = getNextUserCupMatch(save);
  const nextCupHome = nextCup ? getClub(nextCup.fixture.homeId) : undefined;
  const nextCupAway = nextCup ? getClub(nextCup.fixture.awayId) : undefined;
  const nextCupOpponent = nextCup
    ? nextCup.fixture.homeId === save.clubId
      ? nextCupAway
      : nextCupHome
    : undefined;
  const trainingFocus = save.trainingFocus ?? "balanced";
  const morale = moraleOf(save);
  const pressNeeded = !hasPressThisMatchday(save) && save.matchday <= totalMatchdays;
  const weather = weatherForMatchday(save.careerSeed, save.season ?? 1, save.matchday);
  const life = lifeOf(save);
  const fans = fanFace(life.fanMood);
  const meetingDone = hasMeetingThisMatchday(save);
  const meetingTone = meetingDone
    ? MEETING_TONES.find((tone) => tone.id === life.meeting?.tone)
    : undefined;
  const userIsHome = userFixture?.homeId === save.clubId;
  const stadiumCapacity = customizedClub(save, save.clubId)?.documented.stadiumCapacity ?? 0;
  const attendance = stadiumAttendance(stadiumCapacity, life.stadiumLevel, life.fanMood);
  const youthCount = save.youth?.length ?? 0;
  const unavailableCount = suspendedPlayers.length + injuredPlayers.length;
  const lastHomeClub = lastUserFixture
    ? customizedClub(save, lastUserFixture.homeId)
    : undefined;
  const lastAwayClub = lastUserFixture
    ? customizedClub(save, lastUserFixture.awayId)
    : undefined;

  return (
    <div className="space-y-2.5">
      {seasonReport && (
        <SeasonReportPanel
          report={seasonReport}
          onDismiss={onDismissSeasonReport}
        />
      )}

      {derbyNext && opponentId && (
        <section className="cm-panel">
          <div className="cm-panel-body">
            <div className="cm-banner cm-banner-warning" role="status">
              <strong>🔥 Derby!</strong>{" "}
              {getClub(opponentId)?.documented.name ?? opponentId} è la tua
              rivale. Stadio pieno e tifo speciale: il risultato pesa molto
              sull'umore dei tifosi.
            </div>
          </div>
        </section>
      )}

      {clubEvents.length > 0 && (
        <section className="cm-panel">
          <div className="cm-panel-head">
            Vita del club <small>Ultime novità</small>
          </div>
          <div className="cm-panel-body space-y-2">
            {clubEvents.map((event) => (
              <div
                key={event.id}
                className="cm-banner cm-banner-info"
                role="status"
              >
                <span aria-hidden="true">{event.icon}</span>{" "}
                <strong>{event.title}:</strong> {event.text}
                {event.effectText ? (
                  <span className="cm-note"> · {event.effectText}</span>
                ) : null}
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="cm-panel">
        <div className="cm-panel-head">
          Quadro stagione{" "}
          <small>
            {getClub(save.clubId)?.documented.name ?? save.clubId} · {leagueName}{" "}
            {seasonLabel}
          </small>
        </div>
        <div className="cm-panel-body">
          <div className="cm-scout-grid">
            <HomeStat
              label="Classifica"
              value={seasonStarted && userRow ? `${userPosition}° posto` : "—"}
              detail={
                seasonStarted && userRow
                  ? `${userRow.points} punti in ${userRow.played} ${
                      userRow.played === 1 ? "partita" : "partite"
                    }`
                  : "Campionato da iniziare"
              }
            />
            <HomeStat
              label="Obiettivo"
              value={`${objective.targetPosition}° posto`}
              detail={objective.label}
            />
            <HomeStat
              label="Morale"
              value={`${morale}/100`}
              detail={moraleLabel(morale)}
              compact
            />
            <div className="cm-statcard">
              <p className="cm-stat-label">Forma recente</p>
              {userForm.length === 0 ? (
                <p className="cm-stat-detail" style={{ marginTop: 3 }}>
                  Nessuna partita giocata
                </p>
              ) : (
                <span
                  className="cm-form-chips"
                  style={{ marginTop: 4 }}
                  aria-label="Forma recente"
                >
                  {userForm.map((result, index) => (
                    <span
                      key={index}
                      className={`cm-chip${
                        result === "V"
                          ? " cm-chip-gold"
                          : result === "P"
                            ? " cm-chip-red"
                            : ""
                      }`}
                    >
                      {result}
                    </span>
                  ))}
                </span>
              )}
              <p className="cm-stat-detail">Ultime 5 di campionato</p>
            </div>
            <HomeStat
              label="Ultima partita"
              value={
                lastUserFixture &&
                lastUserResult &&
                lastHomeClub &&
                lastAwayClub
                  ? `${lastHomeClub.documented.abbreviation} ${lastUserResult.homeGoals} - ${lastUserResult.awayGoals} ${lastAwayClub.documented.abbreviation}`
                  : "—"
              }
              detail={
                lastUserFixture && lastUserResult
                  ? `Giornata ${lastMatchday} · ${
                      lastUserFixture.homeId === save.clubId
                        ? "in casa"
                        : "in trasferta"
                    }`
                  : "Nessun risultato"
              }
              compact
            />
            <HomeStat
              label="Prossimo turno di coppa"
              value={nextCup ? nextCup.roundLabel : "—"}
              detail={
                nextCup && nextCupOpponent
                  ? `${CUP_LABELS[nextCup.competition]} · ${
                      nextCupOpponent.documented.name
                    } (${
                      nextCup.fixture.homeId === save.clubId
                        ? "in casa"
                        : "in trasferta"
                    })${
                      nextCup.pending
                        ? " · da giocare"
                        : ` · dopo la giornata ${nextCup.scheduledAfter}`
                    }`
                  : "Nessun turno in programma"
              }
              compact
            />
            <HomeStat
              label="Capocannoniere"
              value={
                topScorer ? (
                  <PlayerLink playerId={topScorer.playerId}>
                    {topScorer.name}
                  </PlayerLink>
                ) : (
                  "—"
                )
              }
              detail={
                topScorer
                  ? `${topScorer.goals} gol in stagione`
                  : "Nessun gol finora"
              }
              compact
            />
            <HomeStat
              label="Allenamento"
              value={TRAINING_FOCUS_LABELS[trainingFocus]}
              detail={`Primavera: ${youthCount} ragazzi`}
              compact
            />
            <HomeStat
              label="Indisponibili"
              value={String(unavailableCount)}
              detail={`${suspendedPlayers.length} squalificati · ${injuredPlayers.length} infortunati · ${warningPlayers.length} in diffida`}
            />
            <HomeStat
              label="Budget trasferimenti"
              value={formatEuro(save.transferBudget)}
              detail="Disponibile sul mercato"
              compact
            />
          </div>
        </div>
      </section>

      {userFixture && userHomeClub && userAwayClub && (
        <section className="cm-panel">
          <div className="cm-panel-head">
            Prossima partita{" "}
            <small>
              Giornata {save.matchday} di {totalMatchdays}
            </small>
          </div>
          <div className="cm-panel-body">
            <div className="flex items-center justify-center gap-3 sm:gap-6">
              <div className="flex min-w-0 flex-1 flex-col items-center gap-2 text-center">
                <ClubBadge club={userHomeClub} size="lg" />
                <span
                  className="w-full truncate"
                  style={{ fontWeight: 700, fontSize: 14 }}
                >
                  {userHomeClub.documented.name}
                </span>
              </div>
              <span
                style={{
                  fontSize: 20,
                  fontWeight: 800,
                  color: "var(--cm-yellow)",
                  textShadow: "0 1px 2px #000",
                }}
              >
                VS
              </span>
              <div className="flex min-w-0 flex-1 flex-col items-center gap-2 text-center">
                <ClubBadge club={userAwayClub} size="lg" />
                <span
                  className="w-full truncate"
                  style={{ fontWeight: 700, fontSize: 14 }}
                >
                  {userAwayClub.documented.name}
                </span>
              </div>
            </div>
            <p
              className="cm-note"
              style={{ textAlign: "center", margin: "8px 0 0" }}
            >
              {userFixture.homeId === save.clubId ? "In casa" : "In trasferta"} ·{" "}
              {userHomeClub.documented.stadium}
            </p>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => onPlayArcadeMatch?.()}
                disabled={isSimulating}
                className="cm-btn cm-btn-gold cm-kickoff-btn"
                style={{ fontSize: 13, padding: "6px 16px" }}
              >
                {isSimulating ? "Preparazione in corso…" : "Gioca la partita"}
              </button>
              <button
                type="button"
                onClick={onSimulate}
                disabled={isSimulating}
                className="cm-btn cm-kickoff-btn"
                style={{ fontSize: 13, padding: "6px 16px" }}
              >
                Telecronaca
              </button>
              <button
                type="button"
                onClick={onQuickSimulate}
                disabled={isSimulating}
                className="cm-btn cm-kickoff-btn"
                style={{ fontSize: 13, padding: "6px 16px" }}
              >
                Simula senza guardare
              </button>
            </div>
            <p
              className="cm-note"
              style={{ textAlign: "center", margin: "6px 0 0", fontSize: 11 }}
            >
              Con «Gioca la partita» controlli tu i giocatori in campo, vista
              dall'alto: frecce o levetta per muoverti, Z per il passaggio, X
              per il tiro, C per la scivolata. Con «Telecronaca» giochi la
              partita con la telecronaca scritta: all'intervallo e al 60' puoi
              cambiare tattica e giocatori. Con «Simula senza guardare» il
              risultato arriva subito. Le altre 9 partite vengono simulate
              insieme alla tua.
            </p>
            {(suspendedPlayers.length > 0 || injuredPlayers.length > 0) && (
              <div
                className="cm-banner cm-banner-danger"
                role="status"
                style={{ marginTop: 8 }}
              >
                <strong>Indisponibili:</strong>{" "}
                {suspendedPlayers.map(({ player, suspendedMatches }, index) => (
                  <span key={player.id}>
                    {index > 0 ? " · " : ""}
                    <PlayerLink playerId={player.id}>
                      {player.documented.name}
                    </PlayerLink>{" "}
                    (squalificato, {suspendedMatches}{" "}
                    {suspendedMatches === 1 ? "giornata" : "giornate"})
                  </span>
                ))}
                {suspendedPlayers.length > 0 && injuredPlayers.length > 0
                  ? " · "
                  : ""}
                {injuredPlayers.map(({ player, injury }, index) => (
                  <span key={player.id}>
                    {index > 0 ? " · " : ""}
                    <PlayerLink playerId={player.id}>
                      {player.documented.name}
                    </PlayerLink>{" "}
                    ({injury.label}, {injury.matchesOut}{" "}
                    {injury.matchesOut === 1 ? "giornata" : "giornate"})
                  </span>
                ))}
              </div>
            )}
            {warningPlayers.length > 0 && (
              <p
                className="cm-note"
                style={{ textAlign: "center", margin: "6px 0 0", fontSize: 11 }}
              >
                In diffida (un giallo = squalifica):{" "}
                {warningPlayers.map((player, index) => (
                  <span key={player.id}>
                    {index > 0 ? ", " : ""}
                    <PlayerLink playerId={player.id}>
                      {player.documented.name}
                    </PlayerLink>
                  </span>
                ))}
                .
              </p>
            )}
          </div>
        </section>
      )}

      {pendingCup && (
        <PendingCupPanel
          pendingCup={pendingCup}
          userClubId={save.clubId}
          isSimulating={isSimulating}
          onStartCupMatch={onStartCupMatch}
          onQuickSimulateCup={onQuickSimulateCup}
          onPlayArcadeCup={onPlayArcadeCup}
        />
      )}

      <section className="cm-panel">
        <div className="cm-panel-head">
          Meteo e tifosi <small>Giornata {save.matchday}</small>
        </div>
        <div className="cm-panel-body">
          <div className="cm-scout-grid">
            <div className="cm-statcard">
              <p className="cm-stat-label">Meteo</p>
              <p className="cm-stat-value" style={{ fontSize: 15 }}>
                <span aria-hidden="true">{weather.icon}</span> {weather.label}
              </p>
              <p className="cm-stat-detail">{weather.effect}</p>
            </div>
            <div className="cm-statcard">
              <p className="cm-stat-label">Tifosi</p>
              <p className="cm-stat-value" style={{ fontSize: 15 }}>
                <span aria-hidden="true">{fans.icon}</span> {life.fanMood}/100
              </p>
              <p className="cm-stat-detail">
                {fans.label}
                {userIsHome
                  ? ` · ${attendance.toLocaleString("it-IT")} spettatori allo stadio`
                  : " · oggi si gioca in trasferta"}
              </p>
            </div>
          </div>
        </div>
      </section>

      {onMeetingTone && (
        <section className="cm-panel">
          <div className="cm-panel-head">
            Riunione con i giocatori{" "}
            <small>
              Morale squadra: {moraleLabel(morale)} ({morale}/100)
            </small>
          </div>
          <div className="cm-panel-body">
            {meetingDone && meetingTone ? (
              <div className="cm-banner cm-banner-success" role="status">
                <strong>
                  {meetingTone.icon} {meetingTone.label}:
                </strong>{" "}
                {meetingTone.text} Un giocatore risponde: {meetingTone.reply}
              </div>
            ) : (
              <>
                <p style={{ margin: "0 0 8px", fontSize: 13 }}>
                  Parla con la squadra prima della partita. Il tono che scegli
                  cambia il morale.
                </p>
                <div className="flex flex-col gap-2">
                  {MEETING_TONES.map((tone) => (
                    <button
                      key={tone.id}
                      type="button"
                      className="cm-btn cm-btn-sm"
                      style={{ textAlign: "left", whiteSpace: "normal" }}
                      onClick={() => onMeetingTone(tone.id)}
                    >
                      <span aria-hidden="true">{tone.icon}</span>{" "}
                      <strong>{tone.label}</strong> · {tone.text} (+{tone.moraleDelta}{" "}
                      morale)
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </section>
      )}

      {pressNeeded && onPressAnswer && (
        <section className="cm-panel" id="press-conference">
          <div className="cm-panel-head">
            Conferenza stampa <small>Morale squadra: {moraleLabel(morale)} ({morale}/100)</small>
          </div>
          <div className="cm-panel-body">
            <p style={{ margin: "0 0 8px", fontSize: 13 }}>
              I giornalisti ti chiedono come affronti la partita. La risposta
              cambia il morale della squadra, che pesa sul rendimento in campo.
            </p>
            <div className="flex flex-col gap-2">
              {PRESS_OPTIONS.map((option) => (
                <button
                  key={option.answer}
                  type="button"
                  className="cm-btn cm-btn-sm"
                  style={{ textAlign: "left", whiteSpace: "normal" }}
                  onClick={() => onPressAnswer(option.answer)}
                >
                  <strong>{option.label}</strong> · {option.text}
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {opponentId && (
        <ScoutReport
          save={save}
          opponentId={opponentId}
          fixtures={fixtures}
          standings={standings}
        />
      )}

      <section className="cm-panel">
        <div className="cm-panel-head">
          Obiettivo stagionale <small>Commissione tecnica</small>
        </div>
        <div className="cm-panel-body">
          <p style={{ margin: 0, fontSize: 13 }}>
            <strong>{objective.label}</strong> — {objective.description}
          </p>
          <div
            className={`cm-banner cm-banner-${seasonStarted ? objectiveState.tone : "info"}`}
            role="status"
            style={{ marginTop: 8 }}
          >
            {seasonStarted
              ? objectiveState.text
              : `Campionato da iniziare: l'obiettivo è chiudere entro il ${objective.targetPosition}° posto.`}
          </div>
          <p className="cm-note" style={{ margin: "6px 0 0" }}>
            Se chiudi entro il {objective.targetPosition}° posto l'obiettivo è
            raggiunto. Fino a 3 posizioni oltre è mancato di poco, altrimenti
            mancato.
          </p>
        </div>
      </section>

      {hasLastMatchday && (
        <>
          <section className="cm-panel">
            <div className="cm-panel-head">
              Risultati giornata {lastMatchday}
            </div>
            <div className="cm-table-wrap">
              <table className="cm-table cm-fixtures-table">
                <thead>
                  <tr>
                    <th>Squadra di casa</th>
                    <th className="cm-center">Risultato</th>
                    <th>Squadra in trasferta</th>
                  </tr>
                </thead>
                <tbody>
                  {lastFixtures.map((fixture) => {
                    const home = getClub(fixture.homeId);
                    const away = getClub(fixture.awayId);
                    if (!home || !away) return null;
                    const result = save.results[fixture.id];
                    const isUser =
                      fixture.homeId === save.clubId || fixture.awayId === save.clubId;
                    return (
                      <tr
                        key={fixture.id}
                        className={isUser ? "cm-row-user" : undefined}
                      >
                        <td>
                          <span className="flex min-w-0 items-center gap-1.5">
                            <ClubBadge club={home} size="sm" />
                            <span className="truncate">{home.documented.name}</span>
                          </span>
                        </td>
                        <td
                          className="cm-center"
                          style={{ fontWeight: 700, whiteSpace: "nowrap" }}
                        >
                          {result ? `${result.homeGoals} - ${result.awayGoals}` : "—"}
                        </td>
                        <td>
                          <span className="flex min-w-0 items-center gap-1.5">
                            <ClubBadge club={away} size="sm" />
                            <span className="truncate">{away.documented.name}</span>
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <MiniStandings
            standings={computeStandings(clubIds, fixtures, save.results)}
            userClubId={save.clubId}
            matchday={lastMatchday}
          />

          {lastUserFixture && lastUserResult && lastDetail && (
            <>
              <UserMatchDetail
                save={save}
                fixture={lastUserFixture}
                result={lastUserResult}
                detail={lastDetail}
                matchday={lastMatchday}
                totalMatchdays={totalMatchdays}
              />
              <UserMatchRatings
                fixture={lastUserFixture}
                detail={lastDetail}
                result={lastUserResult}
              />
            </>
          )}

          {lastUserFixture &&
            lastUserResult &&
            !lastDetail &&
            lastUserResult.scorers.length > 0 && (
              <section className="cm-panel">
                <div className="cm-panel-head">Marcatori della tua partita</div>
                <div className="cm-panel-body">
                  <ul className="space-y-1" style={{ margin: 0, padding: 0, listStyle: "none" }}>
                    {lastUserResult.scorers.map((scorer, index) => (
                      <li
                        key={`${scorer.minute}-${index}`}
                        className="flex gap-2"
                        style={{ fontSize: 12 }}
                      >
                        <span
                          className="w-9 text-right"
                          style={{ color: "var(--cm-muted)", fontVariantNumeric: "tabular-nums" }}
                        >
                          {formatMinute(scorer.minute, scorer.extraMinute)}
                        </span>
                        <span>
                          <PlayerLink playerId={scorer.playerId}>
                            {scorer.playerName}
                          </PlayerLink>{" "}
                          <span style={{ color: "var(--cm-muted)" }}>
                            ({getClub(scorer.teamId)?.documented.abbreviation ?? ""})
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            )}

          {lastUserFixture &&
            lastUserResult &&
            !lastDetail &&
            lastUserResult.players &&
            lastUserResult.players.length > 0 && (
              <section className="cm-panel">
                <div className="cm-panel-head">
                  Voti giocatori <small>stime del motore</small>
                </div>
                <div className="cm-panel-body">
                  <PlayerRatings
                    ratings={lastUserResult.players}
                    homeId={lastUserFixture.homeId}
                    awayId={lastUserFixture.awayId}
                    userClubId={save.clubId}
                  />
                </div>
              </section>
            )}
        </>
      )}
    </div>
  );
}

function ScoutReport({
  save,
  opponentId,
  fixtures,
  standings,
}: {
  save: LocalCareerSave;
  opponentId: string;
  fixtures: readonly LocalFixture[];
  standings: ReturnType<typeof computeStandings>;
}) {
  const opponent = getClub(opponentId);
  if (!opponent) return null;
  const squad = getSquadForClub(
    opponentId,
    save.playerClubs,
    save.playerDevelopment,
  );
  const formation = getAiFormation(opponentId);
  const rankIndex = standings.findIndex((row) => row.clubId === opponentId);
  const rankRow = rankIndex >= 0 ? standings[rankIndex] : undefined;
  const form: ("V" | "N" | "P")[] = [];
  const playedFixtures = [...fixtures]
    .filter(
      (fixture) =>
        fixture.matchday < save.matchday &&
        (fixture.homeId === opponentId || fixture.awayId === opponentId) &&
        save.results[fixture.id],
    )
    .sort((a, b) => b.matchday - a.matchday);
  for (const fixture of playedFixtures) {
    if (form.length >= 5) break;
    const result = save.results[fixture.id];
    if (!result) continue;
    const isHome = fixture.homeId === opponentId;
    const goalsFor = isHome ? result.homeGoals : result.awayGoals;
    const goalsAgainst = isHome ? result.awayGoals : result.homeGoals;
    form.push(goalsFor > goalsAgainst ? "V" : goalsFor < goalsAgainst ? "P" : "N");
  }
  form.reverse();
  const topScorer = Object.entries(save.seasonStats ?? {})
    .flatMap(([playerId, stats]) => {
      if (stats.goals <= 0) return [];
      const player = getPlayer(playerId);
      if (!player || getPlayerClubId(player, save.playerClubs) !== opponentId) return [];
      return [{ playerId, name: getPlayerName(playerId) ?? playerId, goals: stats.goals }];
    })
    .sort((a, b) => b.goals - a.goals)[0];
  const keyPlayer = squad.reduce<ReturnType<typeof getSquadForClub>[number] | null>(
    (best, player) =>
      !best || player.estimated.currentAbility > best.estimated.currentAbility
        ? player
        : best,
    null,
  );
  const absent = squad.flatMap((player) => {
    const reasons: string[] = [];
    const entry = getPlayerDiscipline(save.discipline, player.id);
    if (entry.suspendedMatches > 0) reasons.push("squalificato");
    const injury = getPlayerInjury(save.injuries, player.id);
    if (injury) reasons.push(injury.label.toLowerCase());
    return reasons.length > 0
      ? [{ playerId: player.id, name: player.documented.name, reason: reasons.join(", ") }]
      : [];
  });

  return (
    <section className="cm-panel">
      <div className="cm-panel-head">
        Report avversario <small>{opponent.documented.name}</small>
      </div>
      <div className="cm-panel-body">
        <div className="cm-scout-grid">
          <div className="cm-statcard">
            <p className="cm-stat-label">Modulo probabile</p>
            <p className="cm-stat-value">{formation}</p>
            <p className="cm-stat-detail">Scelto dall'assistente</p>
          </div>
          <div className="cm-statcard">
            <p className="cm-stat-label">Classifica</p>
            <p className="cm-stat-value">
              {rankIndex >= 0 ? `${rankIndex + 1}° posto` : "—"}
            </p>
            <p className="cm-stat-detail">
              {rankRow
                ? `${rankRow.points} punti in ${rankRow.played} ${rankRow.played === 1 ? "partita" : "partite"}`
                : "Nessun dato"}
            </p>
          </div>
          <div className="cm-statcard">
            <p className="cm-stat-label">Miglior marcatore</p>
            <p className="cm-stat-value" style={{ fontSize: 14 }}>
              {topScorer ? (
                <PlayerLink playerId={topScorer.playerId}>{topScorer.name}</PlayerLink>
              ) : (
                "—"
              )}
            </p>
            <p className="cm-stat-detail">
              {topScorer ? `${topScorer.goals} gol in campionato` : "Nessun gol finora"}
            </p>
          </div>
          <div className="cm-statcard">
            <p className="cm-stat-label">Giocatore più forte</p>
            <p className="cm-stat-value" style={{ fontSize: 14 }}>
              {keyPlayer ? (
                <PlayerLink playerId={keyPlayer.id}>
                  {keyPlayer.documented.name}
                </PlayerLink>
              ) : (
                "—"
              )}
            </p>
            <p className="cm-stat-detail">
              {keyPlayer ? `Abilità ${keyPlayer.estimated.currentAbility}/20` : "—"}
            </p>
          </div>
        </div>
        <div style={{ marginTop: 8 }}>
          <span className="cm-note" style={{ margin: 0, fontWeight: 700 }}>
            Forma recente:{" "}
          </span>
          {form.length === 0 ? (
            <span className="cm-note" style={{ margin: 0 }}>
              nessuna partita giocata
            </span>
          ) : (
            <span className="cm-form-chips" aria-label="Forma recente">
              {form.map((result, index) => (
                <span
                  key={index}
                  className={`cm-chip${result === "V" ? " cm-chip-gold" : result === "P" ? " cm-chip-red" : ""}`}
                >
                  {result}
                </span>
              ))}
            </span>
          )}
        </div>
        {absent.length > 0 && (
          <div
            className="cm-banner cm-banner-warning"
            role="status"
            style={{ marginTop: 8 }}
          >
            <strong>Assenti:</strong>{" "}
            {absent.map((item, index) => (
              <span key={item.playerId}>
                {index > 0 ? " · " : ""}
                <PlayerLink playerId={item.playerId}>{item.name}</PlayerLink> (
                {item.reason})
              </span>
            ))}
          </div>
        )}
        <p className="cm-note" style={{ margin: "6px 0 0" }}>
          Stime del motore locale. Forma: V = vittoria, N = pareggio, P =
          sconfitta.
        </p>
      </div>
    </section>
  );
}

function MiniStandings({
  standings,
  userClubId,
  matchday,
}: {
  standings: ReturnType<typeof computeStandings>;
  userClubId: string;
  matchday: number;
}) {
  if (standings.length === 0) return null;
  const userIndex = standings.findIndex((row) => row.clubId === userClubId);
  const rows = standings.slice(0, 5).map((row, index) => ({
    row,
    position: index + 1,
  }));
  if (userIndex >= 5) {
    rows.push({ row: standings[userIndex], position: userIndex + 1 });
  }
  return (
    <section className="cm-panel">
      <div className="cm-panel-head">
        Classifica dopo la giornata {matchday}{" "}
        <small>
          {userIndex >= 5 ? "Prime 5 e la tua squadra" : "Prime 5"}
        </small>
      </div>
      <div className="cm-table-wrap">
        <table className="cm-table cm-mini-table">
          <thead>
            <tr>
              <th className="cm-center">Pos</th>
              <th>Squadra</th>
              <th className="cm-center">G</th>
              <th className="cm-center">DR</th>
              <th className="cm-center">Pti</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ row, position }) => {
              const club = getClub(row.clubId);
              const isUser = row.clubId === userClubId;
              const goalDifference = row.goalsFor - row.goalsAgainst;
              return (
                <tr key={row.clubId} className={isUser ? "cm-row-user" : undefined}>
                  <td className="cm-center">{position}</td>
                  <td>
                    <span className="flex min-w-0 items-center gap-1.5">
                      {club && <ClubBadge club={club} size="sm" />}
                      <span className="truncate">
                        {club?.documented.name ?? row.clubId}
                      </span>
                    </span>
                  </td>
                  <td className="cm-center">{row.played}</td>
                  <td className="cm-center">
                    {goalDifference > 0 ? `+${goalDifference}` : goalDifference}
                  </td>
                  <td className="cm-center" style={{ fontWeight: 700 }}>
                    {row.points}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function SeasonReportPanel({
  report,
  onDismiss,
}: {
  report: SeasonReport;
  onDismiss?: () => void;
}) {
  const champion = getClub(report.championClubId);
  const improved = report.squadChanges.filter(
    (item) => item.abilityAfter > item.abilityBefore,
  );
  const declined = report.squadChanges.filter(
    (item) => item.abilityAfter < item.abilityBefore,
  );
  const stable = report.squadChanges.filter(
    (item) => item.abilityAfter === item.abilityBefore,
  );
  const changed = [...improved, ...declined];
  const awardRows: { label: string; award: NonNullable<SeasonReport["awards"]>["mvp"] }[] =
    report.awards
      ? (
          [
            { label: "MVP", award: report.awards.mvp },
            { label: "Capocannoniere", award: report.awards.topScorer },
            { label: "Assistman", award: report.awards.topAssister },
            { label: "Miglior portiere", award: report.awards.bestGoalkeeper },
            { label: "Miglior giovane", award: report.awards.bestYoung },
          ] as const
        ).filter((row) => row.award !== null)
      : [];

  return (
    <section className="cm-panel">
      <div className="cm-panel-head">
        Resoconto stagione {report.seasonLabel}{" "}
        <small>Sviluppo giocatori</small>
      </div>
      <div className="cm-panel-body">
        {report.objectiveVerdict && (
          <div
            className={`cm-banner cm-banner-${report.objectiveVerdict.severity}`}
            role="status"
            style={{ marginBottom: 10 }}
          >
            <strong>{report.objectiveVerdict.title}:</strong>{" "}
            {report.objectiveVerdict.message}
          </div>
        )}
        {report.fired && (
          <div
            className="cm-banner cm-banner-danger"
            role="status"
            style={{ marginBottom: 10 }}
          >
            <strong>Esonerato:</strong> {report.fired.message}
          </div>
        )}
        {report.outcome && report.movedToClubId && (
          <div
            className="cm-banner cm-banner-success"
            role="status"
            style={{ marginBottom: 10 }}
          >
            <strong>
              {report.outcome === "promoted" ? "Promosso!" : "Retrocesso."}
            </strong>{" "}
            {report.outcome === "promoted"
              ? `Il ${getClub(report.movedToClubId)?.documented.name ?? report.movedToClubId} gioca ora in Serie A.`
              : `Il ${getClub(report.movedToClubId)?.documented.name ?? report.movedToClubId} gioca ora in Serie B.`}
          </div>
        )}
        <p style={{ margin: 0, fontSize: 13 }}>
          Campione: <strong>{champion?.documented.name ?? report.championClubId}</strong>
          {" · "}Capocannoniere:{" "}
          <strong>
            {report.topScorerName ? (
              report.topScorerPlayerId ? (
                <>
                  <PlayerLink playerId={report.topScorerPlayerId}>
                    {report.topScorerName}
                  </PlayerLink>{" "}
                  ({report.topScorerGoals})
                </>
              ) : (
                `${report.topScorerName} (${report.topScorerGoals})`
              )
            ) : (
              "—"
            )}
          </strong>
        </p>
        {awardRows.length > 0 && (
          <div
            className="cm-banner cm-banner-info"
            role="status"
            style={{ marginTop: 8 }}
          >
            <strong>Premi stagione:</strong>{" "}
            {awardRows.map((row, index) => (
              <span key={row.label}>
                {index > 0 ? " · " : ""}
                {row.label}:{" "}
                {row.award && (
                  <>
                    <PlayerLink playerId={row.award.playerId}>
                      {row.award.name}
                    </PlayerLink>{" "}
                    ({row.award.detail})
                  </>
                )}
              </span>
            ))}
          </div>
        )}
        {changed.length === 0 ? (
          <p className="cm-note" style={{ margin: "8px 0 0" }}>
            Nessuna variazione di abilità nella tua rosa.
          </p>
        ) : (
          <div className="cm-table-wrap" style={{ marginTop: 10 }}>
            <table className="cm-table cm-report-table">
              <thead>
                <tr>
                  <th>Giocatore</th>
                  <th className="cm-center">Età</th>
                  <th className="cm-center">Pres.</th>
                  <th className="cm-center">Min.</th>
                  <th className="cm-center">Voto medio</th>
                  <th className="cm-center">Forza</th>
                  <th className="cm-num">Valore</th>
                </tr>
              </thead>
              <tbody>
                {changed.map((item) => {
                  const diff = Math.round((item.abilityAfter - item.abilityBefore) * 10) / 10;
                  return (
                    <tr key={item.playerId}>
                      <td>
                        <strong>
                          <PlayerLink playerId={item.playerId}>
                            {item.name}
                          </PlayerLink>
                        </strong>
                      </td>
                      <td className="cm-center">{item.age}</td>
                      <td className="cm-center">{item.apps}</td>
                      <td className="cm-center">{item.minutes}</td>
                      <td className="cm-center">
                        {item.averageRating !== null
                          ? item.averageRating.toFixed(2)
                          : "—"}
                      </td>
                      <td className="cm-center">
                        {item.abilityBefore.toFixed(1)} →{" "}
                        <strong
                          style={{
                            color:
                              diff > 0 ? "#a8e063" : diff < 0 ? "#ff8a7a" : "inherit",
                          }}
                        >
                          {item.abilityAfter.toFixed(1)} ({diff > 0 ? "+" : ""}
                          {diff.toFixed(1)})
                        </strong>
                      </td>
                      <td className="cm-num">
                        {formatEuro(item.valueBefore)} →{" "}
                        <strong>{formatEuro(item.valueAfter)}</strong>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="cm-note" style={{ margin: "8px 0 0" }}>
          In crescita: {improved.length} · In calo: {declined.length} · Stabili:{" "}
          {stable.length}.
        </p>
        {report.retiredPlayers && report.retiredPlayers.length > 0 && (
          <div
            className="cm-banner cm-banner-info"
            role="status"
            style={{ marginTop: 8 }}
          >
            <strong>Ritiri nella tua rosa:</strong>{" "}
            {report.retiredPlayers
              .map((entry) => `${entry.name} (${entry.age} anni)`)
              .join(" · ")}
            .
          </div>
        )}
        {typeof report.leagueRetirements === "number" &&
          report.leagueRetirements > 0 && (
            <p className="cm-note" style={{ margin: "6px 0 0" }}>
              Hanno chiuso la carriera {report.leagueRetirements} giocatori in
              tutto il campionato. Nuovi giovani nei club:{" "}
              {report.newRegens ?? 0}.
              {typeof report.marketMoves === "number" && report.marketMoves > 0
                ? ` Mercato: ${report.marketMoves} operazioni tra le altre squadre.`
                : ""}
            </p>
          )}
        <p className="cm-note" style={{ margin: "4px 0 0" }}>
          Prossimo obiettivo: <strong>{report.nextObjective.label}</strong>{" "}
          ({report.nextObjective.description}) · Allenamento:{" "}
          {TRAINING_FOCUS_LABELS[report.trainingFocus]} · Primavera:{" "}
          {report.youthCount} ragazzi.
        </p>
        {report.managerOffers && report.managerOffers.length > 0 && (
          <div
            className="cm-banner cm-banner-success"
            role="status"
            style={{ marginTop: 8 }}
          >
            <strong>Offerte di lavoro:</strong>{" "}
            {report.managerOffers
              .map(
                (offer) =>
                  `${getClub(offer.clubId)?.documented.name ?? offer.clubId} (obiettivo ${offer.targetPosition}° posto)`,
              )
              .join(" · ")}
            . Le trovi nella sezione Carriera.
          </div>
        )}
        {onDismiss && (
          <div style={{ marginTop: 10, textAlign: "right" }}>
            <button type="button" onClick={onDismiss} className="cm-btn cm-btn-sm">
              Chiudi resoconto
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

interface UserMatchDetailProps {
  save: LocalCareerSave;
  fixture: LocalFixture;
  result: StoredMatchResult;
  detail: MatchResult;
  matchday: number;
  totalMatchdays: number;
}

function UserMatchDetail({
  save,
  fixture,
  result,
  detail,
  matchday,
  totalMatchdays,
}: UserMatchDetailProps) {
  const homeClub = getClub(fixture.homeId);
  const awayClub = getClub(fixture.awayId);
  if (!homeClub || !awayClub) return null;

  const importantEvents = detail.events
    .map((event) => ({ event, text: describeEvent(event) }))
    .filter((item): item is { event: MatchEvent; text: string } => item.text !== null);

  return (
    <section className="cm-panel">
      <div className="cm-panel-head">La tua partita</div>
      <div className="cm-panel-body">
        <div className="flex items-center justify-center gap-2 sm:gap-5">
          <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
            <span
              className="truncate"
              style={{ fontWeight: 700, fontSize: 13 }}
            >
              {homeClub.documented.name}
            </span>
            <ClubBadge club={homeClub} size="md" />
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
            {result.homeGoals} - {result.awayGoals}
          </span>
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <ClubBadge club={awayClub} size="md" />
            <span
              className="truncate"
              style={{ fontWeight: 700, fontSize: 13 }}
            >
              {awayClub.documented.name}
            </span>
          </div>
        </div>

        {result.scorers.length > 0 && (
          <div className="cm-scorers" aria-label="Marcatori">
            {result.scorers.map((scorer, index) => (
              <span
                key={`${scorer.minute}-${scorer.extraMinute}-${index}`}
                className="cm-scorer-pill"
              >
                <span aria-hidden="true">⚽</span>
                <span className="cm-scorer-minute">
                  {formatMinute(scorer.minute, scorer.extraMinute)}
                </span>
                <span>
                  <PlayerLink playerId={scorer.playerId}>
                    {scorer.playerName}
                  </PlayerLink>
                </span>
                <span className="cm-scorer-team">
                  {getClub(scorer.teamId)?.documented.abbreviation ?? ""}
                </span>
              </span>
            ))}
          </div>
        )}

        <div className="mt-2 flex justify-center">
          <ShareMatchButton
            data={{
              seasonLabel: formatSeasonLabel(save.season ?? 1),
              matchday,
              totalMatchdays,
              homeName: homeClub.documented.name,
              awayName: awayClub.documented.name,
              homeAbbr: homeClub.documented.abbreviation,
              awayAbbr: awayClub.documented.abbreviation,
              homeGoals: result.homeGoals,
              awayGoals: result.awayGoals,
              homeColor: homeClub.documented.primaryColor,
              awayColor: awayClub.documented.primaryColor,
              scorers: result.scorers.map((scorer) => ({
                name: scorer.playerName,
                minute: formatMinute(scorer.minute, scorer.extraMinute),
                teamAbbr: getClub(scorer.teamId)?.documented.abbreviation ?? "",
              })),
              userSide: fixture.homeId === save.clubId ? "home" : "away",
            }}
          />
        </div>

        {importantEvents.length > 0 && (
          <ul
            className="mx-auto mt-4 max-w-xl space-y-1"
            style={{ margin: "12px auto 0", padding: 0, listStyle: "none" }}
          >
            {importantEvents.map(({ event, text }, index) => {
              const forUser = event.teamId === save.clubId;
              return (
                <li
                  key={`${event.minute}-${event.extraMinute}-${index}`}
                  className={`flex items-start gap-2${event.type === "goal" ? " cm-event-goal" : ""}`}
                  style={{ fontSize: 12 }}
                >
                  <span
                    className="w-9 shrink-0 text-right"
                    style={{ color: "var(--cm-muted)", fontVariantNumeric: "tabular-nums" }}
                  >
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

        <div className="cm-table-wrap" style={{ marginTop: 12 }}>
          <table className="cm-table" style={{ maxWidth: 520, margin: "0 auto" }}>
            <thead>
              <tr>
                <th className="cm-num">{homeClub.documented.abbreviation}</th>
                <th className="cm-center">Statistica</th>
                <th>{awayClub.documented.abbreviation}</th>
              </tr>
            </thead>
            <tbody>
              {STAT_ROWS.map((row) => (
                <tr key={row.label}>
                  <td className="cm-num" style={{ fontWeight: 700 }}>
                    {row.value(detail.stats.home)}
                  </td>
                  <td className="cm-center" style={{ color: "#dce8c8" }}>
                    {row.label}
                  </td>
                  <td style={{ fontWeight: 700 }}>
                    {row.value(detail.stats.away)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

function UserMatchRatings({
  fixture,
  detail,
  result,
}: {
  fixture: LocalFixture;
  detail: MatchResult;
  result: StoredMatchResult;
}) {
  const ratings =
    result.players && result.players.length > 0
      ? result.players
      : ratingsFromPlayers(detail.players);
  if (ratings.length === 0) return null;
  return (
    <section className="cm-panel">
      <div className="cm-panel-head">
        Voti giocatori <small>stime del motore</small>
      </div>
      <div className="cm-panel-body">
        <PlayerRatings
          ratings={ratings}
          homeId={fixture.homeId}
          awayId={fixture.awayId}
        />
      </div>
    </section>
  );
}

function HomeStat({
  label,
  value,
  detail,
  compact = false,
}: {
  label: string;
  value: ReactNode;
  detail: string;
  compact?: boolean;
}) {
  return (
    <div className="cm-statcard">
      <p className="cm-stat-label">{label}</p>
      <p
        className="cm-stat-value"
        style={compact ? { fontSize: 13, overflowWrap: "anywhere" } : undefined}
      >
        {value}
      </p>
      <p className="cm-stat-detail">{detail}</p>
    </div>
  );
}

function PendingCupPanel({
  pendingCup,
  userClubId,
  isSimulating,
  onStartCupMatch,
  onQuickSimulateCup,
  onPlayArcadeCup,
}: {
  pendingCup: PendingCupMatch;
  userClubId: string;
  isSimulating: boolean;
  onStartCupMatch?: (competition: CupCompetition) => void;
  onQuickSimulateCup?: (competition: CupCompetition) => void;
  onPlayArcadeCup?: (competition: CupCompetition) => void;
}) {
  const home = getClub(pendingCup.fixture.homeId);
  const away = getClub(pendingCup.fixture.awayId);
  const userIsHome = pendingCup.fixture.homeId === userClubId;
  return (
    <section className="cm-panel">
      <div className="cm-panel-head">
        {CUP_LABELS[pendingCup.competition]} · {pendingCup.roundLabel}{" "}
        <small>
          Turno da giocare · dopo la giornata {pendingCup.scheduledAfter}
        </small>
      </div>
      <div className="cm-panel-body">
        <div className="flex items-center justify-center gap-3 sm:gap-6">
          <div className="flex min-w-0 flex-1 flex-col items-center gap-2 text-center">
            {home && <ClubBadge club={home} size="lg" />}
            <span
              className="w-full truncate"
              style={{ fontWeight: 700, fontSize: 14 }}
            >
              {home?.documented.name ?? pendingCup.fixture.homeId}
            </span>
          </div>
          <span
            style={{
              fontSize: 20,
              fontWeight: 800,
              color: "var(--cm-yellow)",
              textShadow: "0 1px 2px #000",
            }}
          >
            VS
          </span>
          <div className="flex min-w-0 flex-1 flex-col items-center gap-2 text-center">
            {away && <ClubBadge club={away} size="lg" />}
            <span
              className="w-full truncate"
              style={{ fontWeight: 700, fontSize: 14 }}
            >
              {away?.documented.name ?? pendingCup.fixture.awayId}
            </span>
          </div>
        </div>
        <p
          className="cm-note"
          style={{ textAlign: "center", margin: "8px 0 0" }}
        >
          {userIsHome ? "In casa" : "In trasferta"}
          {home ? ` · ${home.documented.stadium}` : ""} · Partita secca: in
          caso di parità si va ai rigori.
        </p>
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={() => onPlayArcadeCup?.(pendingCup.competition)}
            disabled={isSimulating}
            className="cm-btn cm-btn-gold cm-kickoff-btn"
            style={{ fontSize: 13, padding: "6px 16px" }}
          >
            {isSimulating ? "Preparazione in corso…" : "Gioca la partita"}
          </button>
          <button
            type="button"
            onClick={() => onStartCupMatch?.(pendingCup.competition)}
            disabled={isSimulating}
            className="cm-btn cm-kickoff-btn"
            style={{ fontSize: 13, padding: "6px 16px" }}
          >
            Telecronaca
          </button>
          <button
            type="button"
            onClick={() => onQuickSimulateCup?.(pendingCup.competition)}
            disabled={isSimulating}
            className="cm-btn cm-kickoff-btn"
            style={{ fontSize: 13, padding: "6px 16px" }}
          >
            Simula senza guardare
          </button>
        </div>
        <p
          className="cm-note"
          style={{ textAlign: "center", margin: "6px 0 0", fontSize: 11 }}
        >
          Con «Gioca la partita» giochi il turno di{" "}
          {CUP_LABELS[pendingCup.competition]} in campo, vista dall'alto. Con
          «Telecronaca» lo segui con la telecronaca scritta: all'intervallo e al
          60' puoi cambiare tattica e giocatori. Con «Simula senza guardare» il
          risultato arriva subito.
        </p>
      </div>
    </section>
  );
}
