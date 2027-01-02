import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowLeftRight,
  Award,
  Briefcase,
  Building2,
  ClipboardList,
  Globe,
  Play,
  Trophy,
  Users,
} from "lucide-react";
import {
  createTactics,
  getMatchSnapshot,
  getMatchTeamPlayers,
  playFirstHalf,
  playSecondHalf,
  playSecondHalfUntil,
  substituteMatchPlayer,
  updateMatchTactics,
  type FormationName,
  type MatchResult,
  type MatchSession,
  type MatchSnapshot,
  type MatchTeamPlayers,
  type SimTeamInput,
  type Tactics,
} from "../engine";
import {
  createArcadeGame,
  type ArcadeGameState,
  type ArcadeMatchSetup,
} from "../arcade/arcadeEngine";
import { createArcadeSetup } from "../arcade/setup";
import ArcadeMatchView from "../components/seriea/ArcadeMatchView";
import CareerLanding from "../components/seriea/CareerLanding";
import CareerTab from "../components/seriea/CareerTab";
import ClubBadge from "../components/seriea/ClubBadge";
import ClubTab from "../components/seriea/ClubTab";
import CupsTab from "../components/seriea/CupsTab";
import GuideModal, { GUIDE_STORAGE_KEY } from "../components/seriea/GuideModal";
import LiveMatchView from "../components/seriea/LiveMatchView";
import MarketTab, { type MarketSection } from "../components/seriea/MarketTab";
import MatchdayTab from "../components/seriea/MatchdayTab";
import MatchRecap, { type MatchRecapData } from "../components/seriea/MatchRecap";
import PenaltyShootout from "../components/seriea/PenaltyShootout";
import PlayerActionProvider from "../components/seriea/PlayerActionProvider";
import RemindersModal from "../components/seriea/RemindersModal";
import SquadTab from "../components/seriea/SquadTab";
import StandingsTab from "../components/seriea/StandingsTab";
import TacticsTab from "../components/seriea/TacticsTab";
import WorldTab from "../components/seriea/WorldTab";
import SoundToggle from "../components/seriea/SoundToggle";
import TextSizeControl from "../components/seriea/TextSizeControl";
import {
  buildAutoLineup,
  buildTeamForMatch,
  createUserMatchSession,
  DATASET_MANIFEST,
  getClub,
  getSquadForClub,
  sanitizeLineupForClub,
  simulateLocalMatchday,
  simulateOtherMatchdayFixtures,
  storedResultFromMatch,
} from "../local/dataset";
import {
  CUP_LABELS,
  createCupsForSeason,
  cupRoundSeed,
  getPendingUserCupMatch,
  playCupRoundsForMatchday,
  playPendingUserCupMatch,
  recordUserCupResult,
  type CupCompetition,
  type CupPenalties,
} from "../local/cups";
import {
  applyMatchdayDiscipline,
  createDisciplineState,
  getPlayerDiscipline,
} from "../local/discipline";
import {
  applyMatchdayInjuries,
  createInjuryState,
  getPlayerInjury,
} from "../local/injuries";
import {
  accumulateMatchdayStats,
  normalizeTrainingFocus,
  startNextSeason,
  type SeasonReport,
  type TrainingFocus,
} from "../local/development";
import { initialFreeAgentState } from "../local/freeAgents";
import {
  customizationOf,
  customizedClub,
  defaultCustomizationForClub,
  normalizeCustomization,
  type ClubCustomization,
} from "../local/customization";
import { createSeasonObjective } from "../local/objectives";
import { computeReminders, type CareerReminder } from "../local/reminders";
import { createInitialYouth, promoteYouthProspect } from "../local/youth";
import {
  computeStandings,
  fixturesForMatchday,
  formatSeasonLabel,
  type LocalFixture,
  type StoredMatchResult,
  type StoredPlayerRating,
} from "../local/fixtures";
import {
  leagueInfo,
  leagueOfClub,
} from "../local/leagues";
import { leagueOfClubInfoForSave } from "../local/world";
import {
  applyMatchdayFinances,
  applySeasonFinances,
  clubLifeOf,
  emptyClubLife,
  isSaveFired,
  maybeFireDuringSeason,
  setIndividualTraining,
  staffLevel,
  type IndividualFocus,
} from "../local/clubLife";
import {
  createLocalId,
  loadLocalCareers,
  saveLocalCareers,
  type LocalCareerSave,
  type PressAnswer,
  type TrainingIntensity,
} from "../local/storage";
import {
  acceptManagerOffer,
  applyMoraleResult,
  applyPressAnswer,
  applyWeeklyTraining,
  declineManagerOffers,
  moraleOf,
  normalizeTrainingIntensity,
} from "../local/careerExtras";
import {
  createTransferStateForCareer,
  ensureMinimumUserSquad,
  expireUserContracts,
  formatEuro,
  generateIncomingOffers,
} from "../local/transfers";
import {
  applyMatchProgress,
  managerLevel,
  progressOf,
} from "../local/gamification";
import {
  answerManagerQuiz,
  applyLifeMatchday,
  emptyLife,
  holdTeamMeeting,
  lifeOf,
  MANAGER_AVATARS,
  setManagerAvatar,
  setManagerTalent,
  upgradeStadium,
  type ManagerTalent,
  type MeetingTone,
} from "../local/managerLife";
import { applyWeatherToTeamInput, weatherForMatchday } from "../local/weather";
import { advanceClubEvents } from "../local/clubEvents";
import { addAlbumForMatch } from "../local/album";
import {
  acceptNationalOffer,
  declineNationalOffer,
} from "../local/national";
import "../seriea-cm.css";

type CareerTab =
  | "matchday"
  | "squad"
  | "tactics"
  | "market"
  | "cups"
  | "standings"
  | "world"
  | "club"
  | "career";

interface LiveMatchState {
  session: MatchSession;
  fixture: LocalFixture;
  matchday: number;
  phase: "half-time" | "second-half" | "full-time";
  snapshot: MatchSnapshot;
  userPlayers: MatchTeamPlayers;
  otherResults: Record<string, StoredMatchResult>;
  otherMatches: MatchResult[];
  homeInput: SimTeamInput;
  awayInput: SimTeamInput;
  userClubId: string;
  message: string | null;
  playerRatings: StoredPlayerRating[];
  /** League match or cup match. */
  kind: "league" | "cup";
  cupCompetition?: CupCompetition;
  cupRoundLabel?: string;
  cupSeed?: string;
  resultNote?: string | null;
}

interface PendingShootout {
  save: LocalCareerSave;
  competition: CupCompetition;
  fixture: LocalFixture;
  /** Short line with the cup and the round. */
  label: string;
  userResult: StoredMatchResult;
  detail: MatchResult;
}

interface ArcadeMatchState {
  setup: ArcadeMatchSetup;
  fixture: LocalFixture;
  kind: "league" | "cup";
  matchday: number;
  cupCompetition?: CupCompetition;
  otherResults: Record<string, StoredMatchResult>;
  otherMatches: MatchResult[];
  homeInput: SimTeamInput;
  awayInput: SimTeamInput;
  userClubId: string;
  finished: boolean;
}

function formatSaveTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
}

