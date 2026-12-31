import { getClub } from "../../local/dataset";
import {
  customizationOf,
  customizedClub,
  type ClubCustomization,
} from "../../local/customization";
import {
  computeCareerGoals,
  moraleLabel,
  moraleOf,
} from "../../local/careerExtras";
import { CUP_LABELS } from "../../local/cups";
import { formatSeasonLabel } from "../../local/fixtures";
import { computeCareerSummary } from "../../local/history";
import {
  careerBadges,
  managerLevel,
  progressOf,
} from "../../local/gamification";
import type { LocalCareerSave } from "../../local/storage";
import { formatEuro } from "../../local/transfers";
import ClubBadge from "./ClubBadge";
import ClubCustomizationPanel from "./ClubCustomizationPanel";

interface CareerTabProps {
  save: LocalCareerSave;
  onAcceptOffer: (clubId: string) => void;
  onDeclineOffers: () => void;
  onSaveCustomization: (customization: ClubCustomization) => void;
}

export default function CareerTab({
  save,
  onAcceptOffer,
  onDeclineOffers,
  onSaveCustomization,
}: CareerTabProps) {
  const club = customizedClub(save, save.clubId) ?? getClub(save.clubId);
  const customization = customizationOf(save);
  const seasonLabel = formatSeasonLabel(save.season ?? 1);
  const goals = computeCareerGoals(save);
  const doneCount = goals.filter((goal) => goal.done).length;
  const morale = moraleOf(save);
  const offers = save.managerOffers ?? [];
  const history = save.seasonHistory ?? [];
  const summary = computeCareerSummary(history, save.clubId);
  const progress = progressOf(save);
  const level = managerLevel(progress.xp);
  const badges = careerBadges(save, progress);
  const earnedBadges = badges.filter((badge) => badge.earned).length;
  const summaryCards = [
    {
      label: "Stagioni concluse",
      value: `${summary.seasons}`,
      detail:
        summary.seasons > 0
          ? `Miglior piazzamento: ${summary.bestPosition}° posto`
          : "Prima stagione in corso",
    },
    {
      label: "Punti totali",
      value: `${summary.totalPoints}`,
      detail: `${summary.totalGoalsFor} gol fatti · ${summary.totalGoalsAgainst} subiti`,
    },
    {
      label: "Trofei",
      value: `${summary.totalTrophies}`,
      detail: `${summary.championships} scudetti · ${summary.coppaItalia} Coppa Italia · ${summary.europeanCups} coppe europee`,
    },
    {
      label: "Club allenati",
      value: `${summary.clubsCoached}`,
      detail:
        history.length > 0
          ? `Ultima stagione: ${history[history.length - 1].userPosition}° posto`
          : "Solo il club attuale",
    },
  ];

  return (
    <div className="space-y-2.5">
      <section className="cm-panel">
        <div className="cm-panel-head">
          Carriera del mister <small>Serie A {seasonLabel}</small>
        </div>
        <div className="cm-panel-body">
          <div className="cm-scout-grid">
            <div className="cm-statcard">
              <p className="cm-stat-label">Club attuale</p>
              <p className="cm-stat-value" style={{ fontSize: 15 }}>
                <span className="flex items-center gap-1.5">
                  {club && <ClubBadge club={club} size="sm" />}
                  <span className="truncate">
                    {club?.documented.name ?? save.clubId}
                  </span>
                </span>
              </p>
              <p className="cm-stat-detail">Mister {save.managerName}</p>
              <p className="cm-stat-detail">
                {club?.documented.stadium ?? customization.stadium}
                {customization.sponsor ? ` · Sponsor ${customization.sponsor}` : ""}
              </p>
            </div>
            <div className="cm-statcard">
              <p className="cm-stat-label">Morale squadra</p>
              <p className="cm-stat-value" style={{ fontSize: 15 }}>
                {morale}/100
              </p>
              <p className="cm-stat-detail">{moraleLabel(morale)}</p>
            </div>
            <div className="cm-statcard">
              <p className="cm-stat-label">Stagioni concluse</p>
              <p className="cm-stat-value" style={{ fontSize: 15 }}>
                {history.length}
              </p>
              <p className="cm-stat-detail">
                {history.length > 0
                  ? `Ultima: ${history[history.length - 1].userPosition}° posto`
                  : "Prima stagione in corso"}
              </p>
            </div>
            <div className="cm-statcard">
              <p className="cm-stat-label">Budget trasferimenti</p>
              <p className="cm-stat-value" style={{ fontSize: 15 }}>
                {formatEuro(save.transferBudget)}
              </p>
              <p className="cm-stat-detail">
                {save.objective
                  ? `Obiettivo: ${save.objective.label}`
                  : "Obiettivo non assegnato"}
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="cm-panel">
        <div className="cm-panel-head">
          Livello del mister <small>Esperienza e obiettivi</small>
        </div>
        <div className="cm-panel-body">
          <div className="flex items-center gap-3" style={{ marginBottom: 12 }}>
            <div
              aria-hidden="true"
              style={{
                width: 52,
                height: 52,
                borderRadius: "50%",
                display: "grid",
                placeItems: "center",
                background: "linear-gradient(180deg, #ffe98b, #c79a1d)",
                color: "#2b2003",
                fontWeight: 900,
                fontSize: 20,
                border: "2px solid #6f550b",
                flex: "0 0 auto",
              }}
            >
              {level.level}
            </div>
            <div style={{ flex: 1, minWidth: 160 }}>
              <strong style={{ display: "block", fontSize: 15 }}>{level.title}</strong>
              <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={level.xpForNextLevel}
                aria-valuenow={level.xpIntoLevel}
                aria-label="Esperienza verso il prossimo livello"
                style={{
                  height: 10,
                  borderRadius: 999,
                  background: "rgba(0, 0, 0, 0.35)",
                  border: "1px solid #4d6b23",
                  overflow: "hidden",
                  margin: "4px 0",
                }}
              >
                <div
                  style={{
                    width: `${Math.round(level.progress * 100)}%`,
                    height: "100%",
                    background: "linear-gradient(90deg, #b9e36a, #ffe36a)",
                  }}
                />
              </div>
              <p className="cm-note" style={{ margin: 0 }}>
                Livello {level.level} · {level.xpIntoLevel}/{level.xpForNextLevel} XP ·{" "}
                {progress.xp} XP totali
              </p>
            </div>
          </div>
          <p className="cm-stat-label" style={{ marginBottom: 6 }}>
            Obiettivi sbloccati {earnedBadges}/{badges.length}
          </p>
          <div className="cm-scout-grid">
            {badges.map((badge) => (
              <div
                key={badge.id}
                className="cm-statcard"
                title={badge.description}
                style={badge.earned ? undefined : { opacity: 0.45 }}
              >
                <p
                  className="cm-stat-label"
                  style={{ display: "flex", alignItems: "center", gap: 6 }}
                >
                  <span aria-hidden="true" style={{ fontSize: 18 }}>
                    {badge.icon}
                  </span>{" "}
                  {badge.title}
                </p>
                <p className="cm-stat-detail">{badge.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="cm-panel">
        <div className="cm-panel-head">
          Personalizza club <small>Maglia, sponsor e stadio</small>
        </div>
        <div className="cm-panel-body">
          <ClubCustomizationPanel
            key={`${save.id}-${save.clubId}`}
            club={club}
            customization={customization}
            onSave={onSaveCustomization}
          />
        </div>
      </section>

      <section className="cm-panel">
        <div className="cm-panel-head">
          Bacheca del mister <small>Trofei e numeri di carriera</small>
        </div>
        <div className="cm-panel-body">
          <div className="cm-scout-grid">
            {summaryCards.map((card) => (
              <div key={card.label} className="cm-statcard">
                <p className="cm-stat-label">{card.label}</p>
                <p className="cm-stat-value" style={{ fontSize: 15 }}>
                  {card.value}
                </p>
                <p className="cm-stat-detail">{card.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {offers.length > 0 && (
        <section className="cm-panel">
          <div className="cm-panel-head">
            Offerte di lavoro <small>{offers.length}</small>
          </div>
          <div className="cm-panel-body space-y-2">
            <p style={{ margin: 0, fontSize: 13 }}>
              Dopo una stagione sopra le attese, altri club ti vogliono in
              panchina. Accettare cambia squadra dalla prossima stagione.
            </p>
            {offers.map((offer) => {
              const offerClub = getClub(offer.clubId);
              return (
                <div
                  key={offer.clubId}
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-gray-200 p-2 dark:border-navy-600"
                >
                  <span className="flex min-w-0 flex-1 items-center gap-2">
                    {offerClub && <ClubBadge club={offerClub} size="sm" />}
                    <span className="min-w-0">
                      <strong style={{ display: "block", fontSize: 13 }}>
                        {offerClub?.documented.name ?? offer.clubId}
                      </strong>
                      <span className="cm-note" style={{ display: "block" }}>
                        {offer.reason} Obiettivo: entro il {offer.targetPosition}° posto.
                      </span>
                    </span>
                  </span>
                  <button
                    type="button"
                    className="cm-btn cm-btn-gold cm-btn-sm"
                    onClick={() => onAcceptOffer(offer.clubId)}
                  >
                    Accetta
                  </button>
                </div>
              );
            })}
            <div style={{ textAlign: "right" }}>
              <button
                type="button"
                className="cm-btn cm-btn-sm"
                onClick={onDeclineOffers}
              >
                Resta al {club?.documented.name ?? "club attuale"}
              </button>
            </div>
          </div>
        </section>
      )}

      <section className="cm-panel">
        <div className="cm-panel-head">
          Storico stagioni <small>{history.length}</small>
        </div>
        {history.length === 0 ? (
          <div className="cm-panel-body">
            <p className="cm-note" style={{ margin: 0 }}>
              Nessuna stagione conclusa. Alla fine del campionato qui troverai
              posizione, obiettivo, capocannoniere della rosa e coppe vinte.
            </p>
          </div>
        ) : (
          <div className="cm-table-wrap">
            <table className="cm-table cm-mini-table">
              <thead>
                <tr>
                  <th>Stagione</th>
                  <th>Club</th>
                  <th className="cm-center">Pos.</th>
                  <th>Obiettivo</th>
                  <th>Capocannoniere rosa</th>
                  <th>Coppe</th>
                </tr>
              </thead>
              <tbody>
                {[...history].reverse().map((entry) => {
                  const userClubId = entry.userClubId ?? save.clubId;
                  const entryClub = getClub(userClubId);
                  const cupsWon = (entry.cupWinners ?? []).filter(
                    (winner) => winner.clubId === userClubId,
                  );
                  const userTopScorer =
                    entry.userTopScorerName && (entry.userTopScorerGoals ?? 0) > 0
                      ? `${entry.userTopScorerName} (${entry.userTopScorerGoals})`
                      : "—";
                  return (
                    <tr key={`${entry.season}-${entry.label}`}>
                      <td>
                        <strong>{entry.label}</strong>
                      </td>
                      <td>{entryClub?.documented.name ?? userClubId}</td>
                      <td
                        className="cm-center"
                        style={{
                          fontWeight: 700,
                          color: entry.userPosition === 1 ? "#a8e063" : undefined,
                        }}
                      >
                        {entry.userPosition}°
                      </td>
                      <td>
                        {entry.objective
                          ? `${entry.objective.reached ? "✓" : "✗"} ${entry.objective.label}`
                          : "—"}
                      </td>
                      <td>{userTopScorer}</td>
                      <td>
                        {cupsWon.length > 0
                          ? cupsWon
                              .map((winner) => CUP_LABELS[winner.competition])
                              .join(", ")
                          : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="cm-panel">
        <div className="cm-panel-head">
          Obiettivi di carriera <small>{doneCount}/{goals.length} completati</small>
        </div>
        <div className="cm-table-wrap">
          <table className="cm-table cm-mini-table">
            <thead>
              <tr>
                <th>Obiettivo</th>
                <th>Stato</th>
                <th>Dettaglio</th>
              </tr>
            </thead>
            <tbody>
              {goals.map((goal) => (
                <tr key={goal.id}>
                  <td>
                    <strong>{goal.label}</strong>
                  </td>
                  <td
                    style={{
                      whiteSpace: "nowrap",
                      fontWeight: 700,
                      color: goal.done ? "#a8e063" : undefined,
                    }}
                  >
                    {goal.done ? "Raggiunto" : "Da fare"}
                  </td>
                  <td>{goal.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="cm-panel-body">
          <p className="cm-note" style={{ margin: 0 }}>
            Gli obiettivi si aggiornano quando chiudi una stagione; alcuni si
            sbloccano subito, come la promozione di un giovane o il cambio di
            panchina.
          </p>
        </div>
      </section>
    </div>
  );
}
