import { useMemo, useState, type ReactNode } from "react";
import type { PlayerRecord, PositionGroup } from "../../data/schema";
import {
  getAllPlayers,
  getClub,
  getPlayer,
  getPlayerClubId,
  getSquadForClub,
  SERIE_A_CLUBS,
  sortSquadPlayers,
} from "../../local/dataset";
import { formatContractEnd, formatEuro } from "../../local/transfers";
import type { LocalCareerSave } from "../../local/storage";
import {
  estimateMarketValue,
  estimatePlayerAge,
  generateIncomingOffers,
  getContract,
  getFreeAgents,
  isContractExpiring,
  respondToIncomingOffer,
  submitContractProposal,
  submitTransferBid,
  toggleTransferList,
  userWageSpend,
  wageDemandFor,
  type BidResult,
  type ContractMode,
  type ContractProposalResult,
  type TransferLogEntry,
} from "../../local/transfers";
import ClubBadge from "./ClubBadge";
import {
  POSITION_GROUP_LABELS,
  POSITION_GROUP_ORDER,
  ROLE_LABELS,
} from "./helpers";

type MarketSection = "overview" | "squad" | "buy" | "free";

interface MarketTabProps {
  save: LocalCareerSave;
  onReplaceSave: (next: LocalCareerSave) => void;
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
  const toneClasses: Record<typeof tone, string> = {
    info: "border-gray-200 bg-gray-50 text-gray-700 dark:border-navy-600 dark:bg-navy-700/60 dark:text-gray-200",
    success:
      "border-primary-300 bg-primary-50 text-primary-800 dark:border-primary-500/40 dark:bg-primary-500/10 dark:text-primary-200",
    warning:
      "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200",
    danger:
      "border-red-300 bg-red-50 text-red-700 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-200",
  };
  return (
    <div className={`rounded-lg border px-3 py-2 text-sm ${toneClasses[tone]}`}>
      {children}
    </div>
  );
}

