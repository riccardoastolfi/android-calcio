import { useState } from "react";

export const GUIDE_STORAGE_KEY = "ofm.serieA202627.guideSeen.v1";

interface GuideStep {
  title: string;
  text: string;
}

const STEPS: readonly GuideStep[] = [
  {
    title: "Benvenuto in panchina",
    text: "Alleni una squadra di Serie A, Serie B o di un campionato estero nel 2026/27. Il tuo obiettivo stagionale è nella scheda Carriera. Tutto si salva in locale su questo dispositivo: puoi chiudere e riprendere quando vuoi.",
  },
  {
    title: "Gioca la giornata",
    text: "Nella scheda Partita scegli la formazione, imposti la tattica e simuli o giochi la partita. Dopo la giornata arrivano risultati, classifica e report.",
  },
  {
    title: "Squadra e allenamento",
    text: "Nella scheda Squadra trovi il valore della rosa e il report settimanale: chi cresce, chi cala e chi si affatica. Usa «Sistema formazione» per un undici completo e senza titolari fuori ruolo.",
  },
  {
    title: "Mercato e trattative",
    text: "In Mercato filtra per valore ed età oppure apri «Consigliati per te». Nelle trattative il club ha pazienza: può controproporre, abbassare o alzare la richiesta, e chiudere tutto se lo irriti. A volte arriva un'offerta non richiesta per un tuo big.",
  },
  {
    title: "Classifica, coppe e carriera",
    text: "Classifica, Coppe e Carriera raccolgono trofei, storico stagioni e record. Se non sai cosa fare apri «Cosa fare?» in alto; per rivedere questa guida usa il pulsante «Guida».",
  },
];

interface GuideModalProps {
  onClose: () => void;
}

/** Short first-career guide shown once per browser. */
export default function GuideModal({ onClose }: GuideModalProps) {
  const [step, setStep] = useState(0);
  const current = STEPS[step];
  const isLast = step === STEPS.length - 1;

  return (
    <div
      className="cm-modal-backdrop cm-reminders-backdrop"
      role="presentation"
      onClick={onClose}
    >
      <div
        className="cm-modal cm-reminders-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Guida alla prima carriera"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="cm-reminders-head">
          <div className="min-w-0">
            <h2>Guida alla prima carriera</h2>
            <p className="cm-reminders-sub">
              Android Calcio 2026/27 · passo {step + 1} di {STEPS.length}
            </p>
          </div>
          <button type="button" className="cm-btn cm-btn-sm" onClick={onClose}>
            Chiudi
          </button>
        </div>
        <ul className="cm-reminders-list">
          <li className="cm-reminder-item is-info">
            <div className="cm-reminder-text">
              <strong>{current.title}</strong>
              <span>{current.text}</span>
            </div>
          </li>
        </ul>
        <div
          className="flex items-center justify-between gap-2"
          style={{ marginTop: 10 }}
        >
          <div className="flex items-center gap-1" aria-hidden="true">
            {STEPS.map((item, index) => (
              <span
                key={item.title}
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 999,
                  background: index === step ? "#f2c14e" : "#3d4b3a",
                }}
              />
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {step > 0 && (
              <button
                type="button"
                className="cm-btn cm-btn-sm"
                onClick={() => setStep((value) => Math.max(0, value - 1))}
              >
                Indietro
              </button>
            )}
            {!isLast ? (
              <button
                type="button"
                className="cm-btn cm-btn-gold cm-btn-sm"
                onClick={() => setStep((value) => Math.min(STEPS.length - 1, value + 1))}
              >
                Avanti
              </button>
            ) : (
              <button
                type="button"
                className="cm-btn cm-btn-gold cm-btn-sm"
                onClick={onClose}
              >
                Inizia
              </button>
            )}
          </div>
        </div>
        <p className="cm-note" style={{ margin: 0 }}>
          Puoi riaprire questa guida con il pulsante «Guida» in alto.
        </p>
      </div>
    </div>
  );
}
