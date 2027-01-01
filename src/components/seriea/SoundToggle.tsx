import { useEffect, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { isMatchSoundEnabled, setMatchSoundEnabled } from "../../lib/matchAudio";

/** Button that turns the match sounds on or off (saved on the device). */
export default function SoundToggle() {
  const [enabled, setEnabled] = useState<boolean>(() => isMatchSoundEnabled());

  useEffect(() => {
    setEnabled(isMatchSoundEnabled());
  }, []);

  const toggle = () => {
    const next = !enabled;
    setMatchSoundEnabled(next);
    setEnabled(next);
  };

  return (
    <button
      type="button"
      className="cm-btn cm-btn-sm"
      onClick={toggle}
      aria-pressed={enabled}
      aria-label={enabled ? "Disattiva i suoni della partita" : "Attiva i suoni della partita"}
      title={enabled ? "Suoni partita: attivi" : "Suoni partita: disattivati"}
    >
      {enabled ? (
        <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
      ) : (
        <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
      )}{" "}
      {enabled ? "Suoni" : "Muto"}
    </button>
  );
}