/** Apply the outcome of one matchday (results, injuries, cups, contracts). */
function finalizeMatchdaySave(
  save: LocalCareerSave,
  input: {
    matchday: number;
    results: Record<string, StoredMatchResult>;
    matches: readonly MatchResult[];
    totalMatchdays: number;
  },
): LocalCareerSave {
  let updated: LocalCareerSave = {
    ...save,
    matchday: input.matchday + 1,
    results: {
      ...save.results,
      ...input.results,
    },
    discipline: applyMatchdayDiscipline(save.discipline, input.matches),
    injuries: applyMatchdayInjuries({
      state: save.injuries,
      matches: input.matches,
      careerSeed: save.careerSeed,
      season: save.season ?? 1,
      matchday: input.matchday,
      chancePercent: 100 - 20 * staffLevel(save, "medico"),
      severityReduction: staffLevel(save, "fisioterapista"),
    }).injuries,
    seasonStats: accumulateMatchdayStats(save.seasonStats, input.matches),
    updatedAt: new Date().toISOString(),
  };
  const userMatch = input.matches.find(
    (match) => match.homeTeamId === save.clubId || match.awayTeamId === save.clubId,
  );
  let userIsHome = false;
  if (userMatch) {
    const isHome = userMatch.homeTeamId === save.clubId;
    userIsHome = isHome;
    const goalsFor = isHome ? userMatch.homeGoals : userMatch.awayGoals;
    const goalsAgainst = isHome ? userMatch.awayGoals : userMatch.homeGoals;
    updated = applyMoraleResult(
      updated,
      goalsFor > goalsAgainst ? "win" : goalsFor < goalsAgainst ? "loss" : "draw",
    );
    updated = applyMatchProgress(updated, { goalsFor, goalsAgainst });
    const userPlayerStats = Object.values(userMatch.players ?? {}).filter(
      (entry) => entry.teamId === save.clubId && entry.minutes > 0,
    );
    const opponentClubId = isHome ? userMatch.awayTeamId : userMatch.homeTeamId;
    updated = applyLifeMatchday(updated, {
      outcome: goalsFor > goalsAgainst ? "win" : goalsFor < goalsAgainst ? "loss" : "draw",
      goalsFor,
      goalsAgainst,
      isHome,
      playedPlayerIds: userPlayerStats.map((entry) => entry.playerId),
      scorers: userPlayerStats
        .filter((entry) => entry.goals > 0)
        .map((entry) => entry.playerId),
      opponentClubId,
    });
    const goalScorerIds = Object.values(userMatch.players ?? {})
      .filter((entry) => entry.goals > 0)
      .map((entry) => entry.playerId);
    updated = addAlbumForMatch(updated, {
      season: updated.season ?? 1,
      matchday: input.matchday,
      homeId: userMatch.homeTeamId,
      awayId: userMatch.awayTeamId,
      homeGoals: userMatch.homeGoals,
      awayGoals: userMatch.awayGoals,
      userClubId: save.clubId,
      goalScorerIds,
    });
  }
  updated = applyMatchdayFinances(updated, {
    isHome: userIsHome,
    matchday: input.matchday,
  });
  updated = applyWeeklyTraining(updated, input.matchday);
  updated = advanceClubEvents(updated, input.matchday);
  if (updated.matchday > input.totalMatchdays) {
    updated = expireUserContracts(updated);
    // Refill the squad with free agents if too many contracts expired,
    // so the next match (cup or new season) can always be played.
    updated = ensureMinimumUserSquad(updated);
  } else {
    updated = generateIncomingOffers(updated);
  }
  if ((updated.cups?.length ?? 0) > 0) {
    updated = playCupRoundsForMatchday(updated, input.matchday, {
      holdUserRound: true,
    });
  }
  updated = maybeFireDuringSeason(updated, input.totalMatchdays);
  try {
    updated = {
      ...updated,
      lineup: sanitizeLineupForClub({
        clubId: updated.clubId,
        formation: updated.tactics.formation,
        lineup: updated.lineup,
        playerClubs: updated.playerClubs,
        discipline: updated.discipline,
        playerDevelopment: updated.playerDevelopment,
        injuries: updated.injuries,
      }),
    };
  } catch (error) {
    // Keep the previous lineup: never lose a played matchday for this.
    console.error("[serie-a] Lineup refresh failed:", error);
  }
  return updated;
}

const TABS: readonly { id: CareerTab; label: string; icon: typeof Users }[] = [
  { id: "matchday", label: "Partita", icon: Play },
  { id: "squad", label: "Squadra", icon: Users },
  { id: "tactics", label: "Tattica", icon: ClipboardList },
  { id: "market", label: "Mercato", icon: ArrowLeftRight },
  { id: "cups", label: "Coppe", icon: Award },
  { id: "standings", label: "Classifica", icon: Trophy },
  { id: "world", label: "Mondo", icon: Globe },
  { id: "club", label: "Club", icon: Building2 },
  { id: "career", label: "Carriera", icon: Briefcase },
];

