import { useState } from "react";
import type { ClubRecord } from "../../data/schema";
import {
  KIT_PATTERNS,
  KIT_PATTERN_LABELS,
  SPONSOR_MAX_LENGTH,
  STADIUM_MAX_LENGTH,
  defaultCustomizationForClub,
  normalizeCustomization,
  type ClubCustomization,
  type KitPattern,
} from "../../local/customization";

interface ClubCustomizationPanelProps {
  club: ClubRecord | undefined;
  customization: ClubCustomization;
  onSave: (customization: ClubCustomization) => void;
}

const COLOR_PRESETS: readonly string[] = [
  "#b91c1c",
  "#dc2626",
  "#f97316",
  "#eab308",
  "#16a34a",
  "#0f766e",
  "#0ea5e9",
  "#1d4ed8",
  "#4338ca",
  "#7c3aed",
  "#be185d",
  "#111827",
  "#f4f4ec",
  "#9ca3af",
];

/** Flat shirt drawing used as live preview of kit and sponsor. */
function ShirtPreview({
  customization,
  abbreviation,
}: {
  customization: ClubCustomization;
  abbreviation: string;
}) {
  const { primary, secondary, pattern } = customization.kit;
  const patternId = `kit-pattern-${pattern}`;
  const clipId = "kit-shirt-clip";
  return (
    <svg
      viewBox="0 0 200 200"
      role="img"
      aria-label={`Anteprima maglia ${abbreviation}`}
      style={{
        width: 150,
        maxWidth: "100%",
        height: "auto",
        filter: "drop-shadow(0 3px 5px rgba(0, 0, 0, 0.45))",
      }}
    >
      <defs>
        <clipPath id={clipId}>
          <path d="M66 22 L34 42 L14 84 L40 98 L52 78 L52 184 L148 184 L148 78 L160 98 L186 84 L166 42 L134 22 Q116 40 100 40 Q84 40 66 22 Z" />
        </clipPath>
        {pattern === "stripes" && (
          <pattern
            id={patternId}
            width="24"
            height="24"
            patternUnits="userSpaceOnUse"
          >
            <rect width="24" height="24" fill={primary} />
            <rect width="12" height="24" fill={secondary} />
          </pattern>
        )}
        {pattern === "hoops" && (
          <pattern
            id={patternId}
            width="24"
            height="24"
            patternUnits="userSpaceOnUse"
          >
            <rect width="24" height="24" fill={primary} />
            <rect y="6" width="24" height="12" fill={secondary} />
          </pattern>
        )}
        {pattern === "sash" && (
          <pattern
            id={patternId}
            width="32"
            height="32"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(35)"
          >
            <rect width="32" height="32" fill={primary} />
            <rect x="12" width="10" height="32" fill={secondary} />
          </pattern>
        )}
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <rect
          x="0"
          y="0"
          width="200"
          height="200"
          fill={pattern === "plain" ? primary : `url(#${patternId})`}
        />
        {customization.sponsor && (
          <>
            <rect
              x="54"
              y="88"
              width="92"
              height="30"
              rx="5"
              fill="rgba(0, 0, 0, 0.35)"
            />
            <text
              x="100"
              y="109"
              textAnchor="middle"
              fontFamily="Tahoma, Verdana, sans-serif"
              fontWeight="800"
              fontSize="14"
              fill="#ffe36a"
            >
              {customization.sponsor}
            </text>
          </>
        )}
        <text
          x="100"
          y="152"
          textAnchor="middle"
          fontFamily="Tahoma, Verdana, sans-serif"
          fontWeight="800"
          fontSize="22"
          fill={secondary}
          stroke="rgba(0, 0, 0, 0.35)"
          strokeWidth="0.6"
        >
          {abbreviation}
        </text>
      </g>
      <path
        d="M66 22 L34 42 L14 84 L40 98 L52 78 L52 184 L148 184 L148 78 L160 98 L186 84 L166 42 L134 22 Q116 40 100 40 Q84 40 66 22 Z"
        fill="none"
        stroke="rgba(0, 0, 0, 0.55)"
        strokeWidth="2.5"
      />
      <path
        d="M66 22 Q84 40 100 40 Q116 40 134 22"
        fill="none"
        stroke="rgba(0, 0, 0, 0.55)"
        strokeWidth="2.5"
      />
    </svg>
  );
}

