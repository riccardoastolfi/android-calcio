import { useMemo, useState, type ReactNode } from "react";
import {
  getMarketLeague,
  marketGroupForLeague,
  type MarketGroup,
} from "../../data/market-2026-27/marketData";
import type { PlayerRecord, PositionGroup } from "../../data/schema";
import {
  applyPlayerDevelopment,
  getAllClubs,
  getAllPlayers,
  getClub,
  getPlayer,
  getPlayerClubId,
  getSquadForClub,
  sortSquadPlayers,
} from "../../local/dataset";
import { seasonEndDate } from "../../local/fixtures";
import { formatContractEnd, formatEuro } from "../../local/transfers";
import type { LocalCareerSave } from "../../local/storage";
import {
  activeNegotiation,
  ageForSave,
  bidCredibility,
  estimatePlayerPotential,
  generateIncomingOffers,
  getContract,
  getFreeAgents,
  isContractExpiringInSave,
  isNegotiationBlocked,
  marketValueForSave,
  negotiationAskFee,
  requestLoan,
  respondToIncomingOffer,
  submitContractProposal,
  submitSwapOffer,
  submitTransferBid,
  toggleTransferList,
  userWageSpend,
  wageDemandFor,
  type BidResult,
  type ContractMode,
  type ContractProposalResult,
  type TransferLogEntry,
} from "../../local/transfers";
import { recommendedTransfers } from "../../local/marketAdvice";
import { isRetiredPlayer } from "../../local/generations";
import {
  SCOUT_COST,
  scoutStatus,
  sendScout,
} from "../../local/careerExtras";
import ClubBadge from "./ClubBadge";
import { PlayerLink } from "./PlayerLink";
import {
  POSITION_GROUP_LABELS,
  POSITION_GROUP_ORDER,
  ROLE_LABELS,
} from "./helpers";

export type MarketSection = "overview" | "squad" | "buy" | "free";

interface MarketTabProps {
  save: LocalCareerSave;
  onReplaceSave: (next: LocalCareerSave) => void;
  /** Controlled section (used by the reminders popup to jump to a panel). */
  section?: MarketSection;
  onSectionChange?: (section: MarketSection) => void;
}

const SECTIONS: readonly { id: MarketSection; label: string }[] = [
  { id: "overview", label: "Panoramica" },
  { id: "squad", label: "Rosa e rinnovi" },
  { id: "buy", label: "Acquisti" },
  { id: "free", label: "Svincolati" },
];

const LOG_TYPE_LABELS: Record<TransferLogEntry["type"], string> = {
  buy: "Acquisto",
  sell: "Cessione",
  renew: "Rinnovo",
  expire: "Scadenza",
  "free-agent": "Tesseramento",
  loan: "Prestito",
  swap: "Scambio",
};

function clubName(clubId: string | null): string {
  if (!clubId) return "—";
  return getClub(clubId)?.documented.name ?? clubId;
}

function describeLog(entry: TransferLogEntry): string {
  switch (entry.type) {
    case "buy":
      return `Acquisto dal ${clubName(entry.otherClubId)} per ${formatEuro(entry.fee)} · ${formatEuro(entry.wage)}/sett · fino al ${formatContractEnd(entry.contractEnd)}`;
    case "sell":
      return `Cessione al ${clubName(entry.otherClubId)} per ${formatEuro(entry.fee)}`;
    case "renew":
      return `Rinnovo a ${formatEuro(entry.wage)}/sett · fino al ${formatContractEnd(entry.contractEnd)}`;
    case "loan":
      return `Prestito dal ${clubName(entry.otherClubId)} · ${formatEuro(entry.wage)}/sett · fino al ${formatContractEnd(entry.contractEnd)}`;
    case "swap":
      return `Scambio con il ${clubName(entry.otherClubId)}${entry.fee > 0 ? ` · conguaglio ${formatEuro(entry.fee)}` : ""}`;
    case "expire":
      return `Contratto scaduto il ${formatContractEnd(entry.contractEnd)}: ora è svincolato`;
    case "free-agent":
      return `Tesserato a ${formatEuro(entry.wage)}/sett · fino al ${formatContractEnd(entry.contractEnd)}`;
  }
}

function Banner({
  tone,
  children,
}: {
  tone: "info" | "success" | "warning" | "danger";
  children: ReactNode;
}) {
  return <div className={`cm-banner cm-banner-${tone}`}>{children}</div>;
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Round a slider range to a clean step size (10k, 25k, 50k, ...). */
function niceStep(range: number, targetSteps: number, minStep: number): number {
  const raw = Math.max(range / targetSteps, minStep);
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  for (const multiplier of [1, 2, 2.5, 5, 10]) {
    const step = multiplier * magnitude;
    if (step >= raw) return step;
  }
  return 10 * magnitude;
}

function snapToStep(value: number, min: number, max: number, step: number): number {
  const snapped = Math.round((value - min) / step) * step + min;
  return clampNumber(snapped, min, max);
}

function RangeControl({
  label,
  value,
  min,
  max,
  step,
  onChange,
  formatValue,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  formatValue: (value: number) => string;
}) {
  const setValue = (next: number) => onChange(snapToStep(next, min, max, step));
  const buttonClass =
    "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-white text-lg font-bold text-gray-700 transition-colors hover:bg-gray-100 active:scale-95 dark:border-navy-600 dark:bg-navy-700 dark:text-gray-200 dark:hover:bg-navy-600";
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
          {label}
        </span>
        <span className="font-heading text-base font-bold text-gray-900 dark:text-gray-100">
          {formatValue(value)}
        </span>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <button
          type="button"
          aria-label={`Diminuisci ${label}`}
          onClick={() => setValue(value - step)}
          disabled={value <= min}
          className={`${buttonClass} disabled:opacity-40`}
        >
          −
        </button>
        <input
          type="range"
          aria-label={label}
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(event) => setValue(Number(event.target.value))}
          className="h-2 min-w-0 flex-1 cursor-pointer accent-primary-500"
        />
        <button
          type="button"
          aria-label={`Aumenta ${label}`}
          onClick={() => setValue(value + step)}
          disabled={value >= max}
          className={`${buttonClass} disabled:opacity-40`}
        >
          +
        </button>
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-gray-400">
        <span>{formatValue(min)}</span>
        <span>{formatValue(max)}</span>
      </div>
    </div>
  );
}

