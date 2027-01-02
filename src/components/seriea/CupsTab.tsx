import {
  CUP_LABELS,
  CUP_ORDER,
  cupScheduleFor,
  isNationalCup,
  type CupCompetition,
  type CupFixture,
  type CupState,
  type PendingCupMatch,
} from "../../local/cups";
import { getClub } from "../../local/dataset";
import { superCupsOfSeason, type SuperCupResult } from "../../local/superCup";
import { formatSeasonLabel } from "../../local/fixtures";
import ClubBadge from "./ClubBadge";

interface CupsTabProps {
  cups?: readonly CupState[];
  superCups?: readonly SuperCupResult[];
  userClubId: string;
  season?: number;
  totalMatchdays?: number;
  pendingCup?: PendingCupMatch | null;
  isSimulating?: boolean;
  onPlayArcadeCup?: (competition: CupCompetition) => void;
  onStartCupMatch?: (competition: CupCompetition) => void;
  onQuickSimulateCup?: (competition: CupCompetition) => void;
}

export default function CupsTab({
  cups = [],
  superCups = [],
  userClubId,
  season = 1,
  totalMatchdays = 38,
  pendingCup = null,
  isSimulating = false,
  onPlayArcadeCup,
  onStartCupMatch,
  onQuickSimulateCup,
}: CupsTabProps) {
  const seasonLabel = formatSeasonLabel(season);
  const ordered = CUP_ORDER.flatMap((competition) => {
    const cup = cups.find((item) => item.competition === competition);
    return cup ? [cup] : [];
  });
  const seasonSuperCups = superCupsOfSeason(superCups, season);

  return (
    <div className="space-y-2.5">
      <section className="cm-panel">
        <div className="cm-panel-head">
          Coppe {seasonLabel}
          <small>Coppa nazionale e coppe europee</small>
        </div>
        <div className="cm-panel-body">
          <p className="cm-note" style={{ margin: 0 }}>
            Ogni campionato ha la sua coppa nazionale (per esempio Coppa Italia,
            FA Cup, Copa del Rey, DFB-Pokal). Le coppe europee prendono i club
            dalle prime posizioni della classifica della stagione precedente di
            tutte le leghe principali; nella prima stagione si usa la classifica
            documentata del 2025/26. Turni a partita secca, giocati dopo la
            giornata di campionato indicata. In caso di parità si va ai rigori.
            I tuoi turni si giocano con la telecronaca, la partita Arcade o la
            simulazione; gli altri risultati sono simulati dal motore locale.
          </p>
        </div>
      </section>

      {seasonSuperCups.length > 0 && (
        <section className="cm-panel">
          <div className="cm-panel-head">
            Supercoppe {seasonLabel} <small>Inizio stagione</small>
          </div>
          <div className="cm-panel-body space-y-2">
            {seasonSuperCups.map((cup) => {
              const home = getClub(cup.homeId);
              const away = getClub(cup.awayId);
              const winner = getClub(cup.winnerId);
              return (
                <div key={cup.id} className="cm-subpanel">
                  <p className="cm-detail-title" style={{ marginBottom: 4 }}>
                    {cup.name}
                    {cup.kind === "european" ? (
                      <span
                        style={{ fontWeight: 400, color: "var(--cm-muted)" }}
                      >
                        {" "}
                        · la notte dei campioni
                      </span>
                    ) : null}
                  </p>
                  <table className="cm-table cm-cup-table">
                    <tbody>
                      <tr>
                        <td>
                          <span className="flex min-w-0 items-center gap-1.5">
                            {home && <ClubBadge club={home} size="sm" />}
                            <span
                              className="truncate"
                              style={{
                                fontWeight:
                                  cup.winnerId === cup.homeId ? 700 : 400,
                              }}
                            >
                              {home?.documented.name ?? cup.homeId}
                            </span>
                          </span>
                        </td>
                        <td
                          className="cm-center"
                          style={{
                            fontWeight: 700,
                            whiteSpace: "nowrap",
                            width: 92,
                          }}
                        >
                          {cup.homeGoals} - {cup.awayGoals}
                          {cup.penalties && (
                            <span
                              style={{
                                display: "block",
                                fontSize: 10,
                                fontWeight: 400,
                                color: "var(--cm-muted)",
                              }}
                            >
                              rigori {cup.penalties.home}-{cup.penalties.away}
                            </span>
                          )}
                        </td>
                        <td>
                          <span className="flex min-w-0 items-center gap-1.5">
                            {away && <ClubBadge club={away} size="sm" />}
                            <span
                              className="truncate"
                              style={{
                                fontWeight:
                                  cup.winnerId === cup.awayId ? 700 : 400,
                              }}
                            >
                              {away?.documented.name ?? cup.awayId}
                            </span>
                          </span>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                  {winner && (
                    <p className="cm-note" style={{ margin: "4px 0 0" }}>
                      Vincitore: <strong>{winner.documented.name}</strong>
                    </p>
                  )}
                </div>
              );
            })}
            <p className="cm-note" style={{ margin: 0 }}>
              La Supercoppa nazionale sfida il campione del campionato con la
              vincitrice della coppa nazionale. La Supercoppa Europea è la
              notte dei campioni: giocano le vincitrici di Champions League ed
              Europa League.
            </p>
          </div>
        </section>
      )}

      {ordered.length === 0 && (
        <section className="cm-panel">
          <div className="cm-panel-body">
            <p className="cm-note" style={{ margin: 0 }}>
              Nessuna coppa in questa stagione.
            </p>
          </div>
        </section>
      )}

      {ordered.map((cup) => (
        <CupPanel
          key={cup.competition}
          cup={cup}
          userClubId={userClubId}
          pendingCup={
            pendingCup && pendingCup.competition === cup.competition
              ? pendingCup
              : null
          }
          totalMatchdays={totalMatchdays}
          isSimulating={isSimulating}
          onPlayArcadeCup={onPlayArcadeCup}
          onStartCupMatch={onStartCupMatch}
          onQuickSimulateCup={onQuickSimulateCup}
        />
      ))}
    </div>
  );
}

