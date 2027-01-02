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
import {
  avatarOf,
  fanFace,
  lifeOf,
  MANAGER_AVATARS,
  MANAGER_TALENTS,
  MAX_STADIUM_LEVEL,
  QUIZ_REWARD_XP,
  quizViewForSave,
  STADIUM_LEVELS,
  stadiumAttendance,
  unlockedAvatars,
  type ManagerTalent,
} from "../../local/managerLife";
import { leagueOfClubInfo } from "../../local/leagues";
import type { LocalCareerSave } from "../../local/storage";
import { formatEuro } from "../../local/transfers";
import {
  albumOf,
  RARITY_LABELS,
  rarityIcon,
} from "../../local/album";
import {
  nationalOf,
  nationalOfferForSave,
} from "../../local/national";
import ClubBadge from "./ClubBadge";
import ClubCustomizationPanel from "./ClubCustomizationPanel";

interface CareerTabProps {
  save: LocalCareerSave;
  onAcceptOffer: (clubId: string) => void;
  onDeclineOffers: () => void;
  onSaveCustomization: (customization: ClubCustomization) => void;
  onSetAvatar?: (avatarId: string) => void;
  onSetTalent?: (talent: ManagerTalent) => void;
  onUpgradeStadium?: () => void;
  onAnswerQuiz?: (optionIndex: number) => void;
  onAcceptNational?: () => void;
  onDeclineNational?: () => void;
}