export function ContractForm({
  save,
  player,
  mode,
  fee = 0,
  onReplaceSave,
  onClose,
}: {
  save: LocalCareerSave;
  player: PlayerRecord;
  mode: ContractMode;
  fee?: number;
  onReplaceSave: (next: LocalCareerSave) => void;
  onClose: () => void;
}) {
  const currentContract = getContract(save, player.id);
  const demand = wageDemandFor(save, player, mode);
  const startingWage = mode === "renewal" ? currentContract.wage : demand;
  const wageMin = 500;
  const wageCeiling = Math.max(
    1000,
    Math.ceil((Math.max(demand, startingWage) * 1.6) / 100) * 100,
  );
  const wageStep = niceStep(wageCeiling - wageMin, 150, 100);
  const wageMax =
    wageMin + Math.ceil((wageCeiling - wageMin) / wageStep) * wageStep;
  const [wage, setWage] = useState(() =>
    snapToStep(startingWage, wageMin, wageMax, wageStep),
  );
  const [years, setYears] = useState(3);
  const [result, setResult] = useState<ContractProposalResult | null>(null);
  const accepted = result?.decision === "accepted";
  const wageRatio = demand > 0 ? wage / demand : 1;
  const wageTone =
    wageRatio < 0.75
      ? "text-red-600 dark:text-red-300"
      : wageRatio < 1
        ? "text-amber-700 dark:text-amber-300"
        : "text-primary-700 dark:text-primary-300";
  const wageHint =
    wageRatio < 0.75
      ? `${player.documented.name} rifiuterebbe: l'agente chiede ${formatEuro(demand)} a settimana.`
      : wageRatio < 1
        ? `Sotto la richiesta di ${formatEuro(demand)} a settimana: il giocatore può chiedere di più.`
        : `In linea con la richiesta di ${formatEuro(demand)} a settimana.`;

  const submit = (wageValue: number) => {
    const proposal = submitContractProposal(
      save,
      player.id,
      wageValue,
      years,
      mode,
      mode === "transfer" ? fee : 0,
    );
    if (proposal.decision === "accepted") {
      onReplaceSave(proposal.save);
    }
    setResult(proposal);
  };

  return (
    <div className="cm-subpanel">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">
            {mode === "renewal"
              ? `Rinnovo di ${player.documented.name}`
              : `Ingaggio di ${player.documented.name}`}
          </p>
          <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
            {mode === "renewal"
              ? `Ingaggio attuale: ${formatEuro(currentContract.wage)}/sett · contratto al ${formatContractEnd(currentContract.contractEnd)}`
              : mode === "transfer"
                ? `Accordo sul cartellino: ${formatEuro(fee)}`
                : "Giocatore svincolato: nessun costo di cartellino"}
          </p>
          <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
            Richiesta del giocatore: {formatEuro(demand)} a settimana
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="text-xs font-semibold text-gray-500 underline hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
        >
          Chiudi
        </button>
      </div>

      {accepted && result ? (
        <div className="mt-3 space-y-2">
          <Banner tone="success">{result.message}</Banner>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-primary-500 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-white transition-colors hover:bg-primary-600"
          >
            Fine trattativa
          </button>
        </div>
      ) : (
        <>
          <div className="mt-4 space-y-3">
            <RangeControl
              label="Ingaggio settimanale"
              value={wage}
              min={wageMin}
              max={wageMax}
              step={wageStep}
              onChange={setWage}
              formatValue={(value) => `${formatEuro(value)}/sett`}
            />
            <p className={`text-[11px] font-medium ${wageTone}`}>{wageHint}</p>

            <div>
              <span className="block text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                Durata del contratto
              </span>
              <div className="mt-1 flex gap-1.5">
                {[1, 2, 3, 4, 5].map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={years === option}
                    onClick={() => setYears(option)}
                    className={`h-9 min-w-9 flex-1 rounded-lg border px-2 text-sm font-bold transition-colors ${
                      years === option
                        ? "border-primary-500 bg-primary-500 text-white"
                        : "border-gray-200 bg-white text-gray-600 hover:bg-gray-100 dark:border-navy-600 dark:bg-navy-800 dark:text-gray-300 dark:hover:bg-navy-700"
                    }`}
                  >
                    {option} {option === 1 ? "anno" : "anni"}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => submit(wage)}
                className="rounded-lg bg-primary-500 px-3 py-2 text-xs font-bold uppercase tracking-wide text-white transition-colors hover:bg-primary-600"
              >
                Proponi contratto
              </button>
              <button
                type="button"
                onClick={() => {
                  setWage(snapToStep(demand, wageMin, wageMax, wageStep));
                  submit(demand);
                }}
                className="cm-btn cm-btn-gold cm-btn-sm"
              >
                Offri la richiesta ({formatEuro(demand)})
              </button>
              {(() => {
                const low = Math.ceil((demand * 0.94) / 100) * 100;
                if (low >= demand || low < demand * 0.93) return null;
                return (
                  <button
                    type="button"
                    onClick={() => {
                      setWage(snapToStep(low, wageMin, wageMax, wageStep));
                      submit(low);
                    }}
                    className="cm-btn cm-btn-sm"
                    title="L'agente può accettare di chiudere senza rilanciare"
                  >
                    Prova −7% ({formatEuro(low)})
                  </button>
                );
              })()}
            </div>
          </div>

          {result && (
            <div className="mt-3 space-y-2">
              <Banner
                tone={
                  result.decision === "counter"
                    ? "warning"
                    : result.decision === "blocked"
                      ? "danger"
                      : "danger"
                }
              >
                {result.message}
              </Banner>
              {result.decision === "counter" && result.suggestedWage !== null && (
                <button
                  type="button"
                  onClick={() => {
                    const suggested = result.suggestedWage ?? demand;
                    setWage(
                      snapToStep(suggested, wageMin, wageMax, wageStep),
                    );
                    submit(suggested);
                  }}
                  className="rounded-lg border border-amber-400 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-amber-700 transition-colors hover:bg-amber-100 dark:text-amber-300 dark:hover:bg-amber-500/10"
                >
                  Accetta richiesta ({formatEuro(result.suggestedWage)}/sett)
                </button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function MarketTab({
  save,
  onReplaceSave,
  section: controlledSection,
  onSectionChange,
}: MarketTabProps) {
  const [ownSection, setOwnSection] = useState<MarketSection>("overview");
  const section = controlledSection ?? ownSection;
  const setSection = (next: MarketSection) => {
    setOwnSection(next);
    onSectionChange?.(next);
  };

  return (
    <div className="space-y-4">
      <div className="cm-subtabs">
        {SECTIONS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSection(item.id)}
            aria-current={section === item.id ? "page" : undefined}
            className={`cm-subtab${section === item.id ? " is-active" : ""}`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {section === "overview" && <MarketOverview save={save} onNavigate={setSection} />}
      {section === "squad" && <SquadContracts save={save} onReplaceSave={onReplaceSave} />}
      {section === "buy" && <BuyPlayers save={save} onReplaceSave={onReplaceSave} />}
      {section === "free" && <FreeAgents save={save} onReplaceSave={onReplaceSave} />}
    </div>
  );
}

function MarketOverview({
  save,
  onNavigate,
}: {
  save: LocalCareerSave;
  onNavigate: (section: MarketSection) => void;
}) {
  const squad = getSquadForClub(
    save.clubId,
    save.playerClubs,
    save.playerDevelopment,
  );
  const wageSpend = userWageSpend(save);
  const usagePct =
    save.wageBudget > 0 ? Math.round((wageSpend / save.wageBudget) * 100) : 0;
  const expiring = squad.filter((player) =>
    isContractExpiringInSave(save, getContract(save, player.id)),
  );
  const listed = squad.filter(
    (player) => getContract(save, player.id).transferListed,
  ).length;
  const log = [...save.transferLog].reverse().slice(0, 8);
  const news = [...(save.marketNews ?? [])].reverse().slice(0, 8);
  const freeAgentCount = getFreeAgents(save).length;
  const offersCount = save.offers.length;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryCard
          label="Budget trasferimenti"
          value={formatEuro(save.transferBudget)}
          detail="Disponibile per gli acquisti"
        />
        <SummaryCard
          label="Monte ingaggi"
          value={`${formatEuro(wageSpend)} / ${formatEuro(save.wageBudget)}`}
          detail={`${usagePct}% del budget settimanale`}
        />
        <SummaryCard
          label="Rosa"
          value={`${squad.length} giocatori`}
          detail={`${listed} sul mercato · ${offersCount} offerte · ${freeAgentCount} svincolati`}
        />
        <SummaryCard
          label="Contratti in scadenza"
          value={`${expiring.length}`}
          detail="Scadono il 30/06/2027"
        />
      </div>

      {usagePct > 100 && (
        <Banner tone="danger">
          Il monte ingaggi supera il budget settimanale: i rinnovi e gli acquisti
          che aumentano la spesa verranno bloccati.
        </Banner>
      )}

      <div className="cm-panel">
        <div className="cm-panel-head">Come funziona il mercato</div>
        <div className="cm-panel-body">
        <ul className="space-y-1 text-xs leading-relaxed" style={{ color: "#e3eed2", margin: 0, paddingLeft: 18 }}>
          <li>
            Il valore di mercato cresce molto con l'abilità: i giocatori forti e
            giovani costano tanto, i veterani costano meno.
          </li>
          <li>
            Il valore di mercato segue anche il rendimento: chi segna e gioca bene
            si rivaluta, chi delude si svaluta. Controlla le frecce accanto al valore.
          </li>
          <li>
            La trattativa è un vero duello: il club venditore ha pazienza, può
            abbassare la richiesta se ti avvicini, alzarla se arriva un altro club
            e chiudere tutto se lo irriti. Ogni offerta consuma pazienza.
          </li>
          <li>
            Se l'offerta è credibile il club contropropone: puoi accettare, rilanciare
            a metà o offrire subito la richiesta. Poi serve l'accordo sull'ingaggio
            con il giocatore: l'agente può accettare un piccolo sconto.
          </li>
          <li>
            I giocatori in scadenza costano meno. Il 30/06/2027 i contratti non
            rinnovati scadono e i giocatori diventano svincolati.
          </li>
          <li>
            Puoi comprare anche da Serie B, Serie C e dai principali campionati
            esteri (Premier League, La Liga, Bundesliga, Ligue 1, Eredivisie,
            Primeira Liga). Usa i filtri di valore e età o la vista Consigliati.
          </li>
          <li>
            Metti un giocatore sul mercato: le offerte degli altri club arrivano
            giocando le giornate. A volte un club offre anche per un tuo big che
            non è sul mercato: valuta se incassare.
          </li>
        </ul>
        </div>
      </div>

      <div className="cm-panel">
        <div className="cm-panel-head">
          Voci di mercato
          <small>Affari delle altre squadre</small>
        </div>
        <div className="cm-panel-body">
          {news.length === 0 ? (
            <p className="cm-note" style={{ margin: 0 }}>
              Nessuna voce per ora. Le altre squadre si muovono sul mercato a fine
              stagione.
            </p>
          ) : (
            <ul
              style={{ margin: 0, padding: 0, listStyle: "none" }}
              className="space-y-1"
            >
              {news.map((entry) => (
                <li key={entry.id} style={{ fontSize: 12 }}>
                  <span
                    className="cm-chip"
                    style={{ marginRight: 6 }}
                  >
                    {entry.kind === "free-agent" ? "Svincolato" : "Trasferimento"}
                  </span>
                  {entry.text}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="cm-panel">
        <div className="cm-panel-head">
          Ultime operazioni
          {expiring.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate("squad")}
              className="cm-btn cm-btn-sm"
            >
              Rinnova i contratti in scadenza
            </button>
          )}
        </div>
        <div className="cm-panel-body">
        {log.length === 0 ? (
          <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
            Nessuna operazione conclusa.
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-gray-100 text-sm dark:divide-navy-700">
            {log.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-center gap-2 py-2">
                <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-gray-500 dark:bg-navy-700 dark:text-gray-300">
                  {LOG_TYPE_LABELS[entry.type]}
                </span>
                <span className="font-semibold text-gray-800 dark:text-gray-100">
                  <PlayerLink playerId={entry.playerId}>
                    {entry.playerName}
                  </PlayerLink>
                </span>
                <span className="text-xs text-gray-500 dark:text-gray-400">
                  {describeLog(entry)}
                </span>
              </li>
            ))}
          </ul>
        )}
        </div>
      </div>
    </div>
  );
}

function SummaryCard({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <div className="cm-statcard">
      <p className="cm-stat-label">{label}</p>
      <p className="cm-stat-value">{value}</p>
      <p className="cm-stat-detail">{detail}</p>
    </div>
  );
}

function SquadContracts({
  save,
  onReplaceSave,
}: {
  save: LocalCareerSave;
  onReplaceSave: (next: LocalCareerSave) => void;
}) {
  const squad = sortSquadPlayers(
    getSquadForClub(save.clubId, save.playerClubs, save.playerDevelopment),
  );
  const [renewingId, setRenewingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleToggleList = (playerId: string) => {
    const player = getPlayer(playerId);
    const toggled = toggleTransferList(save, playerId);
    const next = generateIncomingOffers(toggled);
    onReplaceSave(next);
    const listed = next.contracts[playerId]?.transferListed ?? false;
    setFeedback(
      listed
        ? `${player?.documented.name ?? "Giocatore"} messo sul mercato.`
        : `${player?.documented.name ?? "Giocatore"} ritirato dal mercato.`,
    );
  };

  const handleOffer = (offerId: string, accept: boolean) => {
    const response = respondToIncomingOffer(save, offerId, accept);
    if (response.decision !== "blocked") {
      onReplaceSave(response.save);
    }
    setFeedback(response.message);
  };

  return (
    <div className="space-y-3">
      <div className="cm-panel">
        <div className="cm-panel-head">Contratti della rosa</div>
        <div className="cm-panel-body">
          <p className="cm-note" style={{ margin: 0 }}>
            Rinnova i contratti in scadenza o metti sul mercato un giocatore. Ogni
            giornata gli altri club possono inviare offerte, anche non richieste,
            per i tuoi giocatori più forti.
          </p>
        </div>
      </div>

      {feedback && <Banner tone="info">{feedback}</Banner>}

      <div className="space-y-2">
        {squad.map((player) => {
          const contract = getContract(save, player.id);
          const expiring = isContractExpiringInSave(save, contract);
          const offers = save.offers.filter((offer) => offer.playerId === player.id);
          const renewing = renewingId === player.id;
          const age = player.documented.birthDate
            ? `${ageForSave(save, player)} anni`
            : "età n.d.";
          return (
            <div
              key={player.id}
              className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm dark:border-navy-600 dark:bg-navy-800"
            >
              <div className="flex flex-wrap items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-semibold text-gray-900 dark:text-gray-100">
                    <PlayerLink playerId={player.id}>
                      {player.documented.name}
                    </PlayerLink>
                    {contract.transferListed && (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                        Sul mercato
                      </span>
                    )}
                    {expiring && (
                      <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-red-700 dark:bg-red-500/20 dark:text-red-300">
                        In scadenza
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                    {ROLE_LABELS[player.estimated.role]} · {age} · CA{" "}
                    {player.estimated.currentAbility.toFixed(1)}/20 · valore stimato{" "}
                    {formatEuro(marketValueForSave(save, player))}
                  </p>
                  <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                    Ingaggio {formatEuro(contract.wage)}/sett · scadenza{" "}
                    {formatContractEnd(contract.contractEnd)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setRenewingId(renewing ? null : player.id)}
                    className="cm-btn cm-btn-sm"
                  >
                    {renewing ? "Chiudi" : "Rinnova"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleList(player.id)}
                    className="cm-btn cm-btn-sm"
                  >
                    {contract.transferListed ? "Ritira" : "Metti sul mercato"}
                  </button>
                </div>
              </div>

              {offers.length > 0 && (
                <div className="mt-3 space-y-2 border-t border-gray-100 pt-3 dark:border-navy-700">
                  {offers.map((offer) => {
                    const buyer = getClub(offer.fromClubId);
                    return (
                      <div
                        key={offer.id}
                        className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 p-2 text-xs dark:bg-amber-500/10"
                      >
                        <span className="flex items-center gap-1.5 font-semibold text-gray-800 dark:text-gray-100">
                          {buyer && <ClubBadge club={buyer} size="sm" />}
                          {buyer?.documented.name ?? offer.fromClubId}
                        </span>
                        <span className="text-gray-600 dark:text-gray-300">
                          offre <strong>{formatEuro(offer.fee)}</strong>
                        </span>
                        {offer.unsolicited && (
                          <span className="rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-purple-700 dark:bg-purple-500/20 dark:text-purple-300">
                            Non richiesta
                          </span>
                        )}
                        <span className="ml-auto flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleOffer(offer.id, true)}
                            className="cm-btn cm-btn-gold cm-btn-sm"
                          >
                            Accetta
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOffer(offer.id, false)}
                            className="cm-btn cm-btn-sm"
                          >
                            Rifiuta
                          </button>
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              {renewing && (
                <div className="mt-3 border-t border-gray-100 pt-3 dark:border-navy-700">
                  <ContractForm
                    key={`renew-${player.id}`}
                    save={save}
                    player={player}
                    mode="renewal"
                    onReplaceSave={onReplaceSave}
                    onClose={() => setRenewingId(null)}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

type CompetitionFilter = "ALL" | MarketGroup;

const COMPETITION_FILTERS: readonly { id: CompetitionFilter; label: string }[] = [
  { id: "ALL", label: "Tutte" },
  { id: "serie-a", label: "Serie A" },
  { id: "serie-b", label: "Serie B" },
  { id: "serie-c", label: "Serie C" },
  { id: "estero", label: "Estero" },
];

const VALUE_FILTERS = [
  { id: "ALL", label: "Qualsiasi valore", max: null },
  { id: "1", label: "Fino a 1M", max: 1_000_000 },
  { id: "5", label: "Fino a 5M", max: 5_000_000 },
  { id: "15", label: "Fino a 15M", max: 15_000_000 },
  { id: "40", label: "Fino a 40M", max: 40_000_000 },
  { id: "100", label: "Fino a 100M", max: 100_000_000 },
] as const;
type ValueFilterId = (typeof VALUE_FILTERS)[number]["id"];

const AGE_FILTERS = [
  { id: "ALL", label: "Qualsiasi età", max: null },
  { id: "21", label: "Fino a 21 anni", max: 21 },
  { id: "25", label: "Fino a 25 anni", max: 25 },
  { id: "29", label: "Fino a 29 anni", max: 29 },
  { id: "33", label: "Fino a 33 anni", max: 33 },
] as const;
type AgeFilterId = (typeof AGE_FILTERS)[number]["id"];

function leagueDisplayName(leagueId: string): string {
  if (leagueId === "serie-a") return "Serie A";
  return getMarketLeague(leagueId)?.name ?? leagueId;
}

function BuyPlayers({
  save,
  onReplaceSave,
}: {
  save: LocalCareerSave;
  onReplaceSave: (next: LocalCareerSave) => void;
}) {
  const [view, setView] = useState<"all" | "advice">("all");
  const [query, setQuery] = useState("");
  const [competitionFilter, setCompetitionFilter] = useState<CompetitionFilter>("ALL");
  const [groupFilter, setGroupFilter] = useState<"ALL" | PositionGroup>("ALL");
  const [clubFilter, setClubFilter] = useState("ALL");
  const [valueFilter, setValueFilter] = useState<ValueFilterId>("ALL");
  const [ageFilter, setAgeFilter] = useState<AgeFilterId>("ALL");
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(30);
  const recommendations = useMemo(
    () => (view === "advice" ? recommendedTransfers(save, 6) : []),
    [view, save],
  );

  const clubGroups = useMemo(() => {
    const clubs = getAllClubs().filter((club) => {
      if (club.id === save.clubId) return false;
      if (competitionFilter === "ALL") return true;
      return marketGroupForLeague(club.documented.leagueId) === competitionFilter;
    });
    const groups = new Map<string, typeof clubs>();
    for (const club of clubs) {
      const list = groups.get(club.documented.leagueId);
      if (list) list.push(club);
      else groups.set(club.documented.leagueId, [club]);
    }
    const groupOrder = (leagueId: string): number => {
      if (leagueId === "serie-a") return 0;
      if (leagueId === "serie-b") return 1;
      if (leagueId === "serie-c") return 2;
      return 3;
    };
    return [...groups.entries()]
      .map(([leagueId, list]) => ({
        leagueId,
        label: leagueDisplayName(leagueId),
        clubs: [...list].sort((a, b) =>
          a.documented.name.localeCompare(b.documented.name, "it"),
        ),
      }))
      .sort(
        (a, b) =>
          groupOrder(a.leagueId) - groupOrder(b.leagueId) ||
          a.label.localeCompare(b.label, "it"),
      );
  }, [competitionFilter, save.clubId]);

  const players = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const maxValue = VALUE_FILTERS.find((item) => item.id === valueFilter)?.max ?? null;
    const maxAge = AGE_FILTERS.find((item) => item.id === ageFilter)?.max ?? null;
    return getAllPlayers()
      .map((player) => applyPlayerDevelopment(player, save.playerDevelopment))
      .filter((player) => {
        if (isRetiredPlayer(save, player.id)) return false;
        const clubId = getPlayerClubId(player, save.playerClubs);
        if (clubId === null || clubId === save.clubId) return false;
        const club = getClub(clubId);
        if (!club) return false;
        if (
          competitionFilter !== "ALL" &&
          marketGroupForLeague(club.documented.leagueId) !== competitionFilter
        ) {
          return false;
        }
        if (groupFilter !== "ALL" && player.documented.positionGroup !== groupFilter) {
          return false;
        }
        if (clubFilter !== "ALL" && clubId !== clubFilter) return false;
        if (maxValue !== null && marketValueForSave(save, player) > maxValue) return false;
        if (maxAge !== null && ageForSave(save, player) > maxAge) return false;
        if (
          normalized &&
          !player.documented.name.toLowerCase().includes(normalized)
        ) {
          return false;
        }
        return true;
      })
      .sort(
        (a, b) =>
          b.estimated.currentAbility - a.estimated.currentAbility ||
          a.documented.name.localeCompare(b.documented.name, "it"),
      );
  }, [
    query,
    competitionFilter,
    groupFilter,
    clubFilter,
    valueFilter,
    ageFilter,
    save,
  ]);

  const selectedBase = selectedPlayerId ? getPlayer(selectedPlayerId) : undefined;
  const selectedPlayer = selectedBase
    ? applyPlayerDevelopment(selectedBase, save.playerDevelopment)
    : undefined;
  const visiblePlayers = players.slice(0, visibleCount);

  return (
    <div className="space-y-4">
      {selectedPlayer && (
        <BuyNegotiationPanel
          key={selectedPlayer.id}
          save={save}
          player={selectedPlayer}
          onReplaceSave={onReplaceSave}
          onClose={() => setSelectedPlayerId(null)}
        />
      )}

      <div className="cm-subtabs" role="group" aria-label="Vista acquisti">
        <button
          type="button"
          onClick={() => setView("all")}
          aria-pressed={view === "all"}
          className={`cm-subtab${view === "all" ? " is-active" : ""}`}
        >
          Tutti i giocatori
        </button>
        <button
          type="button"
          onClick={() => {
            setView("advice");
            setSelectedPlayerId(null);
          }}
          aria-pressed={view === "advice"}
          className={`cm-subtab${view === "advice" ? " is-active" : ""}`}
        >
          Consigliati per te
        </button>
      </div>

      {view === "advice" ? (
        <div className="space-y-2">
          <p className="text-xs text-gray-500 dark:text-gray-400">
            I giocatori più utili per i reparti più deboli della tua formazione,
            in base a budget e monte ingaggi.
          </p>
          {recommendations.length === 0 ? (
            <p className="rounded-xl border border-gray-200 bg-white p-4 text-sm text-gray-500 dark:border-navy-600 dark:bg-navy-800 dark:text-gray-400">
              Nessun rinforzo consigliato con il budget attuale. Prova ad
              allargare i filtri, a vendere un giocatore o a rinnovare i
              contratti in scadenza.
            </p>
          ) : (
            recommendations.map((rec) => {
              const club = getClub(rec.clubId);
              const selected = selectedPlayerId === rec.player.id;
              return (
                <div
                  key={`rec-${rec.player.id}`}
                  className={`flex flex-wrap items-center gap-3 rounded-xl border p-3 shadow-sm ${
                    selected
                      ? "border-primary-400 bg-primary-50/60 dark:border-primary-500/60 dark:bg-primary-500/10"
                      : "border-gray-200 bg-white dark:border-navy-600 dark:bg-navy-800"
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    {club && <ClubBadge club={club} size="md" />}
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-gray-900 dark:text-gray-100">
                        <PlayerLink playerId={rec.player.id} className="truncate">
                          {rec.player.documented.name}
                        </PlayerLink>
                        <span className="rounded bg-primary-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-primary-700 dark:bg-primary-500/20 dark:text-primary-300">
                          Consigliato
                        </span>
                      </p>
                      <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                        {club?.documented.name ?? "—"} ·{" "}
                        {ROLE_LABELS[rec.player.estimated.role]} ·{" "}
                        {ageForSave(save, rec.player)} anni · CA {rec.ability.toFixed(1)}/20
                      </p>
                      <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{rec.reason}</p>
                      <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                        Richiesta {formatEuro(rec.fee)} · valore {formatEuro(rec.value)} ·
                        ingaggio {formatEuro(rec.wage)}/sett
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedPlayerId(selected ? null : rec.player.id)}
                    className="rounded-lg bg-primary-500 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-white transition-colors hover:bg-primary-600"
                  >
                    {selected ? "Chiudi" : "Fai offerta"}
                  </button>
                </div>
              );
            })
          )}
        </div>
      ) : (
        <>
      <div className="cm-subtabs" role="group" aria-label="Campionato">
        {COMPETITION_FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setCompetitionFilter(item.id);
              setClubFilter("ALL");
            }}
            aria-pressed={competitionFilter === item.id}
            className={`cm-subtab${competitionFilter === item.id ? " is-active" : ""}`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Cerca giocatore…"
          aria-label="Cerca giocatore"
          className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 dark:border-navy-600 dark:bg-navy-800 dark:text-gray-100"
        />
        <select
          aria-label="Filtra per reparto"
          value={groupFilter}
          onChange={(event) =>
            setGroupFilter(event.target.value as "ALL" | PositionGroup)
          }
          className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 dark:border-navy-600 dark:bg-navy-800 dark:text-gray-100"
        >
          <option value="ALL">Tutti i reparti</option>
          {POSITION_GROUP_ORDER.map((group) => (
            <option key={group} value={group}>
              {POSITION_GROUP_LABELS[group]}
            </option>
          ))}
        </select>
        <select
          aria-label="Filtra per club"
          value={clubFilter}
          onChange={(event) => setClubFilter(event.target.value)}
          className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 dark:border-navy-600 dark:bg-navy-800 dark:text-gray-100"
        >
          <option value="ALL">Tutti i club</option>
          {clubGroups.map((group) => (
            <optgroup key={group.leagueId} label={group.label}>
              {group.clubs.map((club) => (
                <option key={club.id} value={club.id}>
                  {club.documented.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <select
          aria-label="Filtra per valore massimo"
          value={valueFilter}
          onChange={(event) => setValueFilter(event.target.value as ValueFilterId)}
          className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 dark:border-navy-600 dark:bg-navy-800 dark:text-gray-100"
        >
          {VALUE_FILTERS.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
        <select
          aria-label="Filtra per età massima"
          value={ageFilter}
          onChange={(event) => setAgeFilter(event.target.value as AgeFilterId)}
          className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 dark:border-navy-600 dark:bg-navy-800 dark:text-gray-100"
        >
          {AGE_FILTERS.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </div>

      <p className="text-xs text-gray-500 dark:text-gray-400">
        {players.length} giocatori trovati ·{" "}
        {clubGroups.length === 1 ? "1 campionato" : `${clubGroups.length} campionati`} ·
        Budget trasferimenti {formatEuro(save.transferBudget)}
      </p>

      <div className="space-y-2">
        {visiblePlayers.map((player) => {
          const clubId = getPlayerClubId(player, save.playerClubs);
          const club = clubId ? getClub(clubId) : undefined;
          const contract = getContract(save, player.id);
          const expiring = isContractExpiringInSave(save, contract);
          const selected = selectedPlayerId === player.id;
          return (
            <div
              key={player.id}
              className={`flex flex-wrap items-center gap-3 rounded-xl border p-3 shadow-sm ${
                selected
                  ? "border-primary-400 bg-primary-50/60 dark:border-primary-500/60 dark:bg-primary-500/10"
                  : "border-gray-200 bg-white dark:border-navy-600 dark:bg-navy-800"
              }`}
            >
              <div className="flex min-w-0 flex-1 items-start gap-3">
                {club && <ClubBadge club={club} size="md" />}
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-gray-900 dark:text-gray-100">
                    <PlayerLink playerId={player.id} className="truncate">
                      {player.documented.name}
                    </PlayerLink>
                    {expiring && (
                      <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-red-700 dark:bg-red-500/20 dark:text-red-300">
                        In scadenza
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                    {club?.documented.name ?? "—"}
                    {club ? ` · ${leagueDisplayName(club.documented.leagueId)}` : ""} ·{" "}
                    {ROLE_LABELS[player.estimated.role]} ·{" "}
                    {player.documented.birthDate
                      ? `${ageForSave(save, player)} anni`
                      : "età n.d."}{" "}
                    · CA {player.estimated.currentAbility.toFixed(1)}/20
                  </p>
                  <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                    Valore stimato {formatEuro(marketValueForSave(save, player))} ·
                    scadenza {formatContractEnd(contract.contractEnd)}{" "}
                    {scoutStatus(save, player.id).state === "ready"
                      ? `· potenziale osservato ${estimatePlayerPotential(player, player.estimated.currentAbility).toFixed(1)}/20`
                      : scoutStatus(save, player.id).state === "pending"
                        ? "· osservatore al lavoro"
                        : ""}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPlayerId(selected ? null : player.id)}
                className="rounded-lg bg-primary-500 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-white transition-colors hover:bg-primary-600"
              >
                {selected ? "Chiudi" : "Fai offerta"}
              </button>
            </div>
          );
        })}
        {players.length === 0 && (
          <p className="rounded-xl border border-gray-200 bg-white p-4 text-sm text-gray-500 dark:border-navy-600 dark:bg-navy-800 dark:text-gray-400">
            Nessun giocatore corrisponde ai filtri.
          </p>
        )}
      </div>

      {players.length > visibleCount && (
        <button
          type="button"
          onClick={() => setVisibleCount((count) => count + 30)}
          className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-gray-600 transition-colors hover:bg-gray-50 dark:border-navy-600 dark:bg-navy-800 dark:text-gray-300 dark:hover:bg-navy-700"
        >
          Mostra altri 30
        </button>
      )}
        </>
      )}
    </div>
  );
}

export function BuyNegotiationPanel({
  save,
  player,
  onReplaceSave,
  onClose,
}: {
  save: LocalCareerSave;
  player: PlayerRecord;
  onReplaceSave: (next: LocalCareerSave) => void;
  onClose: () => void;
}) {
  const sellerClubId = getPlayerClubId(player, save.playerClubs);
  const sellerClub = sellerClubId ? getClub(sellerClubId) : undefined;
  const contract = getContract(save, player.id);
  const marketValue = marketValueForSave(save, player);
  const negotiation = activeNegotiation(save, player.id);
  const negotiationBlocked = isNegotiationBlocked(save, player.id);
  const askingFee = negotiationAskFee(save, player);
  const blockedUntilMatchday = negotiation?.blockedUntilMatchday ?? save.matchday + 2;
  const alreadySigned = sellerClubId === save.clubId;
  const budgetCap = Math.min(
    save.transferBudget,
    Math.max(Math.round(marketValue * 2.5), askingFee, 1_000_000),
  );
  const bidStep = niceStep(Math.max(budgetCap, 10_000), 200, 10_000);
  const bidMin = bidStep;
  const bidMax = Math.max(
    bidMin,
    bidMin + Math.floor((budgetCap - bidMin) / bidStep) * bidStep,
  );
  const canBid = save.transferBudget >= bidMin && budgetCap >= bidMin;
  const [bid, setBid] = useState(() =>
    canBid ? snapToStep(Math.max(marketValue, bidMin), bidMin, bidMax, bidStep) : bidMin,
  );
  const [bidResult, setBidResult] = useState<BidResult | null>(null);
  const [agreedFee, setAgreedFee] = useState<number | null>(null);
  const [marketFeedback, setMarketFeedback] = useState<{
    tone: "info" | "success" | "warning" | "danger";
    text: string;
  } | null>(null);
  const ownPlayers = useMemo(
    () =>
      sortSquadPlayers(
        getSquadForClub(save.clubId, save.playerClubs, save.playerDevelopment),
      ),
    [save.clubId, save.playerClubs, save.playerDevelopment],
  );
  const [swapOwnId, setSwapOwnId] = useState(() => ownPlayers[0]?.id ?? "");
  const scout = scoutStatus(save, player.id);
  const revealedPotential = estimatePlayerPotential(
    player,
    player.estimated.currentAbility,
  );

  const handleScout = () => {
    const result = sendScout(save, player.id);
    if (result.save !== save) onReplaceSave(result.save);
    setMarketFeedback({ tone: result.ok ? "info" : "warning", text: result.message });
  };

  const handleLoan = () => {
    const result = requestLoan(save, player.id);
    if (result.decision === "accepted") onReplaceSave(result.save);
    setMarketFeedback({
      tone: result.decision === "accepted" ? "success" : "warning",
      text: result.message,
    });
  };

  const handleSwap = () => {
    if (!swapOwnId) return;
    const result = submitSwapOffer(save, player.id, swapOwnId);
    if (result.decision === "accepted") onReplaceSave(result.save);
    setMarketFeedback({
      tone: result.decision === "accepted" ? "success" : "warning",
      text: result.message,
    });
  };
  const credibility = bidCredibility(save, player, bid);
  const credibilityTone =
    credibility.level === "low"
      ? { text: "text-red-600 dark:text-red-300", bar: "bg-red-500" }
      : credibility.level === "close"
        ? { text: "text-amber-700 dark:text-amber-300", bar: "bg-amber-500" }
        : { text: "text-primary-700 dark:text-primary-300", bar: "bg-primary-500" };

  const submitBid = (fee: number) => {
    const result = submitTransferBid(save, player.id, fee);
    setBidResult(result);
    if (result.save !== save) onReplaceSave(result.save);
    if (result.decision === "accepted") setAgreedFee(fee);
  };

  return (
    <div className="cm-panel p-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-heading text-base font-bold uppercase tracking-wide text-gray-900 dark:text-gray-100">
            Trattativa per {player.documented.name}
          </p>
          <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
            {sellerClub?.documented.name ?? "—"} · {ROLE_LABELS[player.estimated.role]}{" "}
            ·{" "}
            {player.documented.birthDate
              ? `${ageForSave(save, player)} anni`
              : "età n.d."}{" "}
            · CA {player.estimated.currentAbility.toFixed(1)}/20 · valore stimato{" "}
            {formatEuro(marketValue)} · ingaggio attuale{" "}
            {formatEuro(contract.wage)}/sett
            {isContractExpiringInSave(save, contract)
              ? " · contratto in scadenza"
              : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="shrink-0 text-xs font-semibold text-gray-500 underline hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
        >
          Chiudi
        </button>
      </div>

      <div className="mt-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-600 dark:text-gray-300">
          <span>
            Richiesta del club: <strong>{formatEuro(askingFee)}</strong>
            {negotiation && negotiation.status === "open"
              ? ` · round ${negotiation.round}`
              : ""}
          </span>
          {negotiation && negotiation.status === "open" && (
            <span
              className={
                negotiation.patience > 50
                  ? "text-primary-700 dark:text-primary-300"
                  : negotiation.patience > 25
                    ? "text-amber-700 dark:text-amber-300"
                    : "text-red-600 dark:text-red-300"
              }
              style={{ fontWeight: 700 }}
            >
              Pazienza {negotiation.patience}/100
            </span>
          )}
        </div>
        {negotiation && negotiation.status === "open" && (
          <div className="h-1.5 overflow-hidden rounded-full bg-gray-200 dark:bg-navy-700">
            <div
              className={`h-full rounded-full transition-all ${
                negotiation.patience > 50
                  ? "bg-primary-500"
                  : negotiation.patience > 25
                    ? "bg-amber-500"
                    : "bg-red-500"
              }`}
              style={{ width: `${negotiation.patience}%` }}
            />
          </div>
        )}
        {negotiationBlocked && (
          <Banner tone="danger">
            Trattativa chiusa: il club non vuole più parlare. Riprova dalla
            giornata {blockedUntilMatchday}.
          </Banner>
        )}
      </div>

      {alreadySigned && agreedFee === null ? (
        <div className="mt-3">
          <Banner tone="success">
            {player.documented.name} è già un giocatore della tua rosa.
          </Banner>
        </div>
      ) : agreedFee !== null ? (
        <div className="mt-3 space-y-3">
          <Banner tone="success">
            {sellerClub?.documented.name ?? "Il club venditore"} ha accettato{" "}
            {formatEuro(agreedFee)} per il cartellino.
          </Banner>
          <ContractForm
            key={`buy-${player.id}-${agreedFee}`}
            save={save}
            player={player}
            mode="transfer"
            fee={agreedFee}
            onReplaceSave={onReplaceSave}
            onClose={onClose}
          />
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          {canBid && !negotiationBlocked ? (
            <>
              <RangeControl
                label="Offerta per il cartellino"
                value={bid}
                min={bidMin}
                max={bidMax}
                step={bidStep}
                onChange={setBid}
                formatValue={(value) => formatEuro(value)}
              />
              <div>
                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wide">
                  <span className="text-gray-500 dark:text-gray-400">
                    Credibilità dell'offerta
                  </span>
                  <span className={credibilityTone.text}>{credibility.label}</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-gray-200 dark:bg-navy-700">
                  <div
                    className={`h-full rounded-full transition-all ${credibilityTone.bar}`}
                    style={{ width: `${credibility.percent}%` }}
                  />
                </div>
                <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">
                  {credibility.hint}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => submitBid(bid)}
                  className="rounded-lg bg-primary-500 px-3 py-2 text-xs font-bold uppercase tracking-wide text-white transition-colors hover:bg-primary-600"
                >
                  Invia offerta
                </button>
                {askingFee <= save.transferBudget && askingFee <= bidMax && (
                  <button
                    type="button"
                    onClick={() => {
                      setBid(snapToStep(askingFee, bidMin, bidMax, bidStep));
                      submitBid(askingFee);
                    }}
                    className="cm-btn cm-btn-gold cm-btn-sm"
                  >
                    Offri la richiesta ({formatEuro(askingFee)})
                  </button>
                )}
                <span className="text-[11px] text-gray-400">
                  Budget disponibile: {formatEuro(save.transferBudget)}
                </span>
              </div>
            </>
          ) : !negotiationBlocked ? (
            <Banner tone="warning">
              Budget trasferimenti esaurito: non puoi fare un'offerta per questo
              giocatore.
            </Banner>
          ) : null}

          {bidResult && (
            <div className="space-y-2">
              <Banner
                tone={
                  bidResult.decision === "accepted"
                    ? "success"
                    : bidResult.decision === "counter"
                      ? "warning"
                      : "danger"
                }
              >
                {bidResult.message}
              </Banner>
              {bidResult.decision === "counter" &&
                bidResult.suggestedFee !== null &&
                (() => {
                  const suggested = bidResult.suggestedFee;
                  const lastBid = negotiation?.lastBid ?? null;
                  const midpoint =
                    lastBid !== null && lastBid < suggested && !negotiationBlocked
                      ? snapToStep(
                          Math.round((lastBid + suggested) / 2),
                          bidMin,
                          bidMax,
                          bidStep,
                        )
                      : null;
                  return (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setBid(snapToStep(suggested, bidMin, bidMax, bidStep));
                          submitBid(suggested);
                        }}
                        className="rounded-lg border border-amber-400 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-amber-700 transition-colors hover:bg-amber-100 dark:text-amber-300 dark:hover:bg-amber-500/10"
                      >
                        Accetta controproposta ({formatEuro(suggested)})
                      </button>
                      {midpoint !== null &&
                        midpoint > lastBid! &&
                        midpoint < suggested &&
                        midpoint <= save.transferBudget && (
                          <button
                            type="button"
                            onClick={() => {
                              setBid(midpoint);
                              submitBid(midpoint);
                            }}
                            className="cm-btn cm-btn-sm"
                          >
                            Rilancia a metà ({formatEuro(midpoint)})
                          </button>
                        )}
                    </div>
                  );
                })()}
            </div>
          )}
          <div className="space-y-2 border-t border-gray-100 pt-3 dark:border-navy-700">
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
              Altre formule
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleLoan}
                className="cm-btn cm-btn-sm"
              >
                Chiedi prestito
              </button>
              <span className="text-[11px] text-gray-500 dark:text-gray-400">
                In prestito fino al 30 giugno, metà ingaggio.
              </span>
            </div>
            {ownPlayers.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Giocatore da offrire nello scambio"
                  value={swapOwnId}
                  onChange={(event) => setSwapOwnId(event.target.value)}
                  className="rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-xs text-gray-900 dark:border-navy-600 dark:bg-navy-800 dark:text-gray-100"
                >
                  {ownPlayers.map((own) => (
                    <option key={own.id} value={own.id}>
                      {own.documented.name} (CA {own.estimated.currentAbility.toFixed(1)})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleSwap}
                  className="cm-btn cm-btn-sm"
                >
                  Proponi scambio
                </button>
              </div>
            )}
            <p className="text-[11px] text-gray-500 dark:text-gray-400">
              Scambio: il tuo giocatore va al club venditore, con un conguaglio
              in denaro se vale meno dell&apos;obiettivo.
            </p>
          </div>
        </div>
      )}

      <div className="mt-3 space-y-2 border-t border-gray-100 pt-3 dark:border-navy-700">
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
          Osservatori
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {scout.state === "none" ? (
            <button type="button" onClick={handleScout} className="cm-btn cm-btn-sm">
              Invia osservatore ({formatEuro(SCOUT_COST)})
            </button>
          ) : (
            <span className="text-xs text-gray-600 dark:text-gray-300">{scout.label}</span>
          )}
        </div>
        {scout.state === "ready" && (
          <Banner tone="success">
            Potenziale osservato di {player.documented.name}:{" "}
            <strong>{revealedPotential.toFixed(1)}/20</strong>.
          </Banner>
        )}
      </div>

      {marketFeedback && <Banner tone={marketFeedback.tone}>{marketFeedback.text}</Banner>}
    </div>
  );
}

function FreeAgents({
  save,
  onReplaceSave,
}: {
  save: LocalCareerSave;
  onReplaceSave: (next: LocalCareerSave) => void;
}) {
  const freeAgents = useMemo(() => getFreeAgents(save), [save]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedBase = selectedId ? getPlayer(selectedId) : undefined;
  const selectedPlayer = selectedBase
    ? applyPlayerDevelopment(selectedBase, save.playerDevelopment)
    : undefined;
  const seasonEndLabel = formatContractEnd(seasonEndDate(save.season ?? 1));
  const sorted = [...freeAgents].sort(
    (a, b) =>
      b.estimated.currentAbility - a.estimated.currentAbility ||
      a.documented.name.localeCompare(b.documented.name, "it"),
  );

  return (
    <div className="space-y-3">
      <div className="cm-panel">
        <div className="cm-panel-head">Svincolati</div>
        <div className="cm-panel-body">
          <p className="cm-note" style={{ margin: 0 }}>
            Giocatori senza contratto: puoi tesserarli senza costo di cartellino.
            I contratti non rinnovati scadono il {seasonEndLabel} e finiscono qui.
            Ogni stagione il gioco aggiunge nuovi svincolati generati dal progetto
            (stime, non persone reali). Clicca un nome per aprirne la trattativa.
          </p>
        </div>
      </div>

      {sorted.length === 0 ? (
        <p className="rounded-xl border border-gray-200 bg-white p-4 text-sm text-gray-500 dark:border-navy-600 dark:bg-navy-800 dark:text-gray-400">
          Nessun giocatore svincolato al momento.
        </p>
      ) : (
        <div className="space-y-2">
          {sorted.map((player) => {
            const selected = selectedId === player.id;
            return (
              <div
                key={player.id}
                className={`rounded-xl border p-3 shadow-sm ${
                  selected
                    ? "border-primary-400 bg-primary-50/60 dark:border-primary-500/60 dark:bg-primary-500/10"
                    : "border-gray-200 bg-white dark:border-navy-600 dark:bg-navy-800"
                }`}
              >
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-gray-900 dark:text-gray-100">
                      <PlayerLink playerId={player.id}>
                        {player.documented.name}
                      </PlayerLink>
                      <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-gray-500 dark:bg-navy-700 dark:text-gray-300">
                        {player.id.startsWith("free:") ? "Generato" : "Svincolato"}
                      </span>
                    </p>
                    <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                      {ROLE_LABELS[player.estimated.role]} ·{" "}
                      {player.documented.birthDate
                        ? `${ageForSave(save, player)} anni`
                        : "età n.d."}{" "}
                      · CA {player.estimated.currentAbility.toFixed(1)}/20 · valore stimato{" "}
                      {formatEuro(marketValueForSave(save, player))}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedId(selected ? null : player.id)}
                    className="rounded-lg bg-primary-500 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-white transition-colors hover:bg-primary-600"
                  >
                    {selected ? "Chiudi" : "Tessera"}
                  </button>
                </div>
                {selected && (
                  <div className="mt-3 border-t border-gray-100 pt-3 dark:border-navy-700">
                    <ContractForm
                      key={`free-${player.id}`}
                      save={save}
                      player={player}
                      mode="free-agent"
                      onReplaceSave={onReplaceSave}
                      onClose={() => setSelectedId(null)}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {selectedPlayer && !freeAgents.includes(selectedPlayer) && (
        <p className="text-xs text-gray-400">
          {selectedPlayer.documented.name} non è più svincolato.
        </p>
      )}
    </div>
  );
}
