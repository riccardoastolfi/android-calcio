import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { PlusCircle, Settings, Trash2 } from "lucide-react";
import { DATASET_MANIFEST, SERIE_A_CLUBS } from "../../local/dataset";
import type { LocalCareerSave } from "../../local/storage";
import ClubBadge from "./ClubBadge";
import { formatUpdatedAt } from "./helpers";

interface CareerLandingProps {
  saves: readonly LocalCareerSave[];
  totalMatchdays: number;
  onStart: (managerName: string, clubId: string) => void;
  onLoad: (saveId: string) => void;
  onDelete: (saveId: string) => void;
}

export default function CareerLanding({
  saves,
  totalMatchdays,
  onStart,
  onLoad,
  onDelete,
}: CareerLandingProps) {
  const navigate = useNavigate();
  const [managerName, setManagerName] = useState("");
  const [selectedClubId, setSelectedClubId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const clubNameOf = (clubId: string) =>
    SERIE_A_CLUBS.find((club) => club.id === clubId)?.documented.name ?? clubId;

  const handleStart = () => {
    if (!selectedClubId) return;
    onStart(managerName.trim() || "Mister", selectedClubId);
  };

  return (
    <div className="min-h-screen bg-gray-100 text-gray-900 dark:bg-navy-900 dark:text-gray-100">
      <header className="sticky top-0 z-20 border-b border-gray-200 bg-white/95 backdrop-blur dark:border-navy-600 dark:bg-navy-800/95">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <h1 className="font-heading text-lg font-bold uppercase tracking-wide">
              Serie A 2026/27
            </h1>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Carriera locale con dati reali, motore locale e calciomercato
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate("/settings", { state: { from: "/" } })}
            aria-label="Impostazioni"
            className="rounded-lg p-2 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-navy-700 dark:hover:text-gray-200"
          >
            <Settings className="h-5 w-5" />
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-8 px-4 py-6">
        {saves.length > 0 && (
          <section>
            <h2 className="mb-3 font-heading text-sm font-bold uppercase tracking-wide text-gray-600 dark:text-gray-300">
              Carriere salvate
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {saves.map((save) => {
                const club = SERIE_A_CLUBS.find((item) => item.id === save.clubId);
                const seasonOver = save.matchday > totalMatchdays;
                return (
                  <div
                    key={save.id}
                    className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-navy-600 dark:bg-navy-800"
                  >
                    <div className="flex items-start gap-3">
                      {club && <ClubBadge club={club} size="lg" />}
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{save.name}</p>
                        <p className="truncate text-xs text-gray-500 dark:text-gray-400">
                          {clubNameOf(save.clubId)} · Mister {save.managerName}
                        </p>
                        <p className="mt-0.5 text-xs text-gray-400">
                          {seasonOver
                            ? "Stagione conclusa"
                            : `Giornata ${save.matchday} di ${totalMatchdays}`}{" "}
                          · {formatUpdatedAt(save.updatedAt)}
                        </p>
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onLoad(save.id)}
                        className="rounded-lg bg-primary-500 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-white shadow-sm transition-colors hover:bg-primary-600"
                      >
                        Carica
                      </button>
                      {confirmDeleteId === save.id ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              onDelete(save.id);
                              setConfirmDeleteId(null);
                            }}
                            className="rounded-lg bg-red-500 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-red-600"
                          >
                            Conferma eliminazione
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-600 transition-colors hover:bg-gray-50 dark:border-navy-600 dark:text-gray-300 dark:hover:bg-navy-700"
                          >
                            Annulla
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(save.id)}
                          aria-label={`Elimina ${save.name}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-600 transition-colors hover:border-red-300 hover:text-red-600 dark:border-navy-600 dark:text-gray-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Elimina
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-navy-600 dark:bg-navy-800">
          <h2 className="font-heading text-lg font-bold uppercase tracking-wide">
            Nuova carriera
          </h2>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Scegli il nome del mister e una delle 20 squadre della Serie A 2026/27.
          </p>

          <label className="mt-4 block max-w-sm">
            <span className="mb-1 block text-xs font-semibold text-gray-500 dark:text-gray-400">
              Nome del mister
            </span>
            <input
              value={managerName}
              onChange={(event) => setManagerName(event.target.value)}
              maxLength={40}
              placeholder="Mister"
              className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 dark:border-navy-600 dark:bg-navy-700 dark:text-gray-100"
            />
          </label>

          <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {SERIE_A_CLUBS.map((club) => {
              const selected = selectedClubId === club.id;
              return (
                <button
                  key={club.id}
                  type="button"
                  onClick={() => setSelectedClubId(club.id)}
                  aria-pressed={selected}
                  className={`flex items-center gap-3 rounded-xl border p-3 text-left transition-all ${
                    selected
                      ? "border-primary-500 bg-primary-50 ring-2 ring-primary-500/40 dark:bg-primary-500/10"
                      : "border-gray-200 bg-white hover:border-primary-300 dark:border-navy-600 dark:bg-navy-800 dark:hover:border-primary-500/50"
                  }`}
                >
                  <ClubBadge club={club} size="md" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">
                      {club.documented.name}
                    </span>
                    <span className="block truncate text-[11px] text-gray-500 dark:text-gray-400">
                      {club.documented.city} · {club.documented.stadium}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-xs font-bold tabular-nums">
                      {club.estimated.squadStrength.toFixed(1)}
                      <span className="text-[10px] font-normal text-gray-400">/20</span>
                    </span>
                    <span className="block text-[9px] uppercase tracking-wide text-gray-400">
                      Stima
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            disabled={!selectedClubId}
            onClick={handleStart}
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary-500 px-4 py-3 font-heading text-base font-bold uppercase tracking-wide text-white shadow transition-colors hover:bg-primary-600 disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto"
          >
            <PlusCircle className="h-5 w-5" /> Inizia carriera
          </button>
        </section>

        <p className="text-[11px] leading-relaxed text-gray-400">
          Dati documentati: Wikipedia (CC BY-SA 4.0) e Wikidata (CC0 1.0). Ruoli,
          attributi, forza rosa, valore di mercato e ingaggi sono stime del
          progetto (heuristic-v1). Snapshot dati: {DATASET_MANIFEST.snapshotDate}.
          I salvataggi restano solo su questo dispositivo.
        </p>
      </main>
    </div>
  );
}
