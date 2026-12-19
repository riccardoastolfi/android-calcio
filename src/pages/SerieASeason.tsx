import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowLeftRight,
  ClipboardList,
  Play,
  Trophy,
  Users,
} from "lucide-react";
import { createTactics, type FormationName, type MatchResult } from "../engine";
import CareerLanding from "../components/seriea/CareerLanding";
import ClubBadge from "../components/seriea/ClubBadge";
import MarketTab from "../components/seriea/MarketTab";
import MatchdayTab from "../components/seriea/MatchdayTab";
import SquadTab from "../components/seriea/SquadTab";
import StandingsTab from "../components/seriea/StandingsTab";
import TacticsTab from "../components/seriea/TacticsTab";
import {
  buildAutoLineup,
  DATASET_MANIFEST,
  getClub,
  SERIE_A_CLUB_IDS,
  simulateLocalMatchday,
} from "../local/dataset";
import { buildRoundRobinFixtures, totalMatchdaysOf } from "../local/fixtures";
import {
  createLocalId,
  loadLocalCareers,
  saveLocalCareers,
  type LocalCareerSave,
} from "../local/storage";
import {
  createTransferStateForCareer,
  expireUserContracts,
  generateIncomingOffers,
} from "../local/transfers";

type CareerTab = "matchday" | "squad" | "tactics" | "market" | "standings";

const TABS: readonly { id: CareerTab; label: string; icon: typeof Users }[] = [
  { id: "matchday", label: "Partita", icon: Play },
  { id: "squad", label: "Squadra", icon: Users },
  { id: "tactics", label: "Tattica", icon: ClipboardList },
  { id: "market", label: "Mercato", icon: ArrowLeftRight },
  { id: "standings", label: "Classifica", icon: Trophy },
];