function ContractForm({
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
  const [wageInput, setWageInput] = useState(() =>
    String(mode === "renewal" ? currentContract.wage : demand),
  );
  const [yearsInput, setYearsInput] = useState("3");
  const [result, setResult] = useState<ContractProposalResult | null>(null);
  const accepted = result?.decision === "accepted";

  const submit = (wageValue: number) => {
    const proposal = submitContractProposal(
      save,
      player.id,
      wageValue,
      Number(yearsInput),
      mode,
      mode === "transfer" ? fee : 0,
    );
    if (proposal.decision === "accepted") {
      onReplaceSave(proposal.save);
    }
    setResult(proposal);
  };

  return (
    <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 dark:border-navy-600 dark:bg-navy-700/40">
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
          <form
            className="mt-3 flex flex-wrap items-end gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              submit(Number(wageInput));
            }}
          >
            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                Ingaggio (€/settimana)
              </span>
              <input
                type="number"
                min={500}
                step={100}
                value={wageInput}
                onChange={(event) => setWageInput(event.target.value)}
                className="w-36 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm text-gray-900 dark:border-navy-600 dark:bg-navy-800 dark:text-gray-100"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                Durata
              </span>
              <select
                value={yearsInput}
                onChange={(event) => setYearsInput(event.target.value)}
                className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm text-gray-900 dark:border-navy-600 dark:bg-navy-800 dark:text-gray-100"
              >
                {[1, 2, 3, 4, 5].map((years) => (
                  <option key={years} value={String(years)}>
                    {years} {years === 1 ? "anno" : "anni"}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="submit"
              className="rounded-lg bg-primary-500 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-white transition-colors hover:bg-primary-600"
            >
              Proponi contratto
            </button>
          </form>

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
                    setWageInput(String(suggested));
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

export default function MarketTab({ save, onReplaceSave }: MarketTabProps) {
  const [section, setSection] = useState<MarketSection>("overview");

  return (
    <div className="space-y-4">
      <div className="flex gap-1 overflow-x-auto rounded-xl border border-gray-200 bg-white p-1 dark:border-navy-600 dark:bg-navy-800">
        {SECTIONS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSection(item.id)}
            aria-current={section === item.id ? "page" : undefined}
            className={`shrink-0 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
              section === item.id
                ? "bg-primary-500 text-white shadow-sm"
                : "text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-navy-700"
            }`}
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
  const squad = getSquadForClub(save.clubId, save.playerClubs);
  const wageSpend = userWageSpend(save);
  const usagePct =
    save.wageBudget > 0 ? Math.round((wageSpend / save.wageBudget) * 100) : 0;
  const expiring = squad.filter((player) =>
    isContractExpiring(getContract(save, player.id)),
  );
  const listed = squad.filter(
    (player) => getContract(save, player.id).transferListed,
  ).length;
  const log = [...save.transferLog].reverse().slice(0, 8);
  const freeAgentCount = getFreeAgents(save).length;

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
          detail={`${listed} sul mercato · ${freeAgentCount} svincolati`}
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

      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-navy-600 dark:bg-navy-800">
        <p className="font-heading text-sm font-bold uppercase tracking-wide text-gray-600 dark:text-gray-300">
          Come funziona il mercato
        </p>
        <ul className="mt-2 space-y-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
          <li>
            Valore di mercato e ingaggio sono stime calcolate dall'età e dall'abilità
            del giocatore, con le formule del vecchio motore.
          </li>
          <li>
            Il club venditore può accettare, fare una controproposta o rifiutare
            l'offerta. Poi serve l'accordo sull'ingaggio con il giocatore.
          </li>
          <li>
            I giocatori in scadenza costano meno. Il 30/06/2027 i contratti non
            rinnovati scadono e i giocatori diventano svincolati.
          </li>
          <li>
            Metti un giocatore sul mercato: le offerte degli altri club arrivano
            giocando le giornate.
          </li>
        </ul>
      </div>

      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-navy-600 dark:bg-navy-800">
        <div className="flex items-center justify-between gap-2">
          <p className="font-heading text-sm font-bold uppercase tracking-wide text-gray-600 dark:text-gray-300">
            Ultime operazioni
          </p>
          {expiring.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate("squad")}
              className="text-xs font-semibold text-primary-600 underline dark:text-primary-400"
            >
              Rinnova i contratti in scadenza
            </button>
          )}
        </div>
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
                  {entry.playerName}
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
    <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-navy-600 dark:bg-navy-800">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">
        {label}
      </p>
      <p className="mt-1 font-heading text-lg font-bold text-gray-900 dark:text-gray-100">
        {value}
      </p>
      <p className="mt-0.5 text-[11px] text-gray-400">{detail}</p>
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
  const squad = sortSquadPlayers(getSquadForClub(save.clubId, save.playerClubs));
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
      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-navy-600 dark:bg-navy-800">
        <h3 className="font-heading text-sm font-bold uppercase tracking-wide text-gray-600 dark:text-gray-300">
          Contratti della rosa
        </h3>
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
          Rinnova i contratti in scadenza o metti sul mercato un giocatore. Le
          offerte degli altri club arrivano quando simuli una giornata.
        </p>
      </div>

      {feedback && <Banner tone="info">{feedback}</Banner>}

      <div className="space-y-2">
        {squad.map((player) => {
          const contract = getContract(save, player.id);
          const expiring = isContractExpiring(contract);
          const offers = save.offers.filter((offer) => offer.playerId === player.id);
          const renewing = renewingId === player.id;
          const age = estimatePlayerAge(player);
          return (
            <div
              key={player.id}
              className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm dark:border-navy-600 dark:bg-navy-800"
            >
              <div className="flex flex-wrap items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-semibold text-gray-900 dark:text-gray-100">
                    <span>{player.documented.name}</span>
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
                    {ROLE_LABELS[player.estimated.role]} · {age} anni · CA{" "}
                    {player.estimated.currentAbility}/20 · valore stimato{" "}
                    {formatEuro(estimateMarketValue(player))}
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
                    className="rounded-lg border border-primary-300 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-primary-700 transition-colors hover:bg-primary-50 dark:border-primary-500/50 dark:text-primary-300 dark:hover:bg-primary-500/10"
                  >
                    {renewing ? "Chiudi" : "Rinnova"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleList(player.id)}
                    className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-gray-600 transition-colors hover:border-amber-300 hover:text-amber-700 dark:border-navy-600 dark:text-gray-300 dark:hover:text-amber-300"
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
                        <span className="ml-auto flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleOffer(offer.id, true)}
                            className="rounded bg-primary-500 px-2.5 py-1 font-bold uppercase tracking-wide text-white transition-colors hover:bg-primary-600"
                          >
                            Accetta
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOffer(offer.id, false)}
                            className="rounded border border-gray-300 px-2.5 py-1 font-semibold text-gray-600 transition-colors hover:bg-gray-100 dark:border-navy-600 dark:text-gray-300 dark:hover:bg-navy-700"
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

function BuyPlayers({
  save,
  onReplaceSave,
}: {
  save: LocalCareerSave;
  onReplaceSave: (next: LocalCareerSave) => void;
}) {
  const [query, setQuery] = useState("");
  const [groupFilter, setGroupFilter] = useState<"ALL" | PositionGroup>("ALL");
  const [clubFilter, setClubFilter] = useState("ALL");
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(30);

  const players = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return getAllPlayers()
      .filter((player) => {
        const clubId = getPlayerClubId(player, save.playerClubs);
        if (clubId === null || clubId === save.clubId) return false;
        if (groupFilter !== "ALL" && player.documented.positionGroup !== groupFilter) {
          return false;
        }
        if (clubFilter !== "ALL" && clubId !== clubFilter) return false;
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
  }, [query, groupFilter, clubFilter, save.playerClubs, save.clubId]);

  const selectedPlayer = selectedPlayerId ? getPlayer(selectedPlayerId) : undefined;
  const visiblePlayers = players.slice(0, visibleCount);

  return (
    <div className="space-y-4">
      {selectedPlayer && (
        <BuyNegotiationPanel
          key={`${selectedPlayer.id}-${getPlayerClubId(selectedPlayer, save.playerClubs) ?? "free"}`}
          save={save}
          player={selectedPlayer}
          onReplaceSave={onReplaceSave}
          onClose={() => setSelectedPlayerId(null)}
        />
      )}

      <div className="grid gap-2 sm:grid-cols-3">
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
          {SERIE_A_CLUBS.filter((club) => club.id !== save.clubId).map((club) => (
            <option key={club.id} value={club.id}>
              {club.documented.name}
            </option>
          ))}
        </select>
      </div>

      <p className="text-xs text-gray-500 dark:text-gray-400">
        {players.length} giocatori trovati · Budget trasferimenti{" "}
        {formatEuro(save.transferBudget)}
      </p>

      <div className="space-y-2">
        {visiblePlayers.map((player) => {
          const clubId = getPlayerClubId(player, save.playerClubs);
          const club = clubId ? getClub(clubId) : undefined;
          const contract = getContract(save, player.id);
          const expiring = isContractExpiring(contract);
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
                    <span className="truncate">{player.documented.name}</span>
                    {expiring && (
                      <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-red-700 dark:bg-red-500/20 dark:text-red-300">
                        In scadenza
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                    {club?.documented.name ?? "—"} · {ROLE_LABELS[player.estimated.role]}{" "}
                    · {estimatePlayerAge(player)} anni · CA{" "}
                    {player.estimated.currentAbility}/20
                  </p>
                  <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                    Valore stimato {formatEuro(estimateMarketValue(player))} ·
                    scadenza {formatContractEnd(contract.contractEnd)}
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
    </div>
  );
}

function BuyNegotiationPanel({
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
  const marketValue = estimateMarketValue(player);
  const alreadySigned = sellerClubId === save.clubId;
  const [bidInput, setBidInput] = useState(String(marketValue));
  const [bidResult, setBidResult] = useState<BidResult | null>(null);
  const [agreedFee, setAgreedFee] = useState<number | null>(null);

  const submitBid = (fee: number) => {
    const result = submitTransferBid(save, player.id, fee);
    setBidResult(result);
    if (result.decision === "accepted") setAgreedFee(fee);
  };

  return (
    <div className="rounded-2xl border border-primary-300 bg-white p-4 shadow-sm dark:border-primary-500/50 dark:bg-navy-800">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-heading text-base font-bold uppercase tracking-wide text-gray-900 dark:text-gray-100">
            Trattativa per {player.documented.name}
          </p>
          <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
            {sellerClub?.documented.name ?? "—"} · {ROLE_LABELS[player.estimated.role]}{" "}
            · {estimatePlayerAge(player)} anni · CA{" "}
            {player.estimated.currentAbility}/20 · valore stimato{" "}
            {formatEuro(marketValue)} · ingaggio attuale{" "}
            {formatEuro(contract.wage)}/sett
            {isContractExpiring(contract)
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
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              submitBid(Number(bidInput));
            }}
          >
            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                Offerta per il cartellino (€)
              </span>
              <input
                type="number"
                min={0}
                step={10000}
                value={bidInput}
                onChange={(event) => setBidInput(event.target.value)}
                className="w-44 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm text-gray-900 dark:border-navy-600 dark:bg-navy-700 dark:text-gray-100"
              />
            </label>
            <button
              type="submit"
              className="rounded-lg bg-primary-500 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-white transition-colors hover:bg-primary-600"
            >
              Invia offerta
            </button>
          </form>
          <p className="text-[11px] text-gray-400">
            Budget disponibile: {formatEuro(save.transferBudget)}. Il club può
            accettare, controproporre o rifiutare.
          </p>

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
                bidResult.suggestedFee !== null && (
                  <button
                    type="button"
                    onClick={() => {
                      const suggested = bidResult.suggestedFee ?? marketValue;
                      setBidInput(String(suggested));
                      submitBid(suggested);
                    }}
                    className="rounded-lg border border-amber-400 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-amber-700 transition-colors hover:bg-amber-100 dark:text-amber-300 dark:hover:bg-amber-500/10"
                  >
                    Accetta controproposta ({formatEuro(bidResult.suggestedFee)})
                  </button>
                )}
            </div>
          )}
        </div>
      )}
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
  const selectedPlayer = selectedId ? getPlayer(selectedId) : undefined;
  const sorted = [...freeAgents].sort(
    (a, b) =>
      b.estimated.currentAbility - a.estimated.currentAbility ||
      a.documented.name.localeCompare(b.documented.name, "it"),
  );

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-navy-600 dark:bg-navy-800">
        <h3 className="font-heading text-sm font-bold uppercase tracking-wide text-gray-600 dark:text-gray-300">
          Svincolati
        </h3>
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
          Giocatori senza contratto: puoi tesserarli senza costo di cartellino.
          I contratti non rinnovati scadono il 30/06/2027 e finiscono qui.
        </p>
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
                      <span>{player.documented.name}</span>
                      <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-gray-500 dark:bg-navy-700 dark:text-gray-300">
                        Svincolato
                      </span>
                    </p>
                    <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                      {ROLE_LABELS[player.estimated.role]} ·{" "}
                      {estimatePlayerAge(player)} anni · CA{" "}
                      {player.estimated.currentAbility}/20 · valore stimato{" "}
                      {formatEuro(estimateMarketValue(player))}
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
