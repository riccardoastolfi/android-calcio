import type {
  MatchEvent,
  MatchResult,
  ShotSituation,
  TeamMatchStats,
} from "../../engine";
import {
  getClub,
  getPlayerName,
  SERIE_A_CLUB_IDS,
} from "../../local/dataset";
import {
  computeStandings,
  fixturesForMatchday,
  type LocalFixture,
  type StoredMatchResult,
} from "../../local/fixtures";
import type { LocalCareerSave } from "../../local/storage";
import ClubBadge from "./ClubBadge";
import { formatMinute } from "./helpers";

interface MatchdayTabProps {
  save: LocalCareerSave;
  fixtures: readonly LocalFixture[];
  totalMatchdays: number;
  isSimulating: boolean;
  lastSimulation: { matchday: number; detail: MatchResult | null } | null;
  onSimulate: () => void;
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
  onSimulate,
  onExitToLanding,
}: MatchdayTabProps) {
  if (save.matchday > totalMatchdays) {
    const standings = computeStandings(SERIE_A_CLUB_IDS, fixtures, save.results);
    const position = standings.findIndex((row) => row.clubId === save.clubId) + 1;
    const row = standings[position - 1];
    const club = getClub(save.clubId);
    const expiredCount = save.transferLog.filter(
      (entry) => entry.type === "expire" && entry.matchday === save.matchday,
    ).length;
    return (
      <div className="rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm dark:border-navy-600 dark:bg-navy-800">
        <p className="font-heading text-xl font-bold uppercase tracking-wide text-gray-900 dark:text-gray-100">
          Stagione conclusa
        </p>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
          {club?.documented.name ?? save.clubId}: {position}° posto con {row?.points ?? 0}{" "}
          punti.
        </p>
        {expiredCount > 0 && (
          <p className="mt-2 text-sm text-amber-700 dark:text-amber-300">
            {expiredCount} {expiredCount === 1 ? "contratto è scaduto" : "contratti sono scaduti"}: ora i
            giocatori sono svincolati. Puoi tesserarli dalla sezione Mercato.
          </p>
        )}
        <button
          type="button"
          onClick={onExitToLanding}
          className="mt-5 inline-flex items-center justify-center rounded-xl bg-primary-500 px-4 py-2.5 font-heading text-sm font-bold uppercase tracking-wide text-white shadow transition-colors hover:bg-primary-600"
        >
          Torna alle carriere
        </button>
      </div>
    );
  }

  const currentFixtures = fixturesForMatchday(fixtures, save.matchday);
  const userFixture = currentFixtures.find(
    (fixture) => fixture.homeId === save.clubId || fixture.awayId === save.clubId,
  );
  const userHomeClub = userFixture ? getClub(userFixture.homeId) : undefined;
  const userAwayClub = userFixture ? getClub(userFixture.awayId) : undefined;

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
    <div className="space-y-6">
      {userFixture && userHomeClub && userAwayClub && (
        <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-navy-600 dark:bg-navy-800">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-400">
            Prossima partita · Giornata {save.matchday} di {totalMatchdays}
          </p>
          <div className="mt-4 flex items-center justify-center gap-3 sm:gap-6">
            <div className="flex min-w-0 flex-1 flex-col items-center gap-2 text-center">
              <ClubBadge club={userHomeClub} size="lg" />
              <span className="w-full truncate font-heading text-sm font-bold uppercase tracking-wide sm:text-base">
                {userHomeClub.documented.name}
              </span>
            </div>
            <span className="font-heading text-lg font-bold text-gray-400">VS</span>
            <div className="flex min-w-0 flex-1 flex-col items-center gap-2 text-center">
              <ClubBadge club={userAwayClub} size="lg" />
              <span className="w-full truncate font-heading text-sm font-bold uppercase tracking-wide sm:text-base">
                {userAwayClub.documented.name}
              </span>
            </div>
          </div>
          <p className="mt-3 text-center text-xs text-gray-500 dark:text-gray-400">
            {userFixture.homeId === save.clubId ? "In casa" : "In trasferta"} ·{" "}
            {userHomeClub.documented.stadium}
          </p>
          <div className="mt-3 flex justify-center">
            <button
              type="button"
              onClick={onSimulate}
              disabled={isSimulating}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary-500 px-5 py-2.5 font-heading text-sm font-bold uppercase tracking-wide text-white shadow transition-colors hover:bg-primary-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSimulating ? "Simulazione in corso…" : "Simula giornata"}
            </button>
          </div>
          <p className="mt-2 text-center text-[11px] text-gray-400">
            Il motore locale simula anche le altre 9 partite della giornata.
          </p>
        </section>
      )}

      {hasLastMatchday && (
        <section className="space-y-3">
          <h3 className="font-heading text-sm font-bold uppercase tracking-wide text-gray-600 dark:text-gray-300">
            Risultati giornata {lastMatchday}
          </h3>
          <div className="grid gap-2 sm:grid-cols-2">
            {lastFixtures.map((fixture) => {
              const home = getClub(fixture.homeId);
              const away = getClub(fixture.awayId);
              if (!home || !away) return null;
              const result = save.results[fixture.id];
              const isUser =
                fixture.homeId === save.clubId || fixture.awayId === save.clubId;
              return (
                <div
                  key={fixture.id}
                  className={`rounded-xl border p-3 ${
                    isUser
                      ? "border-primary-400 bg-primary-50/70 dark:border-primary-500/50 dark:bg-primary-500/10"
                      : "border-gray-200 bg-white dark:border-navy-600 dark:bg-navy-800"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="flex min-w-0 flex-1 items-center gap-1.5">
                      <ClubBadge club={home} size="sm" />
                      <span className="truncate">{home.documented.name}</span>
                    </span>
                    <span className="shrink-0 font-bold tabular-nums text-gray-900 dark:text-gray-100">
                      {result ? `${result.homeGoals} - ${result.awayGoals}` : "—"}
                    </span>
                    <span className="flex min-w-0 flex-1 items-center justify-end gap-1.5">
                      <span className="truncate text-right">
                        {away.documented.name}
                      </span>
                      <ClubBadge club={away} size="sm" />
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {lastUserFixture && lastUserResult && lastDetail && (
            <UserMatchDetail
              save={save}
              fixture={lastUserFixture}
              result={lastUserResult}
              detail={lastDetail}
            />
          )}

          {lastUserFixture &&
            lastUserResult &&
            !lastDetail &&
            lastUserResult.scorers.length > 0 && (
              <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-navy-600 dark:bg-navy-800">
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-400">
                  Marcatori della tua partita
                </p>
                <ul className="mt-2 space-y-1 text-sm text-gray-700 dark:text-gray-200">
                  {lastUserResult.scorers.map((scorer, index) => (
                    <li key={`${scorer.minute}-${index}`} className="flex gap-2">
                      <span className="w-9 text-right font-mono text-xs text-gray-400">
                        {formatMinute(scorer.minute, scorer.extraMinute)}
                      </span>
                      <span>
                        {scorer.playerName}{" "}
                        <span className="text-gray-400">
                          ({getClub(scorer.teamId)?.documented.abbreviation ?? ""})
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
        </section>
      )}
    </div>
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
    <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-navy-600 dark:bg-navy-800">
      <p className="text-center text-xs font-semibold uppercase tracking-wide text-gray-400">
        La tua partita
      </p>
      <div className="mt-3 flex items-center justify-center gap-3 sm:gap-6">
        <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
          <span className="truncate font-heading text-sm font-bold uppercase tracking-wide sm:text-base">
            {homeClub.documented.name}
          </span>
          <ClubBadge club={homeClub} size="md" />
        </div>
        <span className="shrink-0 rounded-xl bg-gray-100 px-3 py-1.5 font-heading text-xl font-bold tabular-nums dark:bg-navy-700">
          {result.homeGoals} - {result.awayGoals}
        </span>
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <ClubBadge club={awayClub} size="md" />
          <span className="truncate font-heading text-sm font-bold uppercase tracking-wide sm:text-base">
            {awayClub.documented.name}
          </span>
        </div>
      </div>

      {importantEvents.length > 0 && (
        <ul className="mx-auto mt-5 max-w-xl space-y-1.5">
          {importantEvents.map(({ event, text }, index) => {
            const forUser = event.teamId === save.clubId;
            return (
              <li
                key={`${event.minute}-${event.extraMinute}-${index}`}
                className="flex items-start gap-2 text-sm"
              >
                <span className="w-9 shrink-0 text-right font-mono text-xs font-semibold text-gray-500 dark:text-gray-400">
                  {formatMinute(event.minute, event.extraMinute)}
                </span>
                <span
                  className={`shrink-0 rounded px-1.5 text-[10px] font-bold ${
                    forUser
                      ? "bg-primary-100 text-primary-800 dark:bg-primary-500/20 dark:text-primary-300"
                      : "bg-gray-100 text-gray-600 dark:bg-navy-700 dark:text-gray-300"
                  }`}
                >
                  {getClub(event.teamId)?.documented.abbreviation ?? ""}
                </span>
                <span className="text-gray-700 dark:text-gray-200">{text}</span>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mx-auto mt-6 max-w-xl">
        <table className="w-full text-sm">
          <tbody>
            {STAT_ROWS.map((row) => (
              <tr
                key={row.label}
                className="border-b border-gray-100 last:border-b-0 dark:border-navy-700"
              >
                <td className="w-20 py-1.5 text-right font-semibold tabular-nums text-gray-800 dark:text-gray-100">
                  {row.value(detail.stats.home)}
                </td>
                <td className="py-1.5 text-center text-xs text-gray-500 dark:text-gray-400">
                  {row.label}
                </td>
                <td className="w-20 py-1.5 text-left font-semibold tabular-nums text-gray-800 dark:text-gray-100">
                  {row.value(detail.stats.away)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