export default function SerieASeason() {
  const [saves, setSaves] = useState<LocalCareerSave[]>(() => loadLocalCareers());
  const [activeSaveId, setActiveSaveId] = useState<string | null>(null);
  const [tab, setTab] = useState<CareerTab>("matchday");
  const [isSimulating, setIsSimulating] = useState(false);
  const [lastSimulation, setLastSimulation] = useState<{
    matchday: number;
    detail: MatchResult | null;
  } | null>(null);

  const fixtures = useMemo(() => buildRoundRobinFixtures(SERIE_A_CLUB_IDS), []);
  const totalMatchdays = useMemo(() => totalMatchdaysOf(fixtures), [fixtures]);

  useEffect(() => {
    saveLocalCareers(saves);
  }, [saves]);

  const activeSave = activeSaveId
    ? saves.find((save) => save.id === activeSaveId) ?? null
    : null;
  const activeClub = activeSave ? getClub(activeSave.clubId) : undefined;

  const handleStart = (managerName: string, clubId: string) => {
    const club = getClub(clubId);
    if (!club) return;
    const formation: FormationName = "4-3-3";
    const now = new Date().toISOString();
    const transferState = createTransferStateForCareer(clubId);
    const newSave: LocalCareerSave = {
      id: createLocalId(),
      name: `${managerName} — ${club.documented.name}`,
      createdAt: now,
      updatedAt: now,
      managerName,
      clubId,
      careerSeed: `${clubId}:${now}`,
      tactics: createTactics(formation),
      lineup: buildAutoLineup(clubId, formation),
      matchday: 1,
      results: {},
      ...transferState,
    };
    setSaves((previous) => [newSave, ...previous]);
    setLastSimulation(null);
    setActiveSaveId(newSave.id);
    setTab("squad");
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

  const handleDelete = (saveId: string) => {
    setSaves((previous) => previous.filter((save) => save.id !== saveId));
    if (activeSaveId === saveId) {
      setActiveSaveId(null);
      setLastSimulation(null);
    }
  };

  const handleSimulate = () => {
    const current = activeSave;
    if (!current || isSimulating || current.matchday > totalMatchdays) return;
    setIsSimulating(true);
    try {
      const simulation = simulateLocalMatchday({
        fixtures,
        matchday: current.matchday,
        userClubId: current.clubId,
        userTactics: current.tactics,
        userLineup: current.lineup,
        seed: current.careerSeed,
        playerClubs: current.playerClubs,
      });
      setSaves((previous) =>
        previous.map((save) => {
          if (save.id !== current.id) return save;
          let updated: LocalCareerSave = {
            ...save,
            matchday: current.matchday + 1,
            results: { ...save.results, ...simulation.results },
            updatedAt: new Date().toISOString(),
          };
          if (updated.matchday > totalMatchdays) {
            updated = expireUserContracts(updated);
          } else {
            updated = generateIncomingOffers(updated);
          }
          return updated;
        }),
      );
      setLastSimulation({
        matchday: current.matchday,
        detail: simulation.userDetail,
      });
    } catch (error) {
      console.error("[serie-a] Match simulation failed:", error);
      alert("Simulazione non riuscita. Riprova.");
    } finally {
      setIsSimulating(false);
    }
  };

  if (!activeSave || !activeClub) {
    return (
      <CareerLanding
        saves={saves}
        totalMatchdays={totalMatchdays}
        onStart={handleStart}
        onLoad={(saveId) => {
          setActiveSaveId(saveId);
          setLastSimulation(null);
          setTab("matchday");
        }}
        onDelete={handleDelete}
      />
    );
  }

  return (
    <div className="min-h-screen bg-gray-100 text-gray-900 dark:bg-navy-900 dark:text-gray-100">
      <header className="sticky top-0 z-20 border-b border-gray-200 bg-white/95 backdrop-blur dark:border-navy-600 dark:bg-navy-800/95">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
          <button
            type="button"
            onClick={() => {
              setActiveSaveId(null);
              setLastSimulation(null);
            }}
            aria-label="Torna alle carriere"
            className="rounded-lg p-2 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-navy-700 dark:hover:text-gray-200"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <ClubBadge club={activeClub} size="md" />
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-heading text-base font-bold uppercase tracking-wide sm:text-lg">
              {activeClub.documented.name}
            </h1>
            <p className="truncate text-xs text-gray-500 dark:text-gray-400">
              Serie A 2026/27 · Mister {activeSave.managerName}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p className="font-heading text-sm font-bold uppercase tracking-wide">
              {activeSave.matchday > totalMatchdays
                ? "Stagione conclusa"
                : `Giornata ${activeSave.matchday}/${totalMatchdays}`}
            </p>
            <p className="text-[10px] uppercase tracking-wide text-gray-400">
              Salvataggio automatico
            </p>
          </div>
        </div>
        <nav
          aria-label="Sezioni carriera"
          className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-3 pb-2"
        >
          {TABS.map((tabItem) => {
            const Icon = tabItem.icon;
            const active = tab === tabItem.id;
            return (
              <button
                key={tabItem.id}
                type="button"
                onClick={() => setTab(tabItem.id)}
                aria-current={active ? "page" : undefined}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
                  active
                    ? "bg-primary-500 text-white shadow-sm"
                    : "text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-navy-700"
                }`}
              >
                <Icon className="h-4 w-4" /> {tabItem.label}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6">
        {tab === "squad" && (
          <SquadTab
            clubId={activeSave.clubId}
            playerClubs={activeSave.playerClubs}
          />
        )}

        {tab === "tactics" && (
          <TacticsTab
            clubId={activeSave.clubId}
            playerClubs={activeSave.playerClubs}
            tactics={activeSave.tactics}
            lineup={activeSave.lineup}
            onSave={updateActiveSave}
          />
        )}

        {tab === "market" && (
          <MarketTab save={activeSave} onReplaceSave={replaceActiveSave} />
        )}

        {tab === "matchday" && (
          <MatchdayTab
            save={activeSave}
            fixtures={fixtures}
            totalMatchdays={totalMatchdays}
            isSimulating={isSimulating}
            lastSimulation={lastSimulation}
            onSimulate={handleSimulate}
            onExitToLanding={() => {
              setActiveSaveId(null);
              setLastSimulation(null);
            }}
          />
        )}

        {tab === "standings" && (
          <StandingsTab
            fixtures={fixtures}
            results={activeSave.results}
            userClubId={activeSave.clubId}
          />
        )}

        <footer className="mt-10 border-t border-gray-200 pt-4 text-[11px] leading-relaxed text-gray-400 dark:border-navy-600">
          <p>
            Dati documentati: Wikipedia (CC BY-SA 4.0) e Wikidata (CC0 1.0). Ruoli,
            attributi, valore di mercato e ingaggi sono stime del progetto
            (heuristic-v1), non dati ufficiali. Snapshot dati:{" "}
            {DATASET_MANIFEST.snapshotDate}.
          </p>
          <p className="mt-1">
            I salvataggi sono locali (solo su questo dispositivo). Motore:{" "}
            <code>src/engine</code> v0.1.
          </p>
        </footer>
      </main>
    </div>
  );
}
