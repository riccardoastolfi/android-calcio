import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { PlusCircle, Settings, Trash2 } from "lucide-react";
import { DATASET_MANIFEST, SERIE_A_CLUBS } from "../../local/dataset";
import { formatSeasonLabel } from "../../local/fixtures";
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

  const selectedClub = selectedClubId
    ? SERIE_A_CLUBS.find((club) => club.id === selectedClubId)
    : undefined;

  const handleStart = () => {
    if (!selectedClubId) return;
    onStart(managerName.trim() || "Mister", selectedClubId);
  };

  return (
    <div className="cm-app">
      <header className="cm-topbar">
        <div className="cm-topbar-inner">
          <div className="cm-top-meta">
            <strong>Stagione 2026/27</strong>
            20 squadre · {totalMatchdays} giornate
          </div>
          <div className="cm-titlebar">
            <h1>Serie A 2026/27</h1>
            <p>Carriera locale · dati reali · calciomercato</p>
          </div>
          <div className="cm-top-meta right">
            <strong>OpenFoot Manager</strong>
            <button
              type="button"
              onClick={() => navigate("/settings", { state: { from: "/" } })}
              aria-label="Impostazioni"
              className="cm-icon-btn"
              style={{ marginTop: 3 }}
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <div className="cm-landing">
        <aside className="cm-sidebar" aria-label="Informazioni">
          <div className="cm-sidebar-section">Menu</div>
          <div className="cm-sidebar-block">
            <strong>Fonti dati</strong>
            Wikipedia (CC BY-SA 4.0)
            <br />
            Wikidata (CC0 1.0)
          </div>
          <div className="cm-sidebar-block">
            <strong>Snapshot dati</strong>
            {DATASET_MANIFEST.snapshotDate}
          </div>
          <div className="cm-sidebar-block">
            <strong>Salvataggi</strong>
            Solo su questo dispositivo
          </div>
          <div className="cm-sidebar-block">
            <strong>Mercato</strong>
            Offerte, rinnovi, scadenze e svincolati
          </div>
        </aside>

        <main className="cm-landing-main">
          {saves.length > 0 && (
            <section className="cm-panel">
              <div className="cm-panel-head">
                Carriere salvate <small>{saves.length}</small>
              </div>
              <div className="cm-table-wrap">
                <table className="cm-table" style={{ minWidth: 620 }}>
                  <thead>
                    <tr>
                      <th>Club</th>
                      <th>Mister</th>
                      <th>Stato</th>
                      <th>Ultimo salvataggio</th>
                      <th className="cm-num">Azioni</th>
                    </tr>
                  </thead>
                  <tbody>
                    {saves.map((save) => {
                      const club = SERIE_A_CLUBS.find(
                        (item) => item.id === save.clubId,
                      );
                      const seasonOver = save.matchday > totalMatchdays;
                      const seasonLabel = formatSeasonLabel(save.season ?? 1);
                      return (
                        <tr key={save.id} className="cm-club-row">
                          <td>
                            <span className="flex items-center gap-2">
                              {club && <ClubBadge club={club} size="sm" />}
                              <span className="font-bold">
                                {clubNameOf(save.clubId)}
                              </span>
                            </span>
                          </td>
                          <td>{save.managerName}</td>
                          <td>
                            {seasonLabel} ·{" "}
                            {seasonOver
                              ? "Stagione conclusa"
                              : `Giornata ${save.matchday} di ${totalMatchdays}`}
                          </td>
                          <td>{formatUpdatedAt(save.updatedAt)}</td>
                          <td>
                            <span className="flex flex-wrap justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => onLoad(save.id)}
                                className="cm-btn cm-btn-gold cm-btn-sm"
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
                                    className="cm-btn cm-btn-sm"
                                    style={{
                                      background:
                                        "linear-gradient(180deg,#c9564a,#7a221a)",
                                    }}
                                  >
                                    Conferma
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="cm-btn cm-btn-sm"
                                  >
                                    Annulla
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(save.id)}
                                  aria-label={`Elimina ${save.name}`}
                                  className="cm-btn cm-btn-sm"
                                >
                                  <Trash2 className="h-3 w-3" /> Elimina
                                </button>
                              )}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <section className="cm-panel">
            <div className="cm-panel-head">
              Nuova carriera{" "}
              <small>Scegli il nome del mister e una delle 20 squadre</small>
            </div>
            <div className="cm-panel-body">
              <label
                className="block"
                style={{ maxWidth: 340, marginBottom: 10 }}
              >
                <span
                  className="block"
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    color: "#d6e4bd",
                    marginBottom: 3,
                    textTransform: "uppercase",
                  }}
                >
                  Nome del mister
                </span>
                <input
                  type="text"
                  value={managerName}
                  onChange={(event) => setManagerName(event.target.value)}
                  maxLength={40}
                  placeholder="Mister"
                  className="w-full"
                />
              </label>

              <div className="cm-table-wrap cm-club-picker">
                <table className="cm-table cm-club-table" style={{ minWidth: 560 }}>
                  <thead>
                    <tr>
                      <th>Club</th>
                      <th>Città</th>
                      <th>Stadio</th>
                      <th className="cm-num">Forza (stima)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {SERIE_A_CLUBS.map((club) => {
                      const selected = selectedClubId === club.id;
                      return (
                        <tr
                          key={club.id}
                          className={`cm-row-click${selected ? " is-selected" : ""}`}
                          onClick={() => setSelectedClubId(club.id)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              setSelectedClubId(club.id);
                            }
                          }}
                          tabIndex={0}
                          role="button"
                          aria-pressed={selected}
                        >
                          <td>
                            <span className="flex items-center gap-2">
                              <ClubBadge club={club} size="sm" />
                              <span className="font-bold">
                                {club.documented.name}
                              </span>
                            </span>
                          </td>
                          <td>{club.documented.city}</td>
                          <td>{club.documented.stadium}</td>
                          <td className="cm-num">
                            {club.estimated.squadStrength.toFixed(1)}/20
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div
                className="flex flex-wrap items-center gap-3"
                style={{ marginTop: 10 }}
              >
                <button
                  type="button"
                  disabled={!selectedClubId}
                  onClick={handleStart}
                  className="cm-btn cm-btn-gold"
                >
                  <PlusCircle className="h-4 w-4" /> Inizia carriera
                </button>
                <span style={{ fontSize: 11, color: "#d6e4bd" }}>
                  {selectedClub
                    ? `${selectedClub.documented.name} · ${selectedClub.documented.stadium}`
                    : "Nessuna squadra selezionata"}
                </span>
              </div>
            </div>
          </section>

          <p className="cm-note" style={{ margin: 0 }}>
            Dati documentati: Wikipedia (CC BY-SA 4.0) e Wikidata (CC0 1.0).
            Ruoli, attributi, forza rosa, valore di mercato e ingaggi sono stime
            del progetto (heuristic-v1). Snapshot dati:{" "}
            {DATASET_MANIFEST.snapshotDate}. I salvataggi restano solo su questo
            dispositivo.
          </p>
        </main>
      </div>

      <footer className="cm-bottombar">
        <div className="cm-bottombar-inner">
          <span>
            <strong>OpenFoot Manager</strong> · Serie A 2026/27
          </span>
          <span>Salvataggi locali · Motore: src/engine v0.1</span>
        </div>
      </footer>
    </div>
  );
}
