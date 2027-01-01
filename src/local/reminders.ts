/**
 * Contextual reminders ("Cosa fare adesso") for the local career.
 * Pure functions: read the save and list the next useful actions.
 */
import { hasPressThisMatchday, scoutStatus } from "./careerExtras";
import { CUP_LABELS, getPendingUserCupMatch } from "./cups";
import {
  getSquadForClub,
  sanitizeLineupForClub,
} from "./dataset";
import { formatSeasonLabel, normalizeSeason } from "./fixtures";
import {
  canChooseRitiro,
  friendliesOfSeason,
  isPreSeason,
  isSaveFired,
  MAX_FRIENDLIES,
} from "./clubLife";
import type { LocalCareerSave } from "./storage";
import { getContract, isContractExpiringInSave } from "./transfers";

export type ReminderTab =
  | "matchday"
  | "squad"
  | "tactics"
  | "market"
  | "cups"
  | "standings"
  | "club"
  | "career";

export type ReminderMarketSection = "overview" | "squad" | "buy" | "free";

export interface CareerReminder {
  id: string;
  title: string;
  detail: string;
  actionLabel: string;
  tab: ReminderTab;
  marketSection?: ReminderMarketSection;
  tone: "warning" | "info" | "success";
}

function lineupsDiffer(
  current: Readonly<Record<string, string>>,
  usable: Readonly<Record<string, string>>,
): boolean {
  const currentKeys = Object.keys(current);
  const usableKeys = Object.keys(usable);
  if (currentKeys.length !== usableKeys.length) return true;
  return usableKeys.some((slotId) => usable[slotId] !== current[slotId]);
}

/** Next useful actions of a career, most urgent first. */
export function computeReminders(
  save: LocalCareerSave,
  params: { totalMatchdays: number },
): CareerReminder[] {
  const season = normalizeSeason(save.season);
  const seasonOver = save.matchday > params.totalMatchdays;
  const reminders: CareerReminder[] = [];

  if (!seasonOver && isPreSeason(save)) {
    if (canChooseRitiro(save)) {
      reminders.push({
        id: "ritiro",
        title: "Ritiro estivo",
        detail:
          "Scegli dove preparare la stagione: il ritiro dà morale a tutta la squadra.",
        actionLabel: "Scegli il ritiro",
        tab: "club",
        tone: "info",
      });
    } else if (friendliesOfSeason(save).length < MAX_FRIENDLIES) {
      reminders.push({
        id: "friendlies",
        title: "Amichevoli di preparazione",
        detail: `Hai giocato ${friendliesOfSeason(save).length} amichevoli su ${MAX_FRIENDLIES}: puoi giocare le altre prima del campionato.`,
        actionLabel: "Vai alle amichevoli",
        tab: "club",
        tone: "info",
      });
    }
  }

  if (isSaveFired(save)) {
    reminders.push({
      id: "fired",
      title: "Sei stato esonerato",
      detail:
        "La società ha chiuso il rapporto: puoi tornare alle carriere e iniziarne una nuova.",
      actionLabel: "Torna alle carriere",
      tab: "matchday",
      tone: "warning",
    });
  } else if (seasonOver) {
    reminders.push({
      id: "season-end",
      title: "Stagione conclusa",
      detail: `La stagione ${formatSeasonLabel(season)} è finita. Apri la Partita e inizia la nuova stagione quando vuoi.`,
      actionLabel: "Vai alla Partita",
      tab: "matchday",
      tone: "success",
    });
  } else {
    if (!hasPressThisMatchday(save)) {
      reminders.push({
        id: "press",
        title: "Conferenza stampa",
        detail:
          "Rispondi alle domande dei giornalisti: la risposta cambia il morale della squadra.",
        actionLabel: "Rispondi",
        tab: "matchday",
        tone: "warning",
      });
    }
    const lineup = save.lineup ?? {};
    const usable = sanitizeLineupForClub({
      clubId: save.clubId,
      formation: save.tactics.formation,
      lineup,
      playerClubs: save.playerClubs,
      discipline: save.discipline,
      playerDevelopment: save.playerDevelopment,
      injuries: save.injuries,
    });
    if (lineupsDiffer(lineup, usable)) {
      reminders.push({
        id: "lineup",
        title: "Formazione da sistemare",
        detail:
          "Nell'undici titolare ci sono giocatori squalificati, infortunati o non più in rosa.",
        actionLabel: "Sistema la formazione",
        tab: "tactics",
        tone: "warning",
      });
    }
    const pendingCup = getPendingUserCupMatch(save);
    if (pendingCup) {
      reminders.push({
        id: "cup",
        title: "Turno di coppa da giocare",
        detail: `${CUP_LABELS[pendingCup.competition] ?? pendingCup.competition} · ${pendingCup.roundLabel}: la partita è in attesa.`,
        actionLabel: "Vai alle Coppe",
        tab: "cups",
        tone: "warning",
      });
    }
  }

  if (!seasonOver) {
    const squad = getSquadForClub(
      save.clubId,
      save.playerClubs,
      save.playerDevelopment,
    );
    const expiring = squad.filter((player) =>
      isContractExpiringInSave(save, getContract(save, player.id)),
    ).length;
    if (expiring > 0) {
      reminders.push({
        id: "renew",
        title: `Contratti in scadenza (${expiring})`,
        detail:
          "I contratti non rinnovati scadono il 30 giugno: rinnova o metti sul mercato i giocatori.",
        actionLabel: "Apri i rinnovi",
        tab: "market",
        marketSection: "squad",
        tone: "info",
      });
    }
  }

  const offers = save.offers ?? [];
  if (offers.length > 0) {
    reminders.push({
      id: "offers",
      title: `Offerte in arrivo (${offers.length})`,
      detail:
        "Altri club hanno fatto un'offerta per un tuo giocatore: accetta o rifiuta.",
      actionLabel: "Valuta le offerte",
      tab: "market",
      marketSection: "squad",
      tone: "warning",
    });
  }

  if ((save.managerOffers?.length ?? 0) > 0) {
    reminders.push({
      id: "job-offers",
      title: "Offerte di lavoro",
      detail: "Hai ricevuto proposte da altri club: le trovi nella scheda Carriera.",
      actionLabel: "Vai a Carriera",
      tab: "career",
      tone: "success",
    });
  }

  const readyScouts = Object.keys(save.scouted ?? {}).filter(
    (playerId) => scoutStatus(save, playerId).state === "ready",
  ).length;
  if (readyScouts > 0) {
    reminders.push({
      id: "scout",
      title: `Relazioni osservatori pronte (${readyScouts})`,
      detail:
        "Nella sezione Acquisti del Mercato il potenziale dei giocatori osservati è ora visibile.",
      actionLabel: "Apri gli Acquisti",
      tab: "market",
      marketSection: "buy",
      tone: "info",
    });
  }

  if (!seasonOver && reminders.length === 0) {
    reminders.push({
      id: "play",
      title: "Tutto pronto",
      detail: `Giornata ${save.matchday} di ${params.totalMatchdays}: scegli come giocare la partita (arcade, telecronaca o simulazione).`,
      actionLabel: "Vai alla Partita",
      tab: "matchday",
      tone: "info",
    });
  }

  return reminders;
}