export default function ClubCustomizationPanel({
  club,
  customization,
  onSave,
}: ClubCustomizationPanelProps) {
  const [draft, setDraft] = useState<ClubCustomization>(customization);
  const [status, setStatus] = useState<string | null>(null);

  const updateKit = (patch: Partial<ClubCustomization["kit"]>) => {
    setDraft((previous) => ({ ...previous, kit: { ...previous.kit, ...patch } }));
    setStatus(null);
  };

  const updateField = (field: "sponsor" | "stadium", value: string) => {
    setDraft((previous) => ({ ...previous, [field]: value }));
    setStatus(null);
  };

  const handleSave = () => {
    const clean = normalizeCustomization(club?.id ?? draft.clubId, draft);
    setDraft(clean);
    onSave(clean);
    setStatus("Personalizzazione salvata.");
  };

  const handleReset = () => {
    const defaults = defaultCustomizationForClub(club?.id ?? draft.clubId);
    setDraft(defaults);
    onSave(defaults);
    setStatus("Personalizzazione riportata ai valori originali.");
  };

  return (
    <div className="space-y-3">
      <div
        className="flex flex-wrap items-center gap-4"
        style={{ alignItems: "flex-start" }}
      >
        <div style={{ textAlign: "center" }}>
          <ShirtPreview
            customization={draft}
            abbreviation={club?.documented.abbreviation ?? "CLUB"}
          />
          <p className="cm-note" style={{ margin: "4px 0 0", fontSize: 10 }}>
            Anteprima maglia
          </p>
        </div>

        <div className="min-w-0 flex-1 space-y-3" style={{ minWidth: 240 }}>
          <div>
            <span className="cm-detail-title" style={{ display: "block", marginBottom: 4 }}>
              Colori maglia
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2" style={{ fontSize: 12 }}>
                <input
                  type="color"
                  aria-label="Colore principale"
                  value={draft.kit.primary}
                  onChange={(event) => updateKit({ primary: event.target.value })}
                  style={{ width: 38, height: 28, padding: 0, cursor: "pointer" }}
                />
                Principale
              </label>
              <label className="flex items-center gap-2" style={{ fontSize: 12 }}>
                <input
                  type="color"
                  aria-label="Colore secondario"
                  value={draft.kit.secondary}
                  onChange={(event) => updateKit({ secondary: event.target.value })}
                  style={{ width: 38, height: 28, padding: 0, cursor: "pointer" }}
                />
                Secondario
              </label>
            </div>
            <div className="flex flex-wrap gap-1" style={{ marginTop: 6 }}>
              {COLOR_PRESETS.map((color) => (
                <button
                  key={color}
                  type="button"
                  title={`Colore principale ${color}`}
                  aria-label={`Imposta colore principale ${color}`}
                  onClick={() => updateKit({ primary: color })}
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: 4,
                    border: "1px solid rgba(0,0,0,0.5)",
                    background: color,
                    cursor: "pointer",
                  }}
                />
              ))}
            </div>
          </div>

          <div>
            <span className="cm-detail-title" style={{ display: "block", marginBottom: 4 }}>
              Fantasia
            </span>
            <div
              className="cm-subtabs"
              role="group"
              aria-label="Fantasia maglia"
              style={{ flexWrap: "wrap", overflowX: "visible" }}
            >
              {KIT_PATTERNS.map((pattern: KitPattern) => (
                <button
                  key={pattern}
                  type="button"
                  aria-pressed={draft.kit.pattern === pattern}
                  onClick={() => updateKit({ pattern })}
                  className={`cm-subtab${draft.kit.pattern === pattern ? " is-active" : ""}`}
                >
                  {KIT_PATTERN_LABELS[pattern]}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="cm-detail-title" style={{ display: "block", marginBottom: 3 }}>
            Sponsor principale
          </span>
          <input
            type="text"
            aria-label="Sponsor principale"
            value={draft.sponsor}
            maxLength={SPONSOR_MAX_LENGTH}
            placeholder="Es. Acme Sport"
            onChange={(event) => updateField("sponsor", event.target.value)}
            className="w-full"
          />
          <span className="cm-note" style={{ margin: 0, fontSize: 10 }}>
            Compare sulla maglietta. Lascia vuoto per nessuno sponsor.
          </span>
        </label>
        <label className="block">
          <span className="cm-detail-title" style={{ display: "block", marginBottom: 3 }}>
            Nome dello stadio
          </span>
          <input
            type="text"
            aria-label="Nome dello stadio"
            value={draft.stadium}
            maxLength={STADIUM_MAX_LENGTH}
            placeholder={club?.documented.stadium ?? "Nome stadio"}
            onChange={(event) => updateField("stadium", event.target.value)}
            className="w-full"
          />
          <span className="cm-note" style={{ margin: 0, fontSize: 10 }}>
            Usato nelle schermate della carriera e delle partite.
          </span>
        </label>
      </div>

      {status && (
        <div className="cm-banner cm-banner-info" role="status">
          {status}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="cm-btn cm-btn-gold cm-btn-sm"
          onClick={handleSave}
        >
          Salva personalizzazione
        </button>
        <button
          type="button"
          className="cm-btn cm-btn-sm"
          onClick={handleReset}
        >
          Ripristina originali
        </button>
      </div>
    </div>
  );
}
