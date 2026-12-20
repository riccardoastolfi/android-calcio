import type {
  MatchEvent,
  MatchResult,
  PlayerMatchStats,
  ShotSituation,
  TeamMatchStats,
} from "../../engine";
import type { SeasonReport } from "../../local/development";
import {
  getClub,
  getPlayerName,
  getSquadForClub,
  SERIE_A_CLUB_IDS,
} from "../../local/dataset";
import {
  getPlayerDiscipline,
  YELLOW_SUSPENSION_THRESHOLD,
} from "../../local/discipline";
import { getPlayerInjury } from "../../local/injuries";
import {
  computeStandings,
  fixturesForMatchday,
  formatSeasonLabel,
  type LocalFixture,
  type StoredMatchResult,
  type StoredPlayerRating,
} from "../../local/fixtures";
import type { LocalCareerSave } from "../../local/storage";
import { formatEuro } from "../../local/transfers";
import ClubBadge from "./ClubBadge";
import PlayerRatings from "./PlayerRatings";
import { formatMinute } from "./helpers";

interface MatchdayTabProps {
  save: LocalCareerSave;
  fixtures: readonly LocalFixture[];
  totalMatchdays: number;
  isSimulating: boolean;
  lastSimulation: { matchday: number; detail: MatchResult | null } | null;
  seasonReport?: SeasonReport | null;
  onDismissSeasonReport?: () => void;
  onSimulate: () => void;
  onStartNextSeason?: () => void;
  onExitToLanding: () => void;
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
  totalMatchdays,
  isSimulating,
  lastSimulation,
  seasonReport,
  onDismissSeasonReport,
  onSimulate,
  onStartNextSeason,
  onExitToLanding,
}: MatchdayTabProps) {
  if (save.matchday > totalMatchdays) {
    const standings = computeStandings(SERIE_A_CLUB_IDS, fixtures, save.results);
    const position = standings.findIndex((row) => row.clubId === save.clubId) + 1;
    const row = standings[position - 1];
    const club = getClub(save.clubId);
    const seasonLabel = formatSeasonLabel(save.season ?? 1);
    const nextLabel = formatSeasonLabel((save.season ?? 1) + 1);
    const expiredCount = save.transferLog.filter(
      (entry) => entry.type === "expire" && entry.matchday === save.matchday,
    ).length;
    return (
      <div className="space-y-2.5">
        {seasonReport && (
          <SeasonReportPanel
            report={seasonReport}
            onDismiss={onDismissSeasonReport}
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
              Stagione conclusa
            </p>
            <p style={{ margin: "8px 0 0", fontSize: 13 }}>
              {club?.documented.name ?? save.clubId}: <strong>{position}° posto</strong>{" "}
              con <strong>{row?.points ?? 0} punti</strong>.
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
            <p className="cm-note" style={{ margin: "8px auto 0", maxWidth: 520 }}>
              I giocatori crescono o calano in base a età, minuti giocati e
              rendimento: il valore di mercato cambia di conseguenza.
            </p>
            <div
              className="flex flex-wrap justify-center gap-2"
              style={{ marginTop: 14 }}
            >
              {onStartNextSeason && (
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
  const userHomeClub = userFixture ? getClub(userFixture.homeId) : undefined;
  const userAwayClub = userFixture ? getClub(userFixture.awayId) : undefined;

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

  return (
    <div className="space-y-2.5">
      {seasonReport && (
        <SeasonReportPanel
          report={seasonReport}
          onDismiss={onDismissSeasonReport}
        />
      )}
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
            <div className="mt-3 flex justify-center">
              <button
                type="button"
                onClick={onSimulate}
                disabled={isSimulating}
                className="cm-btn cm-btn-gold"
                style={{ fontSize: 13, padding: "6px 16px" }}
              >
                {isSimulating ? "Preparazione in corso…" : "Fischio d'inizio"}
              </button>
            </div>
            <p
              className="cm-note"
              style={{ textAlign: "center", margin: "6px 0 0", fontSize: 11 }}
            >
              Gioca il primo tempo con la telecronaca scritta e scegli la
              velocità. All'intervallo e al 60' puoi cambiare tattica e
              giocatori. Le altre 9 partite vengono simulate insieme alla tua.
            </p>
            {(suspendedPlayers.length > 0 || injuredPlayers.length > 0) && (
              <div
                className="cm-banner cm-banner-danger"
                role="status"
                style={{ marginTop: 8 }}
              >
                <strong>Indisponibili:</strong>{" "}
                {[
                  ...suspendedPlayers.map(
                    ({ player, suspendedMatches }) =>
                      `${player.documented.name} (squalificato, ${suspendedMatches} ${
                        suspendedMatches === 1 ? "giornata" : "giornate"
                      })`,
                  ),
                  ...injuredPlayers.map(
                    ({ player, injury }) =>
                      `${player.documented.name} (${injury.label}, ${injury.matchesOut} ${
                        injury.matchesOut === 1 ? "giornata" : "giornate"
                      })`,
                  ),
                ].join(" · ")}
              </div>
            )}
            {warningPlayers.length > 0 && (
              <p
                className="cm-note"
                style={{ textAlign: "center", margin: "6px 0 0", fontSize: 11 }}
              >
                In diffida (un giallo = squalifica):{" "}
                {warningPlayers.map((player) => player.documented.name).join(", ")}.
              </p>
            )}
          </div>
        </section>
      )}

      {hasLastMatchday && (
        <>
          <section className="cm-panel">
            <div className="cm-panel-head">
              Risultati giornata {lastMatchday}
            </div>
            <div className="cm-table-wrap">
              <table className="cm-table" style={{ minWidth: 480 }}>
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
            standings={computeStandings(SERIE_A_CLUB_IDS, fixtures, save.results)}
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
                          {scorer.playerName}{" "}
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
        <table className="cm-table" style={{ minWidth: 420 }}>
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

  return (
    <section className="cm-panel">
      <div className="cm-panel-head">
        Resoconto stagione {report.seasonLabel}{" "}
        <small>Sviluppo giocatori</small>
      </div>
      <div className="cm-panel-body">
        <p style={{ margin: 0, fontSize: 13 }}>
          Campione: <strong>{champion?.documented.name ?? report.championClubId}</strong>
          {" · "}Capocannoniere:{" "}
          <strong>
            {report.topScorerName
              ? `${report.topScorerName} (${report.topScorerGoals})`
              : "—"}
          </strong>
        </p>
        {changed.length === 0 ? (
          <p className="cm-note" style={{ margin: "8px 0 0" }}>
            Nessuna variazione di abilità nella tua rosa.
          </p>
        ) : (
          <div className="cm-table-wrap" style={{ marginTop: 10 }}>
            <table className="cm-table" style={{ minWidth: 620 }}>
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
                        <strong>{item.name}</strong>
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
}

function UserMatchDetail({ save, fixture, result, detail }: UserMatchDetailProps) {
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
                <span>{scorer.playerName}</span>
                <span className="cm-scorer-team">
                  {getClub(scorer.teamId)?.documented.abbreviation ?? ""}
                </span>
              </span>
            ))}
          </div>
        )}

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