function CupPanel({
  cup,
  userClubId,
  totalMatchdays,
  pendingCup,
  isSimulating,
  onPlayArcadeCup,
  onStartCupMatch,
  onQuickSimulateCup,
}: {
  cup: CupState;
  userClubId: string;
  totalMatchdays: number;
  pendingCup: PendingCupMatch | null;
  isSimulating: boolean;
  onPlayArcadeCup?: (competition: CupCompetition) => void;
  onStartCupMatch?: (competition: CupCompetition) => void;
  onQuickSimulateCup?: (competition: CupCompetition) => void;
}) {
  const qualified = cup.entrants.includes(userClubId);
  const winner = cup.winnerId ? getClub(cup.winnerId) : undefined;
  const runnerUp = cup.runnerUpId ? getClub(cup.runnerUpId) : undefined;
  const currentRound =
    cup.nextRound < cup.rounds.length
      ? cup.rounds[cup.nextRound].label
      : null;
  const schedule = cupScheduleFor(cup.competition, totalMatchdays);
  const pendingHome = pendingCup ? getClub(pendingCup.fixture.homeId) : undefined;
  const pendingAway = pendingCup ? getClub(pendingCup.fixture.awayId) : undefined;

  return (
    <section className="cm-panel">
      <div className="cm-panel-head">
        {CUP_LABELS[cup.competition]}{" "}
        <small>
          {pendingCup
            ? `Da giocare: ${pendingCup.roundLabel}`
            : winner
              ? `Vincitore: ${winner.documented.name}`
              : currentRound
                ? `Prossimo turno: ${currentRound}`
                : "Conclusa"}
        </small>
      </div>
      <div className="cm-panel-body space-y-2.5">
        {!qualified && (
          <p className="cm-note" style={{ margin: 0 }}>
            {isNationalCup(cup.competition)
              ? "La tua squadra non è in questa competizione."
              : "La tua squadra non è qualificata a questa coppa europea."}
          </p>
        )}

        {pendingCup && (
          <div className="cm-banner cm-banner-warning" role="status">
            <strong>
              {pendingCup.roundLabel}:{" "}
              {pendingHome?.documented.name ?? pendingCup.fixture.homeId} -{" "}
              {pendingAway?.documented.name ?? pendingCup.fixture.awayId} da
              giocare.
            </strong>
            <div
              className="flex flex-wrap items-center gap-2"
              style={{ marginTop: 6 }}
            >
              <button
                type="button"
                className="cm-btn cm-btn-gold cm-btn-sm"
                disabled={isSimulating}
                onClick={() => onPlayArcadeCup?.(cup.competition)}
              >
                Gioca la partita
              </button>
              <button
                type="button"
                className="cm-btn cm-btn-sm"
                disabled={isSimulating}
                onClick={() => onStartCupMatch?.(cup.competition)}
              >
                Telecronaca
              </button>
              <button
                type="button"
                className="cm-btn cm-btn-sm"
                disabled={isSimulating}
                onClick={() => onQuickSimulateCup?.(cup.competition)}
              >
                Simula senza guardare
              </button>
              <span className="cm-note" style={{ margin: 0 }}>
                «Gioca la partita»: vista dall'alto, controlli tu. «Telecronaca»:
                partita scritta. «Simula»: risultato subito.
              </span>
            </div>
          </div>
        )}

        {cup.rounds.map((round, roundIndex) => (
          <div key={`${round.label}-${roundIndex}`} className="cm-subpanel">
            <p className="cm-detail-title" style={{ marginBottom: 4 }}>
              {round.label}{" "}
              <span style={{ fontWeight: 400, color: "var(--cm-muted)" }}>
                · dopo la giornata {schedule[roundIndex] ?? "—"}
              </span>
            </p>
            <div className="cm-table-wrap">
              <table className="cm-table cm-cup-table">
                <tbody>
                  {round.fixtures.map((fixture) => (
                    <CupFixtureRow
                      key={fixture.id}
                      fixture={fixture}
                      cup={cup}
                      userClubId={userClubId}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}

        {winner && (
          <p style={{ margin: 0, fontSize: 12 }}>
            <strong style={{ color: "var(--cm-yellow)" }}>
              {CUP_LABELS[cup.competition]} {cup.season}: {winner.documented.name}
            </strong>
            {runnerUp ? (
              <span style={{ color: "var(--cm-muted)" }}>
                {" "}
                · finalista: {runnerUp.documented.name}
              </span>
            ) : null}
          </p>
        )}
      </div>
    </section>
  );
}

function CupFixtureRow({
  fixture,
  cup,
  userClubId,
}: {
  fixture: CupFixture;
  cup: CupState;
  userClubId: string;
}) {
  const home = getClub(fixture.homeId);
  const away = getClub(fixture.awayId);
  const result = cup.results[fixture.id];
  const isUser = fixture.homeId === userClubId || fixture.awayId === userClubId;
  const homeWon = result?.winnerId === fixture.homeId;
  const awayWon = result?.winnerId === fixture.awayId;

  return (
    <tr className={isUser ? "cm-row-user" : undefined}>
      <td>
        <span className="flex min-w-0 items-center gap-1.5">
          {home && <ClubBadge club={home} size="sm" />}
          <span
            className="truncate"
            style={{ fontWeight: homeWon ? 700 : 400 }}
          >
            {home?.documented.name ?? fixture.homeId}
          </span>
        </span>
      </td>
      <td
        className="cm-center"
        style={{ fontWeight: 700, whiteSpace: "nowrap", width: 92 }}
      >
        {result ? (
          <>
            {result.homeGoals} - {result.awayGoals}
            {result.penalties && (
              <span
                style={{
                  display: "block",
                  fontSize: 10,
                  fontWeight: 400,
                  color: "var(--cm-muted)",
                }}
              >
                rigori {result.penalties.home}-{result.penalties.away}
              </span>
            )}
          </>
        ) : (
          <span style={{ color: "var(--cm-muted)", fontWeight: 400 }}>
            da giocare
          </span>
        )}
      </td>
      <td>
        <span className="flex min-w-0 items-center gap-1.5">
          {away && <ClubBadge club={away} size="sm" />}
          <span
            className="truncate"
            style={{ fontWeight: awayWon ? 700 : 400 }}
          >
            {away?.documented.name ?? fixture.awayId}
          </span>
        </span>
      </td>
    </tr>
  );
}
