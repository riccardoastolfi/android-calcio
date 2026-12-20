import {
  CUP_LABELS,
  CUP_ORDER,
  CUP_SCHEDULE,
  type CupFixture,
  type CupState,
} from "../../local/cups";
import { getClub } from "../../local/dataset";
import { formatSeasonLabel } from "../../local/fixtures";
import ClubBadge from "./ClubBadge";

interface CupsTabProps {
  cups?: readonly CupState[];
  userClubId: string;
  season?: number;
}

export default function CupsTab({
  cups = [],
  userClubId,
  season = 1,
}: CupsTabProps) {
  const seasonLabel = formatSeasonLabel(season);
  const ordered = CUP_ORDER.flatMap((competition) => {
    const cup = cups.find((item) => item.competition === competition);
    return cup ? [cup] : [];
  });
  const qualifiedInEurope = ordered.some(
    (cup) => cup.competition !== "coppa-italia" && cup.entrants.includes(userClubId),
  );

  return (
    <div className="space-y-2.5">
      <section className="cm-panel">
        <div className="cm-panel-head">
          Coppe {seasonLabel}
          <small>
            {qualifiedInEurope
              ? "Coppa Italia e coppe europee"
              : "Coppa Italia"}
          </small>
        </div>
        <div className="cm-panel-body">
          <p className="cm-note" style={{ margin: 0 }}>
            Turni a partita secca, giocati dopo la giornata di campionato
            indicata. In caso di parità si va ai rigori. Le qualificazioni
            europee dipendono dalla classifica della stagione precedente: 1°-4°
            Champions League, 5°-6° Europa League, 7° Conference League. I
            risultati sono simulati dal motore locale.
          </p>
        </div>
      </section>

      {ordered.length === 0 && (
        <section className="cm-panel">
          <div className="cm-panel-body">
            <p className="cm-note" style={{ margin: 0 }}>
              Nessuna coppa in questa stagione. Le coppe europee partono dalla
              seconda stagione, in base alla classifica finale.
            </p>
          </div>
        </section>
      )}

      {ordered.map((cup) => (
        <CupPanel key={cup.competition} cup={cup} userClubId={userClubId} />
      ))}
    </div>
  );
}

function CupPanel({ cup, userClubId }: { cup: CupState; userClubId: string }) {
  const qualified = cup.entrants.includes(userClubId);
  const winner = cup.winnerId ? getClub(cup.winnerId) : undefined;
  const runnerUp = cup.runnerUpId ? getClub(cup.runnerUpId) : undefined;
  const currentRound =
    cup.nextRound < cup.rounds.length
      ? cup.rounds[cup.nextRound].label
      : null;
  const schedule = CUP_SCHEDULE[cup.competition];

  return (
    <section className="cm-panel">
      <div className="cm-panel-head">
        {CUP_LABELS[cup.competition]}{" "}
        <small>
          {winner
            ? `Vincitore: ${winner.documented.name}`
            : currentRound
              ? `Prossimo turno: ${currentRound}`
              : "Conclusa"}
        </small>
      </div>
      <div className="cm-panel-body space-y-2.5">
        {!qualified && (
          <p className="cm-note" style={{ margin: 0 }}>
            {cup.competition === "coppa-italia"
              ? "La tua squadra non è in questa competizione."
              : "La tua squadra non è qualificata a questa coppa europea."}
          </p>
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
              <table className="cm-table" style={{ minWidth: 440 }}>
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
