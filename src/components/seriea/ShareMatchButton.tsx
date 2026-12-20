import { useState } from "react";
import { Share2 } from "lucide-react";
import { shareMatchCard, type MatchShareData } from "./shareCard";

export default function ShareMatchButton({
  data,
  className = "cm-btn cm-btn-sm",
}: {
  data: MatchShareData;
  className?: string;
}) {
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleClick = async () => {
    if (busy) return;
    setBusy(true);
    setStatus(null);
    const outcome = await shareMatchCard(data);
    setBusy(false);
    setStatus(
      outcome === "shared"
        ? "Scheda condivisa."
        : outcome === "downloaded"
          ? "Scheda salvata come immagine."
          : outcome === "cancelled"
            ? "Condivisione annullata."
            : "Impossibile creare la scheda.",
    );
  };

  return (
    <span className="cm-share">
      <button
        type="button"
        onClick={handleClick}
        disabled={busy}
        className={className}
      >
        <Share2 className="h-3.5 w-3.5" /> {busy ? "Preparazione…" : "Condividi scheda"}
      </button>
      {status && (
        <span className="cm-note" role="status" style={{ margin: 0 }}>
          {status}
        </span>
      )}
    </span>
  );
}
