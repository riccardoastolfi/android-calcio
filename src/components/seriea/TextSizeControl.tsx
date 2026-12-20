import { useEffect, useState } from "react";

type TextSize = "small" | "medium" | "large";

const STORAGE_KEY = "ofm.textSize";

const OPTIONS: readonly { id: TextSize; label: string; aria: string }[] = [
  { id: "small", label: "A−", aria: "Testo piccolo" },
  { id: "medium", label: "A", aria: "Testo normale" },
  { id: "large", label: "A+", aria: "Testo grande" },
];

function loadTextSize(): TextSize {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === "small" || raw === "medium" || raw === "large") return raw;
  } catch {
    // localStorage can be unavailable (private mode, blocked storage).
  }
  return "medium";
}

function applyTextSize(size: TextSize): void {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.cmTextSize = size;
}

export default function TextSizeControl({ compact = false }: { compact?: boolean }) {
  const [size, setSize] = useState<TextSize>(loadTextSize);

  useEffect(() => {
    applyTextSize(size);
    try {
      window.localStorage.setItem(STORAGE_KEY, size);
    } catch {
      // Ignore storage errors.
    }
  }, [size]);

  return (
    <span
      className={`cm-textsize${compact ? " is-compact" : ""}`}
      role="group"
      aria-label="Dimensione testo"
    >
      <span className="cm-textsize-label">Testo</span>
      {OPTIONS.map((option) => (
        <button
          key={option.id}
          type="button"
          aria-label={option.aria}
          aria-pressed={size === option.id}
          title={option.aria}
          onClick={() => setSize(option.id)}
          className={`cm-textsize-btn${size === option.id ? " is-active" : ""}`}
        >
          {option.label}
        </button>
      ))}
    </span>
  );
}