export default function CareerTab({
  save,
  onAcceptOffer,
  onDeclineOffers,
  onSaveCustomization,
  onSetAvatar,
  onSetTalent,
  onUpgradeStadium,
  onAnswerQuiz,
  onAcceptNational,
  onDeclineNational,
}: CareerTabProps) {
  const club = customizedClub(save, save.clubId) ?? getClub(save.clubId);
  const customization = customizationOf(save);
  const seasonLabel = formatSeasonLabel(save.season ?? 1);
  const leagueName = leagueOfClubInfo(save.clubId).name;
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
  const life = lifeOf(save);
  const avatar = avatarOf(life);
  const unlockedAvatarIds = new Set(unlockedAvatars(level.level).map((item) => item.id));
  const quiz = quizViewForSave(save);
  const quizEntry = life.quiz;
  const quizAnswered =
    quiz.answered &&
    quizEntry !== undefined &&
    quizEntry.season === quiz.season &&
    quizEntry.matchday === quiz.matchday;
  const quizCorrect = quizAnswered ? quizEntry.correct : null;
  const nextStadium = STADIUM_LEVELS[life.stadiumLevel];
  const fans = fanFace(life.fanMood);
  const album = albumOf(save);
  const clubStickers = album.stickers.filter(
    (sticker) => sticker.kind === "club",
  );
  const playerStickers = album.stickers
    .filter((sticker) => sticker.kind === "player")
    .sort(
      (a, b) =>
        (b.rarity === "leggendaria" ? 2 : b.rarity === "rara" ? 1 : 0) -
          (a.rarity === "leggendaria" ? 2 : a.rarity === "rara" ? 1 : 0) ||
        b.season - a.season ||
        b.matchday - a.matchday,
    );
  const rareCount = album.stickers.filter(
    (sticker) => sticker.rarity === "rara",
  ).length;
  const legendaryCount = album.stickers.filter(
    (sticker) => sticker.rarity === "leggendaria",
  ).length;
  const national = nationalOf(save);
  const nationalOffer = nationalOfferForSave(save);
  const nationalCoach =
    national.acceptedSeason !== null && national.nationName !== null;
  const capacity = club?.documented.stadiumCapacity ?? 0;
  const attendance = stadiumAttendance(capacity, life.stadiumLevel, life.fanMood);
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
      detail: `${summary.championships} campionati · ${summary.coppaItalia} coppe nazionali · ${summary.europeanCups} coppe europee`,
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
          Carriera del mister <small>{leagueName} {seasonLabel}</small>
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
          Il tuo mister <small>Avatar, talento e quiz</small>
        </div>
        <div className="cm-panel-body space-y-2.5">
          <div className="flex items-center gap-2">
            <span aria-hidden="true" style={{ fontSize: 34 }}>
              {avatar.icon}
            </span>
            <div>
              <strong style={{ display: "block", fontSize: 14 }}>{avatar.label}</strong>
              <span className="cm-note">Mister {save.managerName}</span>
            </div>
          </div>
          <p className="cm-stat-label">Scegli il tuo avatar</p>
          <div className="flex flex-wrap gap-2">
            {MANAGER_AVATARS.map((item) => {
              const locked = !unlockedAvatarIds.has(item.id);
              const selected = item.id === life.avatar;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={locked}
                  onClick={() => onSetAvatar?.(item.id)}
                  className={`cm-btn cm-btn-sm${selected ? " cm-btn-gold" : ""}`}
                  style={{ opacity: locked ? 0.45 : 1 }}
                  title={
                    locked
                      ? `Si sblocca al livello ${item.minLevel}`
                      : item.label
                  }
                >
                  <span aria-hidden="true">{item.icon}</span> {item.label}
                  {locked ? ` · Liv. ${item.minLevel}` : selected ? " · attivo" : ""}
                </button>
              );
            })}
          </div>
          <p className="cm-stat-label">Talento dell'allenatore</p>
          <div className="flex flex-col gap-2">
            {MANAGER_TALENTS.map((talent) => {
              const selected = life.talent === talent.id;
              return (
                <button
                  key={talent.id}
                  type="button"
                  onClick={() => onSetTalent?.(talent.id)}
                  className={`cm-btn cm-btn-sm${selected ? " cm-btn-gold" : ""}`}
                  style={{ textAlign: "left", whiteSpace: "normal" }}
                >
                  <span aria-hidden="true">{talent.icon}</span>{" "}
                  <strong>{talent.label}</strong>
                  {selected ? " · attivo" : ""} — {talent.description}
                </button>
              );
            })}
          </div>
          <div className="cm-statcard">
            <p className="cm-stat-label">Quiz del mister</p>
            <p style={{ margin: "4px 0 8px", fontSize: 13 }}>
              {quiz.question}
            </p>
            <div className="flex flex-wrap gap-2">
              {quiz.options.map((option, index) => {
                const isCorrectAnswer =
                  quizAnswered && index === quiz.correct;
                return (
                  <button
                    key={option}
                    type="button"
                    disabled={quizAnswered}
                    onClick={() => onAnswerQuiz?.(index)}
                    className={`cm-btn cm-btn-sm${
                      isCorrectAnswer ? " cm-btn-gold" : ""
                    }`}
                  >
                    {option}
                  </button>
                );
              })}
            </div>
            {quizAnswered && (
              <p className="cm-note" style={{ margin: "8px 0 0" }}>
                {quizCorrect
                  ? `Giusto! Hai guadagnato ${QUIZ_REWARD_XP} XP.`
                  : `Sbagliato! La risposta giusta è «${quiz.options[quiz.correct]}». Domani riprova!`}
              </p>
            )}
            {!quizAnswered && (
              <p className="cm-note" style={{ margin: "8px 0 0" }}>
                Rispondi bene e guadagni {QUIZ_REWARD_XP} XP.
              </p>
            )}
          </div>
        </div>
      </section>

      <section className="cm-panel">
        <div className="cm-panel-head">
          Stadio e tifosi <small>Stelle: {life.stars} ⭐</small>
        </div>
        <div className="cm-panel-body space-y-2.5">
          <div className="cm-scout-grid">
            <div className="cm-statcard">
              <p className="cm-stat-label">Stelle del club</p>
              <p className="cm-stat-value" style={{ fontSize: 15 }}>
                ⭐ {life.stars}
              </p>
              <p className="cm-stat-detail">
                Si guadagnano vincendo partite, coppe e obiettivi.
              </p>
            </div>
            <div className="cm-statcard">
              <p className="cm-stat-label">Tifosi</p>
              <p className="cm-stat-value" style={{ fontSize: 15 }}>
                <span aria-hidden="true">{fans.icon}</span> {life.fanMood}/100
              </p>
              <p className="cm-stat-detail">{fans.label}</p>
            </div>
            <div className="cm-statcard">
              <p className="cm-stat-label">Stadio</p>
              <p className="cm-stat-value" style={{ fontSize: 15 }}>
                {life.stadiumLevel === 0
                  ? "Base"
                  : STADIUM_LEVELS[life.stadiumLevel - 1]?.label}
              </p>
              <p className="cm-stat-detail">
                Livello {life.stadiumLevel}/{MAX_STADIUM_LEVEL} ·{" "}
                {customization.stadium || club?.documented.stadium}
              </p>
            </div>
            <div className="cm-statcard">
              <p className="cm-stat-label">Spettatori stimati</p>
              <p className="cm-stat-value" style={{ fontSize: 15 }}>
                {attendance.toLocaleString("it-IT")}
              </p>
              <p className="cm-stat-detail">
                su {capacity.toLocaleString("it-IT")} posti
              </p>
            </div>
          </div>
          <div
            aria-label="Livello dello stadio"
            style={{ fontSize: 22, letterSpacing: 4 }}
          >
            🏟️{" "}
            {STADIUM_LEVELS.map((upgrade) =>
              upgrade.level <= life.stadiumLevel ? upgrade.icon : "⬜",
            )}
          </div>
          {nextStadium ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="cm-btn cm-btn-sm cm-btn-gold"
                disabled={life.stars < nextStadium.cost}
                onClick={() => onUpgradeStadium?.()}
              >
                Potenzia stadio: {nextStadium.icon} {nextStadium.label} (
                {nextStadium.cost} ⭐)
              </button>
              <span className="cm-note" style={{ margin: 0 }}>
                {nextStadium.description}
              </span>
            </div>
          ) : (
            <p className="cm-note" style={{ margin: 0 }}>
              Stadio al massimo! 🎉
            </p>
          )}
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

      {(nationalOffer || nationalCoach) && (
        <section className="cm-panel">
          <div className="cm-panel-head">
            Nazionale{" "}
            <small>
              {nationalCoach
                ? `${national.nationName} · CT dal ${formatSeasonLabel(national.acceptedSeason ?? 1)}`
                : "Proposta della federazione"}
            </small>
          </div>
          <div className="cm-panel-body space-y-2">
            {nationalOffer && !nationalCoach && (
              <>
                <p style={{ margin: 0, fontSize: 13 }}>
                  La federazione di <strong>{nationalOffer.nationName}</strong>{" "}
                  vuole te come commissario tecnico per il prossimo Europeo o
                  Mondiale. Accettando, a fine stagione giocherai il torneo con
                  otto nazionali.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="cm-btn cm-btn-gold cm-btn-sm"
                    onClick={() => onAcceptNational?.()}
                  >
                    Accetta la Nazionale
                  </button>
                  <button
                    type="button"
                    className="cm-btn cm-btn-sm"
                    onClick={() => onDeclineNational?.()}
                  >
                    Rifiuta
                  </button>
                </div>
              </>
            )}
            {nationalCoach && national.tournaments.length === 0 && (
              <p className="cm-note" style={{ margin: 0 }}>
                Sei il CT della {national.nationName}. A fine stagione si gioca
                l'Europeo o il Mondiale con la tua nazionale.
              </p>
            )}
            {nationalCoach &&
              [...national.tournaments].reverse().map((tournament) => (
                <div key={tournament.season} className="cm-subpanel">
                  <p className="cm-detail-title" style={{ marginBottom: 4 }}>
                    {tournament.competition}{" "}
                    {formatSeasonLabel(tournament.season)} ·{" "}
                    {tournament.won
                      ? "Campione! 🏆"
                      : `${tournament.stage}`}
                  </p>
                  <p className="cm-note" style={{ margin: "0 0 4px" }}>
                    Campione: {tournament.championName}
                  </p>
                  <div className="space-y-1">
                    {tournament.matches.map((match, index) => (
                      <p
                        key={`${match.round}-${index}`}
                        style={{ margin: 0, fontSize: 12 }}
                      >
                        <strong>{match.round}:</strong> {tournament.nationName}{" "}
                        {match.homeGoals} - {match.awayGoals} {match.opponentName}
                        {match.penalties
                          ? ` (rigori ${match.penalties.home}-${match.penalties.away})`
                          : ""}
                        {" "}
                        {match.won ? "✓" : "✗"}
                      </p>
                    ))}
                  </div>
                </div>
              ))}
          </div>
        </section>
      )}

      <section className="cm-panel">
        <div className="cm-panel-head">
          Album dei campioni{" "}
          <small>
            {album.stickers.length} figurine · {rareCount} rare ·{" "}
            {legendaryCount} leggendarie
          </small>
        </div>
        <div className="cm-panel-body space-y-2">
          {album.stickers.length === 0 ? (
            <p className="cm-note" style={{ margin: 0 }}>
              Nessuna figurina ancora. Gioca una partita: ogni avversario
              affrontato entra nell'album con i suoi giocatori migliori. Derby,
              squadre più forti e grandi vittorie danno figurine rare e
              leggendarie.
            </p>
          ) : (
            <>
              <p className="cm-stat-label">Squadre affrontate</p>
              <div className="cm-scout-grid">
                {clubStickers.map((sticker) => {
                  const stickerClub = getClub(sticker.refId);
                  return (
                    <div
                      key={sticker.id}
                      className="cm-statcard"
                      title={sticker.note}
                    >
                      <p className="cm-stat-label">
                        {rarityIcon(sticker.rarity)} {RARITY_LABELS[sticker.rarity]}
                      </p>
                      <p
                        className="cm-stat-value"
                        style={{ fontSize: 13, display: "flex", alignItems: "center", gap: 6 }}
                      >
                        {stickerClub && (
                          <ClubBadge club={stickerClub} size="sm" />
                        )}
                        <span className="truncate">{sticker.name}</span>
                      </p>
                      <p className="cm-stat-detail">
                        {sticker.note} · {formatSeasonLabel(sticker.season)}
                      </p>
                    </div>
                  );
                })}
              </div>
              {playerStickers.length > 0 && (
                <>
                  <p className="cm-stat-label">Giocatori</p>
                  <div className="flex flex-wrap gap-1.5">
                    {playerStickers.slice(0, 40).map((sticker) => (
                      <span
                        key={sticker.id}
                        className={`cm-chip${sticker.rarity === "leggendaria" ? " cm-chip-gold" : ""}`}
                        title={`${sticker.note} · ${RARITY_LABELS[sticker.rarity]} · ${formatSeasonLabel(sticker.season)}`}
                      >
                        {rarityIcon(sticker.rarity)} {sticker.name}
                      </span>
                    ))}
                  </div>
                  {playerStickers.length > 40 && (
                    <p className="cm-note" style={{ margin: 0 }}>
                      Altre {playerStickers.length - 40} figurine di giocatori
                      nell'album.
                    </p>
                  )}
                </>
              )}
            </>
          )}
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