export default function SerieASeason() {
  const [saves, setSaves] = useState<LocalCareerSave[]>(() => loadLocalCareers());
  const [activeSaveId, setActiveSaveId] = useState<string | null>(null);
  const [tab, setTab] = useState<CareerTab>("matchday");
  const [isSimulating, setIsSimulating] = useState(false);
  const [liveMatch, setLiveMatch] = useState<LiveMatchState | null>(null);
  const [lastSimulation, setLastSimulation] = useState<{
    matchday: number;
    detail: MatchResult | null;
  } | null>(null);
  const [recap, setRecap] = useState<MatchRecapData | null>(null);
  const [seasonReport, setSeasonReport] = useState<SeasonReport | null>(null);
  const [saveStatus, setSaveStatus] = useState(() => ({
    ok: true,
    at: new Date().toISOString(),
  }));
  const [exitConfirm, setExitConfirm] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [arcadeMatch, setArcadeMatch] = useState<ArcadeMatchState | null>(null);
  const [remindersOpen, setRemindersOpen] = useState(false);
  const [marketSection, setMarketSection] = useState<MarketSection>("overview");
  const savesRef = useRef(saves);
  savesRef.current = saves;
  const arcadeGameRef = useRef<ArcadeGameState | null>(null);
  const arcadeFinishedRef = useRef(false);
  // Sessions whose second half was already started or played: ignores
  // repeated taps on the 60' break button.
  const secondHalfStartRef = useRef<MatchSession | null>(null);
  const secondHalfResumeRef = useRef<MatchSession | null>(null);
  // Recap to show after closing the full-time screen of a played match.
  const pendingRecapRef = useRef<MatchRecapData | null>(null);
  // Playable penalty shootout to show after a drawn cup tie.
  const [shootout, setShootout] = useState<PendingShootout | null>(null);
  const pendingShootoutRef = useRef<PendingShootout | null>(null);

  const clearArcade = () => {
    arcadeGameRef.current = null;
    arcadeFinishedRef.current = false;
    setArcadeMatch(null);
  };

  useEffect(() => {
    const ok = saveLocalCareers(saves);
    setSaveStatus({ ok, at: new Date().toISOString() });
  }, [saves]);

  useEffect(() => {
    const liveActive = liveMatch !== null && liveMatch.phase !== "full-time";
    const arcadeActive = arcadeMatch !== null && !arcadeMatch.finished;
    if (!liveActive && !arcadeActive) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [liveMatch, arcadeMatch]);

  const activeSave = activeSaveId
    ? saves.find((save) => save.id === activeSaveId) ?? null
    : null;
  const activeClub = activeSave
    ? customizedClub(activeSave, activeSave.clubId) ?? getClub(activeSave.clubId)
    : undefined;
  const activeLeague = useMemo(
    () =>
      activeSave ? leagueOfClubInfoForSave(activeSave) : leagueInfo("serie-a"),
    [activeSave],
  );
  const fixtures = activeLeague.fixtures;
  const totalMatchdays = activeLeague.totalMatchdays;
  const visibleTabs = useMemo(() => {
    const showCups = (activeSave?.cups?.length ?? 0) > 0;
    return showCups ? TABS : TABS.filter((item) => item.id !== "cups");
  }, [activeSave?.cups?.length]);

  const standings = useMemo(
    () =>
      computeStandings(activeLeague.clubIds, fixtures, activeSave?.results ?? {}),
    [activeLeague, fixtures, activeSave?.results],
  );

  const reminders = useMemo(
    () =>
      activeSave ? computeReminders(activeSave, { totalMatchdays }) : [],
    [activeSave, totalMatchdays],
  );

  const buildLeagueStanding = (
    save: LocalCareerSave,
    previous?: LocalCareerSave,
  ): MatchRecapData["standing"] => {
    const rows = computeStandings(
      activeLeague.clubIds,
      activeLeague.fixtures,
      save.results,
    );
    const index = rows.findIndex((row) => row.clubId === save.clubId);
    if (index < 0) return null;
    let previousPosition: number | null = null;
    if (previous) {
      const beforeRows = computeStandings(
        activeLeague.clubIds,
        activeLeague.fixtures,
        previous.results,
      );
      const beforeIndex = beforeRows.findIndex(
        (row) => row.clubId === save.clubId,
      );
      if (beforeIndex >= 0) previousPosition = beforeIndex + 1;
    }
    return {
      position: index + 1,
      points: rows[index].points,
      played: rows[index].played,
      leagueName: activeLeague.name,
      previousPosition,
    };
  };

  const otherResultsFor = (
    results: Record<string, StoredMatchResult>,
    matchday: number,
    excludeFixtureId: string,
  ): NonNullable<MatchRecapData["otherResults"]> =>
    fixturesForMatchday(fixtures, matchday).flatMap((fixture) => {
      if (fixture.id === excludeFixtureId) return [];
      const result = results[fixture.id];
      if (!result) return [];
      return [
        {
          fixtureId: fixture.id,
          homeId: fixture.homeId,
          awayId: fixture.awayId,
          homeGoals: result.homeGoals,
          awayGoals: result.awayGoals,
        },
      ];
    });

  const finishCupFromShootout = (
    pending: PendingShootout,
    penalties: CupPenalties,
  ) => {
    const baseSave = pending.save;
    try {
      const nextSave = recordUserCupResult(baseSave, {
        competition: pending.competition,
        fixtureId: pending.fixture.id,
        userResult: pending.userResult,
        matchDetail: pending.detail,
        penalties,
      });
      setSaves((previous) =>
        previous.map((save) => (save.id === baseSave.id ? nextSave : save)),
      );
      const cup = (nextSave.cups ?? []).find(
        (item) =>
          item.competition === pending.competition &&
          (item.season ?? 1) === (nextSave.season ?? 1),
      );
      const cupResult = cup?.results[pending.fixture.id];
      const won = cupResult?.winnerId === baseSave.clubId;
      const noteParts = [won ? "Passi il turno!" : "Sei eliminato dalla coppa."];
      if (cupResult?.penalties) {
        noteParts.push(
          `Rigori: ${cupResult.penalties.home} - ${cupResult.penalties.away}.`,
        );
      }
      setRecap({
        kind: "cup",
        label: pending.label,
        homeId: pending.fixture.homeId,
        awayId: pending.fixture.awayId,
        homeGoals: pending.userResult.homeGoals,
        awayGoals: pending.userResult.awayGoals,
        scorers: pending.userResult.scorers,
        detail: pending.detail,
        ratings: pending.userResult.players ?? [],
        userClubId: baseSave.clubId,
        note: noteParts.join(" "),
      });
    } catch (error) {
      console.error("[serie-a] Cup shootout save failed:", error);
    }
    setShootout(null);
    window.scrollTo({ top: 0 });
  };

  const handleStart = (managerName: string, clubId: string) => {
    const club = getClub(clubId);
    if (!club) return;
    const formation: FormationName = "4-3-3";
    const now = new Date().toISOString();
    const careerSeed = `${clubId}:${now}`;
    const transferState = createTransferStateForCareer(clubId);
    const freeAgentState = initialFreeAgentState({ season: 1, careerSeed });
    const newSave: LocalCareerSave = {
      id: createLocalId(),
      name: `${managerName} — ${club.documented.name}`,
      createdAt: now,
      updatedAt: now,
      managerName,
      clubId,
      careerSeed,
      tactics: createTactics(formation),
      lineup: buildAutoLineup(clubId, formation),
      matchday: 1,
      results: {},
      discipline: createDisciplineState(),
      injuries: createInjuryState(),
      cups: createCupsForSeason({
        season: 1,
        careerSeed,
        history: [],
        leagueId: leagueOfClub(clubId),
      }),
      season: 1,
      seasonStats: {},
      playerDevelopment: {},
      seasonHistory: [],
      objective: createSeasonObjective({ clubId, season: 1 }),
      trainingFocus: "balanced",
      trainingIntensity: "medium",
      teamMorale: 70,
      scouted: {},
      abilityHistory: {},
      managerOffers: [],
      loans: [],
      youth: createInitialYouth({ clubId, season: 1, careerSeed }),
      customization: defaultCustomizationForClub(clubId),
      life: emptyLife(),
      club: emptyClubLife(clubId),
      ...transferState,
      freeAgentPool: freeAgentState.freeAgentPool,
      playerClubs: {
        ...transferState.playerClubs,
        ...freeAgentState.playerClubs,
      },
    };
    const startedSave = applySeasonFinances(newSave);
    setSaves((previous) => [startedSave, ...previous]);
    setLastSimulation(null);
    setRecap(null);
    pendingRecapRef.current = null;
    setShootout(null);
    pendingShootoutRef.current = null;
    setLiveMatch(null);
    clearArcade();
    setSeasonReport(null);
    setActiveSaveId(startedSave.id);
    setMarketSection("overview");
    setTab("squad");
    let guideSeen = true;
    try {
      guideSeen = localStorage.getItem(GUIDE_STORAGE_KEY) === "1";
    } catch {
      // Storage not available: show the guide.
    }
    setGuideOpen(!guideSeen);
    setRemindersOpen(true);
  };

  const updateActiveSave = (patch: Partial<LocalCareerSave>) => {
    if (!activeSaveId) return;
    const updatedAt = new Date().toISOString();
    setSaves((previous) =>
      previous.map((save) =>
        save.id === activeSaveId ? { ...save, ...patch, updatedAt } : save,
      ),
    );
  };

  const replaceActiveSave = (next: LocalCareerSave) => {
    const updated = { ...next, updatedAt: new Date().toISOString() };
    setSaves((previous) =>
      previous.map((save) => (save.id === next.id ? updated : save)),
    );
  };

  const handleImportSaves = (imported: LocalCareerSave[]) => {
    setSaves((previous) => {
      const usedIds = new Set(previous.map((save) => save.id));
      const now = new Date().toISOString();
      const added = imported.map((save) => {
        let id = save.id;
        if (usedIds.has(id)) id = createLocalId();
        usedIds.add(id);
        return { ...save, id, updatedAt: now };
      });
      return [...added, ...previous];
    });
  };

  const handleTrainingFocusChange = (focus: TrainingFocus) => {
    updateActiveSave({ trainingFocus: normalizeTrainingFocus(focus) });
  };

  const handleTrainingIntensityChange = (intensity: TrainingIntensity) => {
    updateActiveSave({
      trainingIntensity: normalizeTrainingIntensity(intensity),
    });
  };

  const handleSetIndividualTraining = (
    playerId: string,
    focus: IndividualFocus | null,
  ): string | null => {
    if (!activeSave) return null;
    const result = setIndividualTraining(activeSave, playerId, focus);
    if (result.ok) replaceActiveSave(result.save);
    return result.message || null;
  };

  const handlePressAnswer = (answer: PressAnswer) => {
    if (!activeSave) return;
    replaceActiveSave(applyPressAnswer(activeSave, answer));
  };

  const handleAcceptOffer = (clubId: string) => {
    if (!activeSave) return;
    replaceActiveSave(acceptManagerOffer(activeSave, clubId));
  };

  const handleDeclineOffers = () => {
    if (!activeSave) return;
    replaceActiveSave(declineManagerOffers(activeSave));
  };

  const handleSaveCustomization = (customization: ClubCustomization) => {
    if (!activeSave) return;
    updateActiveSave({
      customization: normalizeCustomization(activeSave.clubId, customization),
    });
  };

  const handleSetAvatar = (avatarId: string) => {
    if (!activeSave) return;
    replaceActiveSave(setManagerAvatar(activeSave, avatarId));
  };

  const handleSetTalent = (talent: ManagerTalent) => {
    if (!activeSave) return;
    replaceActiveSave(setManagerTalent(activeSave, talent));
  };

  const handleUpgradeStadium = () => {
    if (!activeSave) return;
    const result = upgradeStadium(activeSave);
    if (result.ok) replaceActiveSave(result.save);
    else alert(result.message);
  };

  const handleMeetingTone = (tone: MeetingTone) => {
    if (!activeSave) return;
    replaceActiveSave(holdTeamMeeting(activeSave, tone));
  };

  const handleQuizAnswer = (optionIndex: number) => {
    if (!activeSave) return;
    replaceActiveSave(answerManagerQuiz(activeSave, optionIndex).save);
  };

  const handleAcceptNational = () => {
    if (!activeSave) return;
    replaceActiveSave(acceptNationalOffer(activeSave));
  };

  const handleDeclineNational = () => {
    if (!activeSave) return;
    replaceActiveSave(declineNationalOffer(activeSave));
  };

  const handlePromoteYouth = (prospectId: string): string | null => {
    if (!activeSave) return null;
    const result = promoteYouthProspect(activeSave, prospectId);
    if (result.promoted) replaceActiveSave(result.save);
    return result.message;
  };

  const handleDelete = (saveId: string) => {
    setSaves((previous) => previous.filter((save) => save.id !== saveId));
    if (activeSaveId === saveId) {
      setActiveSaveId(null);
      setLastSimulation(null);
      setRecap(null);
      pendingRecapRef.current = null;
      setShootout(null);
      pendingShootoutRef.current = null;
      setLiveMatch(null);
      clearArcade();
      setSeasonReport(null);
      setRemindersOpen(false);
    }
  };

  const lineupsMatch = (
    lineup: Record<string, string>,
    current: LocalCareerSave,
  ) =>
    Object.keys(lineup).length === Object.keys(current.lineup).length &&
    Object.keys(lineup).every((slotId) => lineup[slotId] === current.lineup[slotId]);

  const ensureUsableLineup = (
    current: LocalCareerSave,
  ): { save: LocalCareerSave; lineup: Record<string, string> } => {
    // A thin squad (contracts expired, players sold) must never block a match.
    const base = ensureMinimumUserSquad(current);
    const usableLineup = sanitizeLineupForClub({
      clubId: base.clubId,
      formation: base.tactics.formation,
      lineup: base.lineup,
      playerClubs: base.playerClubs,
      discipline: base.discipline,
      playerDevelopment: base.playerDevelopment,
      injuries: base.injuries,
    });
    if (base !== current || !lineupsMatch(usableLineup, base)) {
      replaceActiveSave({ ...base, lineup: usableLineup });
    }
    return { save: { ...base, lineup: usableLineup }, lineup: usableLineup };
  };

  const startArcadeSession = (params: {
    current: LocalCareerSave;
    fixture: LocalFixture;
    usableLineup: Record<string, string>;
    kind: "league" | "cup";
    matchday: number;
    seed: string;
    otherResults: Record<string, StoredMatchResult>;
    otherMatches: MatchResult[];
    cupCompetition?: CupCompetition;
    cupRoundLabel?: string;
  }) => {
    const { current, fixture } = params;
    const homeIsUser = fixture.homeId === current.clubId;
    const weather = weatherForMatchday(
      current.careerSeed,
      current.season ?? 1,
      params.matchday,
    ).kind;
    const individualMorale = lifeOf(current).playerMorale;
    const homeBase = buildTeamForMatch({
      clubId: fixture.homeId,
      playerClubs: current.playerClubs,
      discipline: current.discipline,
      injuries: current.injuries,
      playerDevelopment: current.playerDevelopment,
      ...(homeIsUser
        ? {
            tactics: current.tactics,
            lineup: params.usableLineup,
            morale: moraleOf(current),
            playerMorale: individualMorale,
          }
        : {}),
    });
    const awayBase = buildTeamForMatch({
      clubId: fixture.awayId,
      playerClubs: current.playerClubs,
      discipline: current.discipline,
      injuries: current.injuries,
      playerDevelopment: current.playerDevelopment,
      ...(!homeIsUser
        ? {
            tactics: current.tactics,
            lineup: params.usableLineup,
            morale: moraleOf(current),
            playerMorale: individualMorale,
          }
        : {}),
    });
    const homeInput = applyWeatherToTeamInput(homeBase, weather);
    const awayInput = applyWeatherToTeamInput(awayBase, weather);
    const homeClub = customizedClub(current, fixture.homeId);
    const awayClub = customizedClub(current, fixture.awayId);
    if (!homeClub || !awayClub) {
      throw new Error("Club della partita non trovato");
    }
    const setup = createArcadeSetup({
      fixtureId: fixture.id,
      homeInput,
      awayInput,
      homeClub,
      awayClub,
      userTeamId: current.clubId,
      seed: params.seed,
      seasonLabel: formatSeasonLabel(current.season ?? 1),
      ...(params.cupRoundLabel ? { stageLabel: params.cupRoundLabel } : {}),
      matchday: params.matchday,
      totalMatchdays,
    });
    arcadeGameRef.current = createArcadeGame(setup);
    arcadeFinishedRef.current = false;
    setArcadeMatch({
      setup,
      fixture,
      kind: params.kind,
      matchday: params.matchday,
      ...(params.cupCompetition
        ? { cupCompetition: params.cupCompetition }
        : {}),
      otherResults: params.otherResults,
      otherMatches: params.otherMatches,
      homeInput,
      awayInput,
      userClubId: current.clubId,
      finished: false,
    });
    setTab("matchday");
  };

  const handlePlayArcadeMatch = () => {
    const current = activeSave;
    if (
      !current ||
      isSimulating ||
      liveMatch ||
      arcadeMatch ||
      current.matchday > totalMatchdays
    ) {
      return;
    }
    setIsSimulating(true);
    try {
      const userFixture = fixturesForMatchday(fixtures, current.matchday).find(
        (fixture) =>
          fixture.homeId === current.clubId || fixture.awayId === current.clubId,
      );
      if (!userFixture) {
        throw new Error("Fixture della squadra non trovata");
      }
      const { save: base, lineup: usableLineup } = ensureUsableLineup(current);
      const otherMatches: MatchResult[] = [];
      const seed = `${base.careerSeed}:s${base.season ?? 1}`;
      const otherResults = simulateOtherMatchdayFixtures({
        fixtures,
        matchday: base.matchday,
        userClubId: base.clubId,
        userTactics: base.tactics,
        userLineup: usableLineup,
        seed,
        userMorale: moraleOf(base),
        playerClubs: base.playerClubs,
        discipline: base.discipline,
        injuries: base.injuries,
        playerDevelopment: base.playerDevelopment,
        playerMorale: lifeOf(base).playerMorale,
        weather: weatherForMatchday(base.careerSeed, base.season ?? 1, base.matchday).kind,
        onMatchDetail: (match: MatchResult) => {
          otherMatches.push(match);
        },
        excludeFixtureId: userFixture.id,
      });
      startArcadeSession({
        current: base,
        fixture: userFixture,
        usableLineup,
        kind: "league",
        matchday: current.matchday,
        seed,
        otherResults,
        otherMatches,
      });
    } catch (error) {
      console.error("[serie-a] Arcade match start failed:", error);
      alert("Impossibile avviare la partita. Riprova.");
    } finally {
      setIsSimulating(false);
    }
  };

  const handlePlayArcadeCup = (competition: CupCompetition) => {
    const current = activeSave;
    if (!current || isSimulating || liveMatch || arcadeMatch) return;
    const pending = getPendingUserCupMatch(current, competition);
    if (!pending) return;
    setIsSimulating(true);
    try {
      const { save: base, lineup: usableLineup } = ensureUsableLineup(current);
      const matchday = Math.max(1, base.matchday - 1);
      const fixture: LocalFixture = {
        id: pending.fixture.id,
        matchday,
        homeId: pending.fixture.homeId,
        awayId: pending.fixture.awayId,
      };
      const seed = cupRoundSeed(
        { careerSeed: current.careerSeed, season: current.season ?? 1 },
        competition,
        pending.roundIndex,
      );
      startArcadeSession({
        current: base,
        fixture,
        usableLineup,
        kind: "cup",
        matchday,
        seed,
        otherResults: {},
        otherMatches: [],
        cupCompetition: competition,
        cupRoundLabel: `${CUP_LABELS[competition]} · ${pending.roundLabel}`,
      });
    } catch (error) {
      console.error("[serie-a] Arcade cup start failed:", error);
      alert("Impossibile avviare la partita. Riprova.");
    } finally {
      setIsSimulating(false);
    }
  };

  const handleArcadeFinish = (result: MatchResult) => {
    const current = arcadeMatch;
    if (!current || arcadeFinishedRef.current || !activeSaveId) return;
    arcadeFinishedRef.current = true;
    const userStored = storedResultFromMatch(
      result,
      current.homeInput,
      current.awayInput,
      true,
    );
    const baseSave = savesRef.current.find((save) => save.id === activeSaveId);
    try {
      if (baseSave && current.kind === "cup" && current.cupCompetition) {
        const competition = current.cupCompetition;
        const fixtureId = current.fixture.id;
        if (userStored.homeGoals === userStored.awayGoals) {
          // Draw: the user plays the penalty shootout after the full-time screen.
          pendingShootoutRef.current = {
            save: baseSave,
            competition,
            fixture: current.fixture,
            label: current.setup.stageLabel ?? CUP_LABELS[competition],
            userResult: userStored,
            detail: result,
          };
          pendingRecapRef.current = null;
        } else {
          const nextSave = recordUserCupResult(baseSave, {
            competition,
            fixtureId,
            userResult: userStored,
            matchDetail: result,
          });
          setSaves((previous) =>
            previous.map((save) =>
              save.id === activeSaveId ? nextSave : save,
            ),
          );
          const cup = (nextSave.cups ?? []).find(
            (item) =>
              item.competition === competition &&
              (item.season ?? 1) === (nextSave.season ?? 1),
          );
          const cupResult = cup?.results[fixtureId];
          const won = cupResult?.winnerId === baseSave.clubId;
          const noteParts = [won ? "Passi il turno!" : "Sei eliminato dalla coppa."];
          if (cupResult?.penalties) {
            noteParts.push(
              `Rigori: ${cupResult.penalties.home} - ${cupResult.penalties.away}.`,
            );
          }
          pendingRecapRef.current = {
            kind: "cup",
            label: current.setup.stageLabel ?? CUP_LABELS[competition],
            homeId: current.fixture.homeId,
            awayId: current.fixture.awayId,
            homeGoals: userStored.homeGoals,
            awayGoals: userStored.awayGoals,
            scorers: userStored.scorers,
            detail: result,
            ratings: userStored.players ?? [],
            userClubId: baseSave.clubId,
            note: noteParts.join(" "),
          };
        }
      } else if (baseSave) {
        const { matchday, fixture, otherResults, otherMatches } = current;
        const nextSave = finalizeMatchdaySave(baseSave, {
          matchday,
          results: {
            ...otherResults,
            [fixture.id]: userStored,
          },
          matches: [...otherMatches, result],
          totalMatchdays,
        });
        setSaves((previous) =>
          previous.map((save) =>
            save.id === activeSaveId ? nextSave : save,
          ),
        );
        setLastSimulation({ matchday, detail: result });
        pendingRecapRef.current = {
          kind: "league",
          label: `Giornata ${matchday} di ${totalMatchdays} · ${activeLeague.name}`,
          homeId: fixture.homeId,
          awayId: fixture.awayId,
          homeGoals: userStored.homeGoals,
          awayGoals: userStored.awayGoals,
          scorers: userStored.scorers,
          detail: result,
          ratings: userStored.players ?? [],
          userClubId: baseSave.clubId,
          standing: buildLeagueStanding(nextSave, baseSave),
          otherResults: otherResultsFor(
            nextSave.results,
            matchday,
            fixture.id,
          ),
        };
      }
    } catch (error) {
      console.error("[serie-a] Arcade result save failed:", error);
    }
    setArcadeMatch((previous) =>
      previous ? { ...previous, finished: true } : previous,
    );
  };

  const handleArcadeClose = () => {
    const nextShootout = pendingShootoutRef.current;
    pendingShootoutRef.current = null;
    if (nextShootout) {
      pendingRecapRef.current = null;
      clearArcade();
      setShootout(nextShootout);
      return;
    }
    const nextRecap = pendingRecapRef.current;
    pendingRecapRef.current = null;
    clearArcade();
    if (nextRecap) setRecap(nextRecap);
  };

  const handleSimulate = () => {
    const current = activeSave;
    if (!current || isSimulating || liveMatch || arcadeMatch || current.matchday > totalMatchdays) return;
    setIsSimulating(true);
    try {
      const userFixture = fixturesForMatchday(fixtures, current.matchday).find(
        (fixture) =>
          fixture.homeId === current.clubId || fixture.awayId === current.clubId,
      );
      if (!userFixture) {
        throw new Error("Fixture della squadra non trovata");
      }
      const { save: base, lineup: usableLineup } = ensureUsableLineup(current);
      const otherMatches: MatchResult[] = [];
      const params = {
        fixtures,
        matchday: base.matchday,
        userClubId: base.clubId,
        userTactics: base.tactics,
        userLineup: usableLineup,
        seed: `${base.careerSeed}:s${base.season ?? 1}`,
        userMorale: moraleOf(base),
        playerClubs: base.playerClubs,
        discipline: base.discipline,
        injuries: base.injuries,
        playerDevelopment: base.playerDevelopment,
        playerMorale: lifeOf(base).playerMorale,
        weather: weatherForMatchday(base.careerSeed, base.season ?? 1, base.matchday).kind,
        onMatchDetail: (match: MatchResult) => {
          otherMatches.push(match);
        },
      };
      const otherResults = simulateOtherMatchdayFixtures({
        ...params,
        excludeFixtureId: userFixture.id,
      });
      const created = createUserMatchSession({ ...params, fixture: userFixture });
      playFirstHalf(created.session);
      setLiveMatch({
        session: created.session,
        fixture: created.fixture,
        matchday: current.matchday,
        phase: "half-time",
        snapshot: getMatchSnapshot(created.session),
        userPlayers: getMatchTeamPlayers(created.session, current.clubId),
        otherResults,
        otherMatches,
        homeInput: created.homeInput,
        awayInput: created.awayInput,
        userClubId: current.clubId,
        message: null,
        playerRatings: [],
        kind: "league",
      });
    } catch (error) {
      console.error("[serie-a] Match simulation failed:", error);
      alert("Simulazione non riuscita. Riprova.");
    } finally {
      setIsSimulating(false);
    }
  };

  const handleStartCupMatch = (competition: CupCompetition) => {
    const current = activeSave;
    if (!current || isSimulating || liveMatch || arcadeMatch) return;
    const pending = getPendingUserCupMatch(current, competition);
    if (!pending) return;
    setIsSimulating(true);
    try {
      const { save: base, lineup: usableLineup } = ensureUsableLineup(current);
      const matchday = Math.max(1, base.matchday - 1);
      const fixture: LocalFixture = {
        id: pending.fixture.id,
        matchday,
        homeId: pending.fixture.homeId,
        awayId: pending.fixture.awayId,
      };
      const seed = cupRoundSeed(
        { careerSeed: base.careerSeed, season: base.season ?? 1 },
        competition,
        pending.roundIndex,
      );
      const created = createUserMatchSession({
        fixture,
        userClubId: base.clubId,
        userTactics: base.tactics,
        userLineup: usableLineup,
        seed,
        userMorale: moraleOf(base),
        playerClubs: base.playerClubs,
        discipline: base.discipline,
        injuries: base.injuries,
        playerDevelopment: base.playerDevelopment,
        playerMorale: lifeOf(base).playerMorale,
        weather: weatherForMatchday(base.careerSeed, base.season ?? 1, matchday).kind,
      });
      playFirstHalf(created.session);
      setLiveMatch({
        session: created.session,
        fixture: created.fixture,
        matchday,
        phase: "half-time",
        snapshot: getMatchSnapshot(created.session),
        userPlayers: getMatchTeamPlayers(created.session, current.clubId),
        otherResults: {},
        otherMatches: [],
        homeInput: created.homeInput,
        awayInput: created.awayInput,
        userClubId: current.clubId,
        message: null,
        playerRatings: [],
        kind: "cup",
        cupCompetition: competition,
        cupRoundLabel: `${CUP_LABELS[competition]} · ${pending.roundLabel}`,
        cupSeed: seed,
        resultNote: null,
      });
      setTab("matchday");
    } catch (error) {
      console.error("[serie-a] Cup match simulation failed:", error);
      alert("Simulazione non riuscita. Riprova.");
    } finally {
      setIsSimulating(false);
    }
  };

  const handleQuickSimulateCup = (competition: CupCompetition) => {
    const current = activeSave;
    if (!current || isSimulating || liveMatch || arcadeMatch) return;
    const pending = getPendingUserCupMatch(current, competition);
    if (!pending) return;
    setIsSimulating(true);
    try {
      const { save: base } = ensureUsableLineup(current);
      const nextSave = playPendingUserCupMatch(base, competition);
      replaceActiveSave(nextSave);
      const cup = (nextSave.cups ?? []).find(
        (item) =>
          item.competition === competition &&
          (item.season ?? 1) === (nextSave.season ?? 1),
      );
      const cupResult = cup?.results[pending.fixture.id];
      if (cupResult) {
        const won = cupResult.winnerId === base.clubId;
        const noteParts = [won ? "Passi il turno!" : "Sei eliminato dalla coppa."];
        if (cupResult.penalties) {
          noteParts.push(
            `Rigori: ${cupResult.penalties.home} - ${cupResult.penalties.away}.`,
          );
        }
        setRecap({
          kind: "cup",
          label: `${CUP_LABELS[competition]} · ${pending.roundLabel}`,
          homeId: pending.fixture.homeId,
          awayId: pending.fixture.awayId,
          homeGoals: cupResult.homeGoals,
          awayGoals: cupResult.awayGoals,
          scorers: cupResult.scorers,
          detail: null,
          ratings: cupResult.players ?? [],
          userClubId: base.clubId,
          note: noteParts.join(" "),
        });
      }
    } catch (error) {
      console.error("[serie-a] Cup quick simulation failed:", error);
      alert("Simulazione non riuscita. Riprova.");
    } finally {
      setIsSimulating(false);
    }
  };

  const handleQuickSimulate = () => {
    const current = activeSave;
    if (!current || isSimulating || liveMatch || arcadeMatch || current.matchday > totalMatchdays) return;
    setIsSimulating(true);
    try {
      const { save: base, lineup: usableLineup } = ensureUsableLineup(current);
      const matches: MatchResult[] = [];
      const simulation = simulateLocalMatchday({
        fixtures,
        matchday: base.matchday,
        userClubId: base.clubId,
        userTactics: base.tactics,
        userLineup: usableLineup,
        seed: `${base.careerSeed}:s${base.season ?? 1}`,
        userMorale: moraleOf(base),
        playerClubs: base.playerClubs,
        discipline: base.discipline,
        injuries: base.injuries,
        playerDevelopment: base.playerDevelopment,
        playerMorale: lifeOf(base).playerMorale,
        weather: weatherForMatchday(base.careerSeed, base.season ?? 1, base.matchday).kind,
        onMatchDetail: (match: MatchResult) => {
          matches.push(match);
        },
      });
      const matchday = base.matchday;
      const nextSave = finalizeMatchdaySave(base, {
        matchday,
        results: simulation.results,
        matches,
        totalMatchdays,
      });
      setSaves((previous) =>
        previous.map((save) =>
          save.id === activeSaveId ? nextSave : save,
        ),
      );
      setLastSimulation({ matchday, detail: simulation.userDetail });
      const userFixture = fixturesForMatchday(fixtures, matchday).find(
        (fixture) =>
          fixture.homeId === base.clubId || fixture.awayId === base.clubId,
      );
      const userResult = userFixture
        ? simulation.results[userFixture.id]
        : undefined;
      if (userFixture && userResult) {
        setRecap({
          kind: "league",
          label: `Giornata ${matchday} di ${totalMatchdays} · ${activeLeague.name}`,
          homeId: userFixture.homeId,
          awayId: userFixture.awayId,
          homeGoals: userResult.homeGoals,
          awayGoals: userResult.awayGoals,
          scorers: userResult.scorers,
          detail: simulation.userDetail,
          ratings: userResult.players ?? [],
          userClubId: base.clubId,
          standing: buildLeagueStanding(nextSave, base),
          otherResults: otherResultsFor(
            nextSave.results,
            matchday,
            userFixture.id,
          ),
        });
      }
    } catch (error) {
      console.error("[serie-a] Quick simulation failed:", error);
      alert("Simulazione non riuscita. Riprova.");
    } finally {
      setIsSimulating(false);
    }
  };

  const handleSubstitute = (playerOutId: string, playerInId: string) => {
    const current = liveMatch;
    if (!current || current.phase === "full-time") return;
    const result = substituteMatchPlayer(
      current.session,
      current.userClubId,
      playerOutId,
      playerInId,
    );
    setLiveMatch({
      ...current,
      snapshot: getMatchSnapshot(current.session),
      userPlayers: getMatchTeamPlayers(current.session, current.userClubId),
      message: result.message,
    });
  };

  const handleUpdateTactics = (tactics: Tactics) => {
    const current = liveMatch;
    if (!current || !activeSave || current.phase === "full-time") return;
    const result = updateMatchTactics(
      current.session,
      current.userClubId,
      tactics,
    );
    if (!result.ok) {
      setLiveMatch({ ...current, message: result.message });
      return;
    }
    const formationChanged = tactics.formation !== activeSave.tactics.formation;
    updateActiveSave({
      tactics,
      ...(formationChanged
        ? {
            lineup: buildAutoLineup(
              activeSave.clubId,
              tactics.formation,
              activeSave.playerClubs,
              activeSave.discipline,
              activeSave.playerDevelopment,
              activeSave.injuries,
            ),
          }
        : {}),
    });
    setLiveMatch({
      ...current,
      message: result.message,
      userPlayers: getMatchTeamPlayers(current.session, current.userClubId),
    });
  };

  const handleStartSecondHalf = () => {
    const current = liveMatch;
    if (!current || current.phase !== "half-time") return;
    // Ignore a second tap while the second half is already starting.
    if (secondHalfStartRef.current === current.session) return;
    secondHalfStartRef.current = current.session;
    try {
      playSecondHalfUntil(current.session, 60);
    } catch (error) {
      secondHalfStartRef.current = null;
      console.error("[serie-a] Second half start failed:", error);
      setLiveMatch({
        ...current,
        message: "Impossibile iniziare il secondo tempo. Riprova.",
      });
      return;
    }
    setLiveMatch({
      ...current,
      phase: "second-half",
      snapshot: getMatchSnapshot(current.session),
      userPlayers: getMatchTeamPlayers(current.session, current.userClubId),
      message: null,
    });
  };

  const handleResumeSecondHalf = () => {
    const current = liveMatch;
    if (!current || current.phase !== "second-half" || !activeSaveId) return;
    // Ignore repeated taps: the session can play the second half only once.
    if (secondHalfResumeRef.current === current.session) return;
    secondHalfResumeRef.current = current.session;
    let fullResult: MatchResult;
    try {
      fullResult = playSecondHalf(current.session);
    } catch (error) {
      secondHalfResumeRef.current = null;
      console.error("[serie-a] Second half resume failed:", error);
      setLiveMatch({
        ...current,
        message: "Impossibile continuare la partita. Riprova.",
      });
      return;
    }
    const snapshot = getMatchSnapshot(current.session);
    const userPlayers = getMatchTeamPlayers(current.session, current.userClubId);
    const userStored = storedResultFromMatch(
      fullResult,
      current.homeInput,
      current.awayInput,
      true,
    );
    const baseSave = savesRef.current.find((save) => save.id === activeSaveId);
    const isCup = current.kind === "cup" && Boolean(current.cupCompetition);
    const isCupDraw =
      isCup && fullResult.homeGoals === fullResult.awayGoals;
    let resultNote: string | null = null;
    if (isCupDraw) {
      resultNote = "Parità: si va ai calci di rigore.";
    }
    try {
      if (isCup && baseSave && current.cupCompetition) {
        const competition = current.cupCompetition;
        if (isCupDraw) {
          // The shootout is played after the full-time screen.
          pendingShootoutRef.current = {
            save: baseSave,
            competition,
            fixture: current.fixture,
            label: current.cupRoundLabel ?? CUP_LABELS[competition],
            userResult: userStored,
            detail: fullResult,
          };
          pendingRecapRef.current = null;
        } else {
          const nextSave = recordUserCupResult(baseSave, {
            competition,
            fixtureId: current.fixture.id,
            userResult: userStored,
            matchDetail: fullResult,
          });
          setSaves((previous) =>
            previous.map((save) =>
              save.id === activeSaveId ? nextSave : save,
            ),
          );
          const cup = (nextSave.cups ?? []).find(
            (item) =>
              item.competition === competition &&
              (item.season ?? 1) === (nextSave.season ?? 1),
          );
          const cupResult = cup?.results[current.fixture.id];
          const won = cupResult?.winnerId === baseSave.clubId;
          const noteParts = [
            won ? "Passi il turno!" : "Sei eliminato dalla coppa.",
          ];
          if (resultNote) noteParts.push(resultNote);
          pendingRecapRef.current = {
            kind: "cup",
            label: current.cupRoundLabel ?? CUP_LABELS[competition],
            homeId: current.fixture.homeId,
            awayId: current.fixture.awayId,
            homeGoals: userStored.homeGoals,
            awayGoals: userStored.awayGoals,
            scorers: userStored.scorers,
            detail: fullResult,
            ratings: userStored.players ?? [],
            userClubId: baseSave.clubId,
            note: noteParts.join(" "),
          };
        }
      } else if (!isCup && baseSave) {
        const matchday = current.matchday;
        const nextSave = finalizeMatchdaySave(baseSave, {
          matchday,
          results: {
            ...current.otherResults,
            [current.fixture.id]: userStored,
          },
          matches: [...current.otherMatches, fullResult],
          totalMatchdays,
        });
        setSaves((previous) =>
          previous.map((save) =>
            save.id === activeSaveId ? nextSave : save,
          ),
        );
        pendingRecapRef.current = {
          kind: "league",
          label: `Giornata ${matchday} di ${totalMatchdays} · ${activeLeague.name}`,
          homeId: current.fixture.homeId,
          awayId: current.fixture.awayId,
          homeGoals: userStored.homeGoals,
          awayGoals: userStored.awayGoals,
          scorers: userStored.scorers,
          detail: fullResult,
          ratings: userStored.players ?? [],
          userClubId: baseSave.clubId,
          standing: buildLeagueStanding(nextSave, baseSave),
          otherResults: otherResultsFor(
            nextSave.results,
            matchday,
            current.fixture.id,
          ),
        };
      }
    } catch (error) {
      // The match is finished: show full time even if saving the result fails.
      console.error("[serie-a] Match result save failed:", error);
    }
    if (isCup) {
      setLiveMatch({
        ...current,
        phase: "full-time",
        snapshot,
        userPlayers,
        message: null,
        playerRatings: userStored.players ?? [],
        resultNote,
      });
      return;
    }
    setLastSimulation({ matchday: current.matchday, detail: fullResult });
    setLiveMatch({
      ...current,
      phase: "full-time",
      snapshot,
      userPlayers,
      message: null,
      playerRatings: userStored.players ?? [],
    });
  };

  const handleStartNextSeason = () => {
    const current = activeSave;
    if (!current || current.matchday <= totalMatchdays || isSaveFired(current)) return;
    const { save: next, report } = startNextSeason(
      current,
      fixtures,
      totalMatchdays,
    );
    replaceActiveSave(next);
    setLastSimulation(null);
    setRecap(null);
    pendingRecapRef.current = null;
    setShootout(null);
    pendingShootoutRef.current = null;
    setLiveMatch(null);
    clearArcade();
    setSeasonReport(report);
    setTab("matchday");
    setRemindersOpen(true);
  };

  const handleGoReminder = (reminder: CareerReminder) => {
    if (reminder.tab === "market" && reminder.marketSection) {
      setMarketSection(reminder.marketSection);
    }
    setTab(reminder.tab);
    setRemindersOpen(false);
    window.scrollTo({ top: 0 });
    if (reminder.id === "press") {
      window.setTimeout(() => {
        document
          .getElementById("press-conference")
          ?.scrollIntoView({ block: "start" });
      }, 80);
    }
  };

  if (!activeSave || !activeClub) {
    return (
      <CareerLanding
        saves={saves}
        onStart={handleStart}
        onLoad={(saveId) => {
          setActiveSaveId(saveId);
          setLastSimulation(null);
          setRecap(null);
          pendingRecapRef.current = null;
          setShootout(null);
          pendingShootoutRef.current = null;
          setLiveMatch(null);
          clearArcade();
          setSeasonReport(null);
          setTab("matchday");
          setRemindersOpen(true);
        }}
        onDelete={handleDelete}
        onImport={handleImportSaves}
      />
    );
  }

  const handleAutoLineup = () => {
    if (!activeSave) return;
    updateActiveSave({
      lineup: buildAutoLineup(
        activeSave.clubId,
        activeSave.tactics.formation,
        activeSave.playerClubs,
        activeSave.discipline,
        activeSave.playerDevelopment,
        activeSave.injuries,
      ),
    });
  };

  const closeGuide = () => {
    setGuideOpen(false);
    try {
      localStorage.setItem(GUIDE_STORAGE_KEY, "1");
    } catch {
      // Storage not available: the guide will show again next time.
    }
  };

  const backToCareers = () => {
    setActiveSaveId(null);
    setLastSimulation(null);
    setRecap(null);
    pendingRecapRef.current = null;
    setShootout(null);
    pendingShootoutRef.current = null;
    setLiveMatch(null);
    clearArcade();
    setSeasonReport(null);
    setRemindersOpen(false);
    setGuideOpen(false);
    setExitConfirm(false);
  };

  const requestBackToCareers = () => {
    const liveActive = liveMatch !== null && liveMatch.phase !== "full-time";
    const arcadeActive = arcadeMatch !== null && !arcadeMatch.finished;
    if (liveActive || arcadeActive) {
      setExitConfirm(true);
      return;
    }
    backToCareers();
  };

  const positionRowIndex = standings.findIndex(
    (row) => row.clubId === activeSave.clubId,
  );
  const positionRow = positionRowIndex >= 0 ? standings[positionRowIndex] : undefined;
  const pendingCup = getPendingUserCupMatch(activeSave);
  const seasonOver = activeSave.matchday > totalMatchdays;
  const seasonLabel = formatSeasonLabel(activeSave.season ?? 1);
  const managerLevelInfo = managerLevel(progressOf(activeSave).xp);
  const activeLife = lifeOf(activeSave);
  const activeAvatar =
    MANAGER_AVATARS.find((item) => item.id === activeLife.avatar) ?? MANAGER_AVATARS[0];
  const activeFired = isSaveFired(activeSave);
  const headerStatus = activeFired
    ? "Esonerato"
    : seasonOver
      ? "Stagione conclusa"
      : positionRow && positionRow.played > 0
        ? `${positionRowIndex + 1}° posto in ${activeLeague.name} · ${positionRow.points} punti`
        : `${activeLeague.name} ${seasonLabel} · ${activeLeague.clubIds.length} squadre`;

  const nextFixture = seasonOver
    ? undefined
    : fixturesForMatchday(fixtures, activeSave.matchday).find(
        (fixture) =>
          fixture.homeId === activeSave.clubId ||
          fixture.awayId === activeSave.clubId,
      );
  const nextHome = nextFixture ? getClub(nextFixture.homeId) : undefined;
  const nextAway = nextFixture ? getClub(nextFixture.awayId) : undefined;
  const unavailableNext = seasonOver
    ? []
    : getSquadForClub(
        activeSave.clubId,
        activeSave.playerClubs,
        activeSave.playerDevelopment,
      ).flatMap((player) => {
        const reasons: string[] = [];
        const entry = getPlayerDiscipline(activeSave.discipline, player.id);
        if (entry.suspendedMatches > 0) {
          reasons.push(
            `squalificato ${entry.suspendedMatches} ${entry.suspendedMatches === 1 ? "giornata" : "giornate"}`,
          );
        }
        const injury = getPlayerInjury(activeSave.injuries, player.id);
        if (injury) {
          reasons.push(
            `infortunato ${injury.matchesOut} ${injury.matchesOut === 1 ? "giornata" : "giornate"} · ${injury.label}`,
          );
        }
        return reasons.length > 0
          ? [
              {
                id: player.id,
                name: player.documented.name,
                reason: reasons.join(" · "),
              },
            ]
          : [];
      });

  return (
    <PlayerActionProvider save={activeSave} onReplaceSave={replaceActiveSave}>
    <div className="cm-app">
      <header className="cm-topbar">
        <div className="cm-topbar-inner">
          <div className="cm-top-meta">
            <button
              type="button"
              onClick={requestBackToCareers}
              className="cm-btn cm-btn-sm cm-mobile-back"
              aria-label="Torna alle carriere"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Carriere
            </button>
            <strong>
              {activeFired
                ? "Esonerato"
                : seasonOver
                  ? "Stagione conclusa"
                  : `Giornata ${activeSave.matchday}/${totalMatchdays}`}
            </strong>
            {activeLeague.name} {seasonLabel}
          </div>
          <div className="cm-titlebar">
            <h1>
              <ClubBadge club={activeClub} size="sm" />
              {activeClub.documented.name}
            </h1>
            <p>{headerStatus}</p>
          </div>
          <div className="cm-top-meta right">
            <strong>
              <span aria-hidden="true">{activeAvatar.icon}</span> Mister{" "}
              {activeSave.managerName}
            </strong>
            <span className="cm-save-status" title="Livello allenatore">
              Liv. {managerLevelInfo.level} · {managerLevelInfo.title}
            </span>
            <span className="cm-save-status" title="Stelle del club">
              ⭐ {activeLife.stars}
            </span>
            <span
              className={`cm-save-status${saveStatus.ok ? "" : " is-error"}`}
              role="status"
              title="Salvataggio automatico locale"
            >
              {saveStatus.ok
                ? `Salvato ✓ ${formatSaveTime(saveStatus.at)}`
                : "Salvataggio non riuscito"}
            </span>
            <div className="cm-top-actions">
              {!liveMatch && !arcadeMatch && (
                <>
                  <button
                    type="button"
                    className="cm-btn cm-btn-sm"
                    onClick={() => setGuideOpen(true)}
                  >
                    Guida
                  </button>
                  <button
                    type="button"
                    className="cm-btn cm-btn-sm cm-btn-gold"
                    onClick={() => setRemindersOpen(true)}
                  >
                    Cosa fare?
                    {reminders.length > 0 ? ` (${reminders.length})` : ""}
                  </button>
                </>
              )}
              <SoundToggle />
              <TextSizeControl compact />
            </div>
          </div>
        </div>
      </header>

      <nav aria-label="Sezioni carriera" className="cm-menubar">
        <div className="cm-menubar-inner">
          <button
            type="button"
            onClick={requestBackToCareers}
            className="cm-menubar-btn"
            aria-label="Torna alle carriere"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Carriere
          </button>
          <span
            aria-hidden="true"
            style={{
              width: 1,
              alignSelf: "stretch",
              background: "rgba(255,255,255,0.3)",
              margin: "0 3px",
            }}
          />
          {visibleTabs.map((tabItem) => {
            const Icon = tabItem.icon;
            const active = tab === tabItem.id;
            return (
              <button
                key={tabItem.id}
                type="button"
                onClick={() => {
                  if (arcadeMatch && !arcadeMatch.finished) return;
                  setTab(tabItem.id);
                }}
                aria-current={active ? "page" : undefined}
                className={`cm-menubar-btn${active ? " is-active" : ""}`}
              >
                <Icon className="h-3.5 w-3.5" /> {tabItem.label}
              </button>
            );
          })}
        </div>
      </nav>

      <div className="cm-layout">
        <aside className="cm-sidebar" aria-label="Menu carriera">
          <div className="cm-sidebar-section">{activeClub.documented.name}</div>
          {visibleTabs.map((tabItem) => {
            const Icon = tabItem.icon;
            const active = tab === tabItem.id;
            return (
              <button
                key={tabItem.id}
                type="button"
                onClick={() => {
                  if (arcadeMatch && !arcadeMatch.finished) return;
                  setTab(tabItem.id);
                }}
                aria-current={active ? "page" : undefined}
                className={`cm-sidebar-item${active ? " is-active" : ""}`}
              >
                <Icon /> {tabItem.label}
              </button>
            );
          })}
          <div className="cm-sidebar-block">
            <strong>Prossima partita</strong>
            {nextFixture && nextHome && nextAway
              ? `${nextHome.documented.name} - ${nextAway.documented.name}`
              : "Stagione conclusa"}
          </div>
          <div className="cm-sidebar-block">
            <strong>Budget trasferimenti</strong>
            {formatEuro(activeSave.transferBudget)}
          </div>
          <div className="cm-sidebar-block">
            <strong>{activeLeague.name} {seasonLabel}</strong>
            {activeClub.documented.stadium}
            {activeSave && customizationOf(activeSave).sponsor
              ? ` · Sponsor ${customizationOf(activeSave).sponsor}`
              : ""}
          </div>
        </aside>

        <main className="cm-main">
          {tab === "squad" && (
            <SquadTab
              clubId={activeSave.clubId}
              playerClubs={activeSave.playerClubs}
              playerDevelopment={activeSave.playerDevelopment}
              season={activeSave.season ?? 1}
              discipline={activeSave.discipline}
              injuries={activeSave.injuries}
              contracts={activeSave.contracts}
              playerMorale={activeLife.playerMorale}
              trainingFocus={activeSave.trainingFocus ?? "balanced"}
              onTrainingFocusChange={handleTrainingFocusChange}
              trainingIntensity={activeSave.trainingIntensity ?? "medium"}
              onTrainingIntensityChange={handleTrainingIntensityChange}
              trainingReport={activeSave.trainingReport}
              seasonStats={activeSave.seasonStats}
              abilityHistory={activeSave.abilityHistory}
              lineup={activeSave.lineup}
              formation={activeSave.tactics.formation}
              onAutoLineup={handleAutoLineup}
              youth={activeSave.youth}
              onPromoteYouth={handlePromoteYouth}
              individualTraining={clubLifeOf(activeSave).individualTraining}
              onSetIndividualTraining={handleSetIndividualTraining}
            />
          )}

          {tab === "tactics" && (
            <TacticsTab
              clubId={activeSave.clubId}
              playerClubs={activeSave.playerClubs}
              playerDevelopment={activeSave.playerDevelopment}
              tactics={activeSave.tactics}
              lineup={activeSave.lineup}
              discipline={activeSave.discipline}
              injuries={activeSave.injuries}
              onSave={updateActiveSave}
            />
          )}

          {tab === "market" && (
            <MarketTab
              save={activeSave}
              onReplaceSave={replaceActiveSave}
              section={marketSection}
              onSectionChange={setMarketSection}
            />
          )}

          {tab === "matchday" &&
            (arcadeMatch && arcadeGameRef.current ? (
              <ArcadeMatchView
                key={`arcade-${arcadeMatch.fixture.id}`}
                game={arcadeGameRef.current}
                setup={arcadeMatch.setup}
                finished={arcadeMatch.finished}
                onFinish={handleArcadeFinish}
                onClose={handleArcadeClose}
              />
            ) : liveMatch ? (
              <LiveMatchView
                key={`${liveMatch.kind}-${liveMatch.matchday}-${liveMatch.phase}`}
                matchKey={liveMatch.session}
                fixture={liveMatch.fixture}
                matchday={liveMatch.matchday}
                totalMatchdays={totalMatchdays}
                seasonLabel={seasonLabel}
                competitionLabel={
                  liveMatch.kind === "cup" ? liveMatch.cupRoundLabel : undefined
                }
                resultNote={liveMatch.kind === "cup" ? liveMatch.resultNote : null}
                phase={liveMatch.phase}
                snapshot={liveMatch.snapshot}
                userClubId={liveMatch.userClubId}
                userPlayers={liveMatch.userPlayers}
                userTactics={activeSave.tactics}
                message={liveMatch.message}
                save={activeSave}
                playerRatings={liveMatch.playerRatings}
                unavailableNext={unavailableNext}
                onSubstitute={handleSubstitute}
                onStartSecondHalf={handleStartSecondHalf}
                onResumeSecondHalf={handleResumeSecondHalf}
                onUpdateTactics={handleUpdateTactics}
                onClose={() => {
                  const nextShootout = pendingShootoutRef.current;
                  const nextRecap = pendingRecapRef.current;
                  pendingShootoutRef.current = null;
                  pendingRecapRef.current = null;
                  setLiveMatch(null);
                  if (nextShootout) setShootout(nextShootout);
                  else if (nextRecap) setRecap(nextRecap);
                }}
              />
            ) : (
              <MatchdayTab
                save={activeSave}
                fixtures={fixtures}
                clubIds={activeLeague.clubIds}
                leagueName={activeLeague.name}
                totalMatchdays={totalMatchdays}
                isSimulating={isSimulating}
                lastSimulation={lastSimulation}
                seasonReport={seasonReport}
                onDismissSeasonReport={() => setSeasonReport(null)}
                onSimulate={handleSimulate}
                onQuickSimulate={handleQuickSimulate}
                onStartNextSeason={activeFired ? undefined : handleStartNextSeason}
                onExitToLanding={requestBackToCareers}
                pendingCup={pendingCup}
                onPlayArcadeMatch={handlePlayArcadeMatch}
                onPlayArcadeCup={handlePlayArcadeCup}
                onStartCupMatch={handleStartCupMatch}
                onQuickSimulateCup={handleQuickSimulateCup}
                onPressAnswer={handlePressAnswer}
                onMeetingTone={handleMeetingTone}
              />
            ))}

          {tab === "cups" && (
            <CupsTab
              cups={activeSave.cups}
              superCups={activeSave.superCups}
              userClubId={activeSave.clubId}
              season={activeSave.season ?? 1}
              totalMatchdays={totalMatchdays}
              pendingCup={pendingCup}
              isSimulating={isSimulating}
              onPlayArcadeCup={handlePlayArcadeCup}
              onStartCupMatch={handleStartCupMatch}
              onQuickSimulateCup={handleQuickSimulateCup}
            />
          )}

          {tab === "standings" && (
            <StandingsTab
              fixtures={fixtures}
              results={activeSave.results}
              clubIds={activeLeague.clubIds}
              leagueName={activeLeague.name}
              userClubId={activeSave.clubId}
              season={activeSave.season ?? 1}
              history={activeSave.seasonHistory}
              seasonStats={activeSave.seasonStats}
              discipline={activeSave.discipline}
            />
          )}

          {tab === "world" && <WorldTab save={activeSave} />}

          {tab === "club" && (
            <ClubTab
              save={activeSave}
              onReplaceSave={replaceActiveSave}
              onShowRecap={setRecap}
            />
          )}

          {tab === "career" && (
            <CareerTab
              save={activeSave}
              onAcceptOffer={handleAcceptOffer}
              onDeclineOffers={handleDeclineOffers}
              onSaveCustomization={handleSaveCustomization}
              onSetAvatar={handleSetAvatar}
              onSetTalent={handleSetTalent}
              onUpgradeStadium={handleUpgradeStadium}
              onAnswerQuiz={handleQuizAnswer}
              onAcceptNational={handleAcceptNational}
              onDeclineNational={handleDeclineNational}
            />
          )}
        </main>
      </div>

      <nav aria-label="Sezioni carriera" className="cm-tabbar">
        {visibleTabs.map((tabItem) => {
          const Icon = tabItem.icon;
          const active = tab === tabItem.id;
          return (
            <button
              key={tabItem.id}
              type="button"
              onClick={() => setTab(tabItem.id)}
              aria-current={active ? "page" : undefined}
              className={`cm-tabbar-btn${active ? " is-active" : ""}`}
            >
              <Icon aria-hidden="true" />
              <span>{tabItem.label}</span>
            </button>
          );
        })}
      </nav>

      {guideOpen && !liveMatch && !arcadeMatch && (
        <GuideModal onClose={closeGuide} />
      )}

      {remindersOpen && !guideOpen && !liveMatch && !arcadeMatch && reminders.length > 0 && (
        <RemindersModal
          reminders={reminders}
          competitionLabel={activeLeague.name}
          subtitle={
            seasonOver
              ? "Stagione conclusa"
              : `Giornata ${activeSave.matchday} di ${totalMatchdays}`
          }
          onGo={handleGoReminder}
          onClose={() => setRemindersOpen(false)}
        />
      )}

      {shootout && (
        <PenaltyShootout
          save={shootout.save}
          fixture={shootout.fixture}
          label={shootout.label}
          userClubId={shootout.save.clubId}
          seed={`${shootout.save.careerSeed}:shootout:${shootout.fixture.id}:${shootout.save.season ?? 1}`}
          onComplete={(penalties) => finishCupFromShootout(shootout, penalties)}
        />
      )}

      {recap && (
        <MatchRecap
          data={recap}
          onContinue={() => {
            setRecap(null);
            window.scrollTo({ top: 0 });
          }}
        />
      )}

      {exitConfirm && (
        <div
          className="cm-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Partita in corso"
        >
          <div className="cm-modal">
            <h2>Partita in corso</h2>
            <p>
              Se esci ora, questa giornata non viene salvata. La carriera resta
              alla giornata {activeSave.matchday}.
            </p>
            <div className="cm-modal-actions">
              <button
                type="button"
                className="cm-btn cm-btn-gold"
                onClick={() => setExitConfirm(false)}
              >
                Continua la partita
              </button>
              <button
                type="button"
                className="cm-btn"
                onClick={() => {
                  setExitConfirm(false);
                  backToCareers();
                }}
              >
                Esci senza salvare
              </button>
            </div>
          </div>
        </div>
      )}

      <footer className="cm-bottombar">
        <div className="cm-bottombar-inner">
          <span>
            <strong>{activeClub.documented.name}</strong> · {activeLeague.name} {seasonLabel} ·
            Mister {activeSave.managerName}
          </span>
          <span>
            Dati documentati: Wikipedia (CC BY-SA 4.0) e Wikidata (CC0 1.0).
            Ruoli, attributi, valore di mercato e ingaggi sono stime del progetto
            (heuristic-v2). Snapshot dati: {DATASET_MANIFEST.snapshotDate}.
            Salvataggi locali · Motore: src/engine v0.1.
          </span>
        </div>
      </footer>
    </div>
    </PlayerActionProvider>
  );
}
