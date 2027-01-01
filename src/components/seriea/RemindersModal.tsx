import type { CareerReminder } from "../../local/reminders";

interface RemindersModalProps {
  reminders: readonly CareerReminder[];
  subtitle: string;
  competitionLabel?: string;
  onGo: (reminder: CareerReminder) => void;
  onClose: () => void;
}

/** Popup that lists what the manager can do next in the career. */
export default function RemindersModal({
  reminders,
  subtitle,
  competitionLabel = "Serie A",
  onGo,
  onClose,
}: RemindersModalProps) {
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
        aria-label="Cosa fare adesso"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="cm-reminders-head">
          <div className="min-w-0">
            <h2>Cosa fare adesso</h2>
            <p className="cm-reminders-sub">
              {competitionLabel} · {subtitle}
            </p>
          </div>
          <button type="button" className="cm-btn cm-btn-sm" onClick={onClose}>
            Chiudi
          </button>
        </div>
        <ul className="cm-reminders-list">
          {reminders.map((reminder) => (
            <li
              key={reminder.id}
              className={`cm-reminder-item is-${reminder.tone}`}
            >
              <div className="cm-reminder-text">
                <strong>{reminder.title}</strong>
                <span>{reminder.detail}</span>
              </div>
              <button
                type="button"
                className={`cm-btn cm-btn-sm${reminder.tone === "warning" ? " cm-btn-gold" : ""}`}
                onClick={() => onGo(reminder)}
              >
                {reminder.actionLabel}
              </button>
            </li>
          ))}
        </ul>
        <p className="cm-note" style={{ margin: 0 }}>
          Puoi riaprire questo elenco con il pulsante «Cosa fare?» in alto.
        </p>
      </div>
    </div>
  );
}
