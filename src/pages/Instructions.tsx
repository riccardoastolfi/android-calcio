import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft } from "lucide-react";
import { DATASET_MANIFEST } from "../local/dataset";
import "../seriea-cm.css";

/** Full instructions and credits page (route /guida). */
export default function Instructions() {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const returnTo = (location.state as { from?: string } | null)?.from || "/";

  return (
    <div className="cm-app">
      <header className="cm-topbar">
        <div className="cm-topbar-inner">
          <div className="cm-top-meta">
            <button
              type="button"
              className="cm-btn cm-btn-sm"
              onClick={() => navigate(returnTo)}
              aria-label="Torna indietro"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Indietro
            </button>
            <strong>Istruzioni e crediti</strong>
            Android Calcio 2026/27
          </div>
          <div className="cm-titlebar">
            <h1>Istruzioni e crediti</h1>
            <p>Come si gioca · fonti dati e licenze</p>
          </div>
          <div className="cm-top-meta right">
            <img
              className="cm-brand-logo"
              src="/android-calcio-logo.svg"
              alt="Android Calcio"
            />
          </div>
        </div>
      </header>

      <main className="cm-doc">
        <section className="cm-panel">
          <div className="cm-panel-head">
            Come si gioca <small>Dalla panchina alla partita</small>
          </div>
          <div className="cm-panel-body">
            <ol className="cm-doc-list">
              <li>
                <strong>Inizia una carriera.</strong> Scegli il nome del mister,
                il campionato (Serie A, Serie B o un campionato estero) e la
                squadra. La carriera si salva da sola su questo dispositivo.
              </li>
              <li>
                <strong>Prepara la squadra.</strong> In «Squadra» trovi
                formazione, allenamento e Primavera. In «Tattica» scegli modulo
                e stile di gioco. Il pulsante «Sistema formazione» mette in campo
                un undici completo e senza fuori ruolo.
              </li>
              <li>
                <strong>Gioca la giornata.</strong> In «Partita» scegli come
                giocare: «Gioca la partita» (vista dall'alto: frecce o levetta
                per muoverti, Z per il passaggio, X per il tiro, C per la
                scivolata), «Telecronaca» (partita scritta, con cambi
                all'intervallo e al 60') oppure «Simula senza guardare»
                (risultato subito). Le altre partite della giornata si giocano
                da sole.
              </li>
              <li>
                <strong>Vivi il club.</strong> Prima del fischio d'inizio puoi
                parlare con i giocatori e rispondere alla conferenza stampa: il
                morale pesa sul rendimento. In «Club» scegli il ritiro estivo e
                le amichevoli.
              </li>
              <li>
                <strong>Segui la stagione.</strong> Dopo la giornata trovi
                risultati, classifica, voti e il riepilogo. Il pulsante «Cosa
                fare?» in alto suggerisce la prossima mossa; «Guida» apre un
                riepilogo breve delle regole.
              </li>
              <li>
                <strong>Mercato e contratti.</strong> In «Mercato» compri, vendi,
                rinnovi e cerchi svincolati. Il club venditore può controproporre
                o chiudere la trattativa se perde la pazienza.
              </li>
            </ol>
          </div>
        </section>

        <section className="cm-panel">
          <div className="cm-panel-head">
            Le sezioni <small>Cosa trovi in ogni scheda</small>
          </div>
          <div className="cm-panel-body">
            <ul className="cm-doc-list">
              <li>
                <strong>Partita</strong> — prossima partita, report avversario,
                meteo e tifosi, conferenza stampa, obiettivo stagionale,
                risultati e voti, «Vita del club».
              </li>
              <li>
                <strong>Squadra</strong> — statistiche, formazione titolare,
                allenamento settimanale e individuale, report allenamento,
                Primavera.
              </li>
              <li>
                <strong>Tattica</strong> — formazione in campo, modulo e stile
                di gioco.
              </li>
              <li>
                <strong>Mercato</strong> — voci di mercato, ultime operazioni,
                contratti e scadenze, svincolati, consigliati per te.
              </li>
              <li>
                <strong>Coppe</strong> — coppa nazionale, coppe europee e
                supercoppe. I turni si giocano con telecronaca, partita Arcade o
                simulazione; in caso di parità si va ai rigori.
              </li>
              <li>
                <strong>Classifica</strong> — classifica, marcatori, assist,
                miglior difesa, cartellini, storico stagioni e albo d'oro.
              </li>
              <li>
                <strong>Mondo</strong> — classifiche, risultati e coppe degli
                altri campionati.
              </li>
              <li>
                <strong>Club</strong> — ritiro estivo e amichevoli, staff del
                club, bilancio.
              </li>
              <li>
                <strong>Carriera</strong> — obiettivo, livello del mister,
                avatar, stadio e tifosi, personalizza club, Nazionale, Album dei
                campioni, bacheca, offerte di lavoro, storico e obiettivi.
              </li>
            </ul>
          </div>
        </section>

        <section className="cm-panel">
          <div className="cm-panel-head">
            Derby, coppe e sorprese <small>Gli extra della carriera</small>
          </div>
          <div className="cm-panel-body">
            <ul className="cm-doc-list">
              <li>
                <strong>Derby</strong> — contro la tua rivale lo stadio è pieno
                e il risultato pesa molto sull'umore dei tifosi.
              </li>
              <li>
                <strong>Supercoppe</strong> — a inizio stagione si giocano la
                Supercoppa nazionale e la Supercoppa Europea.
              </li>
              <li>
                <strong>Nazionale</strong> — in «Carriera» la federazione può
                offrirti di allenare una nazionale per Europei o Mondiali.
              </li>
              <li>
                <strong>Album dei campioni</strong> — ogni avversario affrontato
                entra nell'album con le sue figurine. Derby, squadre più forti e
                grandi vittorie danno figurine rare e leggendarie.
              </li>
              <li>
                <strong>Vita del club</strong> — dopo le giornate arrivano eventi
                a sorpresa.
              </li>
              <li>
                <strong>Calci piazzati</strong> — nella partita Arcade rigori e
                punizioni pericolose fermano il gioco: scegli sinistra, centro o
                destra e il portiere prova a indovinare. Se un turno di coppa
                finisce in parità, tiri tu i rigori.
              </li>
            </ul>
          </div>
        </section>

        <section className="cm-panel">
          <div className="cm-panel-head">
            Salvataggi <small>Dove finisce la carriera</small>
          </div>
          <div className="cm-panel-body">
            <ul className="cm-doc-list">
              <li>
                La carriera si salva da sola nel browser, solo su questo
                dispositivo.
              </li>
              <li>
                Nella pagina iniziale «Esporta» crea un file JSON di backup;
                «Importa da file» lo riporta su un altro dispositivo o browser.
              </li>
              <li>
                Se cancelli i dati del browser, i salvataggi spariscono: tieni
                un backup.
              </li>
              <li>
                L'icona ingranaggio apre le impostazioni: tema, lingua,
                dimensione del testo, suoni e altro.
              </li>
            </ul>
          </div>
        </section>

        <section className="cm-panel">
          <div className="cm-panel-head">
            Crediti <small>Progetto, dati e licenze</small>
          </div>
          <div className="cm-panel-body">
            <ul className="cm-doc-credits">
              <li>
                <strong>Progetto</strong> — Android Calcio 2026/27 (
                {t("app.version")}) nasce da OpenFoot Manager (
                <a
                  href="https://github.com/leb90/OpenFoot"
                  target="_blank"
                  rel="noreferrer"
                >
                  github.com/leb90/OpenFoot
                </a>
                ), software libero con licenza GNU GPL v3. Il codice di Android
                Calcio è su{" "}
                <a
                  href="https://github.com/riccardoastolfi/android-calcio"
                  target="_blank"
                  rel="noreferrer"
                >
                  github.com/riccardoastolfi/android-calcio
                </a>
                , con la stessa licenza.
              </li>
              <li>
                <strong>Dati</strong> — Wikipedia contributors (CC BY-SA 4.0) e
                Wikidata contributors (CC0 1.0). Snapshot:{" "}
                {DATASET_MANIFEST.snapshotDate}. Ruoli, attributi, forza rosa,
                valore di mercato e ingaggi sono stime del progetto
                (heuristic-v2).
              </li>
              <li>
                <strong>Licenze</strong> —{" "}
                <a
                  href="https://creativecommons.org/licenses/by-sa/4.0/"
                  target="_blank"
                  rel="noreferrer"
                >
                  CC BY-SA 4.0
                </a>
                ,{" "}
                <a
                  href="https://creativecommons.org/publicdomain/zero/1.0/"
                  target="_blank"
                  rel="noreferrer"
                >
                  CC0 1.0
                </a>{" "}
                e{" "}
                <a
                  href="https://www.gnu.org/licenses/gpl-3.0.html"
                  target="_blank"
                  rel="noreferrer"
                >
                  GNU GPL v3
                </a>
                .
              </li>
              <li>
                <strong>Librerie</strong> — React, Vite, TypeScript e Tailwind
                CSS; icone lucide-react (ISC); bandiere country-flag-icons
                (MIT); font Barlow Condensed e Inter da Fontsource (SIL OFL
                1.1).
              </li>
              <li>
                <strong>Grafica e audio</strong> — la sigla, le sue immagini, il
                brano musicale e l'icona del gioco sono creati per il progetto.
              </li>
            </ul>
          </div>
        </section>

        <div className="cm-doc-actions">
          <button
            type="button"
            className="cm-btn cm-btn-gold"
            onClick={() => navigate(returnTo)}
          >
            <ArrowLeft className="h-4 w-4" /> Torna indietro
          </button>
        </div>
      </main>

      <footer className="cm-bottombar">
        <div className="cm-bottombar-inner">
          <span>
            <strong>Android Calcio</strong> · Istruzioni e crediti
          </span>
          <span>
            Dati: Wikipedia (CC BY-SA 4.0) e Wikidata (CC0 1.0) · Snapshot{" "}
            {DATASET_MANIFEST.snapshotDate}
          </span>
        </div>
      </footer>
    </div>
  );
}
