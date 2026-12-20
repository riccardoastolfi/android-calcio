import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Download, PlusCircle, Settings, Trash2, Upload } from "lucide-react";
import { DATASET_MANIFEST, SERIE_A_CLUBS } from "../../local/dataset";
import { formatSeasonLabel } from "../../local/fixtures";
import {
  parseCareerImport,
  serializeCareerExport,
  type LocalCareerSave,
} from "../../local/storage";
import ClubBadge from "./ClubBadge";
import TextSizeControl from "./TextSizeControl";
import { formatUpdatedAt } from "./helpers";

interface CareerLandingProps {
  saves: readonly LocalCareerSave[];
  totalMatchdays: number;
  onStart: (managerName: string, clubId: string) => void;
  onLoad: (saveId: string) => void;
  onDelete: (saveId: string) => void;
  onImport: (saves: LocalCareerSave[]) => void;
}

export default function CareerLanding({
  saves,
  totalMatchdays,
  onStart,
  onLoad,
  onDelete,
  onImport,
}: CareerLandingProps) {
  const navigate = useNavigate();
  const [managerName, setManagerName] = useState("");
  const [selectedClubId, setSelectedClubId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [importMessage, setImportMessage] = useState<{
    tone: "success" | "danger";
    text: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleExport = (save: LocalCareerSave) => {
    try {
      const blob = new Blob([serializeCareerExport(save)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `android-calcio-${save.clubId}-${formatSeasonLabel(
        save.season ?? 1,
      ).replace("/", "-")}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setImportMessage({
        tone: "success",
        text: `File esportato: ${save.name}.`,
      });
    } catch {
      setImportMessage({ tone: "danger", text: "Esportazione non riuscita." });
    }
  };

  const handleImportFile = async (file: File) => {
    try {
      const imported = parseCareerImport(await file.text());
      onImport(imported);
      setImportMessage({
        tone: "success",
        text: `Importate ${imported.length} ${imported.length === 1 ? "carriera" : "carriere"}.`,
      });
    } catch (error) {
      setImportMessage({
        tone: "danger",
        text: error instanceof Error ? error.message : "Importazione non riuscita.",
      });
    }
  };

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
            <strong>Android Calcio</strong>
            <div className="cm-top-actions">
              <TextSizeControl compact />
              <button
                type="button"
                onClick={() => navigate("/settings", { state: { from: "/" } })}
                aria-label="Impostazioni"
                className="cm-icon-btn"
              >
                <Settings className="h-4 w-4" />
              </button>
            </div>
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
              <div className="cm-table-wrap cm-desktop-only">
                <table className="cm-table cm-landing-saves-table">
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
                              <SaveActions
                                save={save}
                                confirming={confirmDeleteId === save.id}
                                onLoad={() => onLoad(save.id)}
                                onExport={() => handleExport(save)}
                                onDelete={() => {
                                  onDelete(save.id);
                                  setConfirmDeleteId(null);
                                }}
                                onAskDelete={() => setConfirmDeleteId(save.id)}
                                onCancelDelete={() => setConfirmDeleteId(null)}
                              />
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="cm-mobile-cards">
                {saves.map((save) => {
                  const club = SERIE_A_CLUBS.find(
                    (item) => item.id === save.clubId,
                  );
                  const seasonOver = save.matchday > totalMatchdays;
                  const seasonLabel = formatSeasonLabel(save.season ?? 1);
                  return (
                    <div key={save.id} className="cm-mobile-card">
                      <div className="cm-mobile-card-head">
                        {club && <ClubBadge club={club} size="sm" />}
                        <strong>{clubNameOf(save.clubId)}</strong>
                        <span className="cm-mobile-card-meta">
                          Mister {save.managerName}
                        </span>
                      </div>
                      <p className="cm-mobile-card-line">
                        <strong>{seasonLabel}</strong> ·{" "}
                        {seasonOver
                          ? "Stagione conclusa"
                          : `Giornata ${save.matchday} di ${totalMatchdays}`}
                      </p>
                      <p className="cm-mobile-card-line">
                        Salvato: {formatUpdatedAt(save.updatedAt)}
                      </p>
                      <div className="cm-mobile-card-actions">
                        <SaveActions
                          save={save}
                          confirming={confirmDeleteId === save.id}
                          onLoad={() => onLoad(save.id)}
                          onExport={() => handleExport(save)}
                          onDelete={() => {
                            onDelete(save.id);
                            setConfirmDeleteId(null);
                          }}
                          onAskDelete={() => setConfirmDeleteId(save.id)}
                          onCancelDelete={() => setConfirmDeleteId(null)}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <section className="cm-panel">
            <div className="cm-panel-head">
              Backup salvataggi <small>Esporta o importa un file</small>
            </div>
            <div className="cm-panel-body">
              <p className="cm-note" style={{ margin: 0 }}>
                Salva una carriera in un file JSON e ripristinala su un altro
                dispositivo o dopo aver cambiato browser. Il file resta sul tuo
                dispositivo.
              </p>
              <div
                className="flex flex-wrap items-center gap-2"
                style={{ marginTop: 8 }}
              >
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="cm-btn cm-btn-gold"
                >
                  <Upload className="h-4 w-4" /> Importa da file
                </button>
                <span className="cm-note" style={{ margin: 0 }}>
                  Per salvare una carriera, usa «Esporta» nella sua scheda.
                </span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  aria-label="Scegli file di backup"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) void handleImportFile(file);
                  }}
                />
              </div>
              {importMessage && (
                <div
                  className={`cm-banner cm-banner-${importMessage.tone}`}
                  role="status"
                  style={{ marginTop: 8 }}
                >
                  {importMessage.text}
                </div>
              )}
            </div>
          </section>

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

              <div className="cm-table-wrap cm-club-picker cm-desktop-only">
                <table className="cm-table cm-club-table">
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
                className="cm-mobile-clubs"
                role="group"
                aria-label="Scegli una squadra"
              >
                {SERIE_A_CLUBS.map((club) => {
                  const selected = selectedClubId === club.id;
                  return (
                    <button
                      key={club.id}
                      type="button"
                      onClick={() => setSelectedClubId(club.id)}
                      aria-pressed={selected}
                      className={`cm-mobile-club${selected ? " is-selected" : ""}`}
                    >
                      <ClubBadge club={club} size="sm" />
                      <span className="cm-mobile-club-info">
                        <strong>{club.documented.name}</strong>
                        <small>{club.documented.city}</small>
                      </span>
                      <span className="cm-mobile-club-strength">
                        {club.estimated.squadStrength.toFixed(1)}
                        <small>/20</small>
                      </span>
                    </button>
                  );
                })}
              </div>

              <div
                className="cm-start-row flex flex-wrap items-center gap-3"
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
            <strong>Android Calcio</strong> · Serie A 2026/27
          </span>
          <span>Salvataggi locali · Motore: src/engine v0.1</span>
        </div>
      </footer>
    </div>
  );
}

function SaveActions({
  save,
  confirming,
  onLoad,
  onExport,
  onDelete,
  onAskDelete,
  onCancelDelete,
}: {
  save: LocalCareerSave;
  confirming: boolean;
  onLoad: () => void;
  onExport: () => void;
  onDelete: () => void;
  onAskDelete: () => void;
  onCancelDelete: () => void;
}) {
  return (
    <>
      <button
        type="button"
        onClick={onLoad}
        className="cm-btn cm-btn-gold cm-btn-sm"
      >
        Carica
      </button>
      <button
        type="button"
        onClick={onExport}
        aria-label={`Esporta ${save.name}`}
        className="cm-btn cm-btn-sm"
      >
        <Download className="h-3 w-3" /> Esporta
      </button>
      {confirming ? (
        <>
          <button
            type="button"
            onClick={onDelete}
            className="cm-btn cm-btn-sm"
            style={{ background: "linear-gradient(180deg,#c9564a,#7a221a)" }}
          >
            Conferma
          </button>
          <button
            type="button"
            onClick={onCancelDelete}
            className="cm-btn cm-btn-sm"
          >
            Annulla
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={onAskDelete}
          aria-label={`Elimina ${save.name}`}
          className="cm-btn cm-btn-sm"
        >
          <Trash2 className="h-3 w-3" /> Elimina
        </button>
      )}
    </>
  );
}
