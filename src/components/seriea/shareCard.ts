/**
 * Shareable match card: draw the result on a canvas and share it as an image
 * (Web Share API on phones, PNG download everywhere else).
 */

export interface MatchShareData {
  seasonLabel: string;
  /** Replaces the league matchday line for cup matches (for example "Coppa Italia · Ottavi di finale"). */
  stageLabel?: string;
  matchday: number;
  totalMatchdays: number;
  homeName: string;
  awayName: string;
  homeAbbr: string;
  awayAbbr: string;
  homeGoals: number;
  awayGoals: number;
  homeColor: string;
  awayColor: string;
  scorers: { name: string; minute: string; teamAbbr: string }[];
  userSide?: "home" | "away";
}

export type ShareCardOutcome = "shared" | "downloaded" | "cancelled" | "error";

const CARD_WIDTH = 1080;
const CARD_HEIGHT = 1350;
const FONT_FAMILY = "Tahoma, Verdana, 'Segoe UI', sans-serif";

function fitFont(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  startSize: number,
  weight: number,
): number {
  let size = startSize;
  while (size > 20) {
    ctx.font = `${weight} ${size}px ${FONT_FAMILY}`;
    if (ctx.measureText(text).width <= maxWidth) return size;
    size -= 2;
  }
  return size;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawMatchCard(data: MatchShareData): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  // Retro green background with stripes.
  const background = ctx.createLinearGradient(0, 0, 0, CARD_HEIGHT);
  background.addColorStop(0, "#4a7736");
  background.addColorStop(0.55, "#2c5122");
  background.addColorStop(1, "#1f3d16");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  ctx.fillStyle = "rgba(255, 255, 255, 0.025)";
  for (let x = 0; x < CARD_WIDTH; x += 36) {
    ctx.fillRect(x, 0, 12, CARD_HEIGHT);
  }

  // Red title capsule.
  const capsule = ctx.createLinearGradient(0, 44, 0, 142);
  capsule.addColorStop(0, "#ff685b");
  capsule.addColorStop(0.45, "#ee2a1c");
  capsule.addColorStop(0.56, "#b50f08");
  capsule.addColorStop(1, "#d61f12");
  ctx.fillStyle = capsule;
  ctx.strokeStyle = "#6f0a05";
  ctx.lineWidth = 4;
  roundRect(ctx, 110, 48, 860, 92, 46);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `bold 54px ${FONT_FAMILY}`;
  ctx.shadowColor = "rgba(0,0,0,0.65)";
  ctx.shadowOffsetY = 3;
  ctx.shadowBlur = 4;
  ctx.fillText("ANDROID CALCIO", CARD_WIDTH / 2, 96);
  ctx.shadowColor = "transparent";
  ctx.shadowOffsetY = 0;
  ctx.shadowBlur = 0;

  ctx.fillStyle = "#ffe36a";
  ctx.font = `bold 34px ${FONT_FAMILY}`;
  ctx.fillText(
    data.stageLabel ??
      `Serie A ${data.seasonLabel} · Giornata ${data.matchday} di ${data.totalMatchdays}`,
    CARD_WIDTH / 2,
    188,
  );

  // Main panel.
  roundRect(ctx, 56, 230, 968, 1010, 28);
  ctx.fillStyle = "rgba(14, 36, 12, 0.55)";
  ctx.fill();
  ctx.strokeStyle = "#9ab27c";
  ctx.lineWidth = 4;
  ctx.stroke();

  const drawTeam = (
    name: string,
    abbr: string,
    color: string,
    centerX: number,
  ) => {
    ctx.fillStyle = color;
    roundRect(ctx, centerX - 200, 286, 400, 16, 8);
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.45)";
    ctx.lineWidth = 2;
    ctx.stroke();
    const size = fitFont(ctx, name.toUpperCase(), 420, 46, 800);
    ctx.font = `bold ${size}px ${FONT_FAMILY}`;
    ctx.fillStyle = "#f2f6e3";
    ctx.fillText(name.toUpperCase(), centerX, 372, 440);
    ctx.font = `bold 26px ${FONT_FAMILY}`;
    ctx.fillStyle = "#b9caa2";
    ctx.fillText(abbr, centerX, 416);
  };
  drawTeam(data.homeName, data.homeAbbr, data.homeColor || "#ffe36a", 300);
  drawTeam(data.awayName, data.awayAbbr, data.awayColor || "#ffe36a", 780);

  // Score.
  ctx.font = `bold 168px ${FONT_FAMILY}`;
  ctx.fillStyle = "#ffe36a";
  ctx.shadowColor = "rgba(0,0,0,0.8)";
  ctx.shadowOffsetY = 6;
  ctx.shadowBlur = 8;
  ctx.fillText(`${data.homeGoals} - ${data.awayGoals}`, CARD_WIDTH / 2, 610);
  ctx.shadowColor = "transparent";
  ctx.shadowOffsetY = 0;
  ctx.shadowBlur = 0;

  // User label.
  if (data.userSide) {
    const label = data.userSide === "home" ? data.homeName : data.awayName;
    ctx.font = `bold 28px ${FONT_FAMILY}`;
    const width = ctx.measureText(label).width + 60;
    roundRect(ctx, CARD_WIDTH / 2 - width / 2, 704, width, 50, 25);
    ctx.fillStyle = "rgba(255, 227, 106, 0.16)";
    ctx.fill();
    ctx.strokeStyle = "#ffe36a";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#ffe36a";
    ctx.fillText(`La tua partita · ${label}`, CARD_WIDTH / 2, 731);
  }

  // Scorers.
  ctx.fillStyle = "#dce8c8";
  ctx.font = `bold 30px ${FONT_FAMILY}`;
  ctx.fillText("MARCATORI", CARD_WIDTH / 2, 820);
  ctx.strokeStyle = "rgba(205, 224, 170, 0.32)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(180, 848);
  ctx.lineTo(900, 848);
  ctx.stroke();

  if (data.scorers.length === 0) {
    ctx.font = `28px ${FONT_FAMILY}`;
    ctx.fillStyle = "#b9caa2";
    ctx.fillText("Nessun gol", CARD_WIDTH / 2, 910);
  } else {
    const shown = data.scorers.slice(0, 9);
    let y = 900;
    for (const scorer of shown) {
      ctx.font = `bold 32px ${FONT_FAMILY}`;
      ctx.fillStyle = "#ffe36a";
      ctx.textAlign = "left";
      ctx.fillText(scorer.minute, 180, y);
      ctx.fillStyle = "#f2f6e3";
      ctx.font = `32px ${FONT_FAMILY}`;
      ctx.fillText(scorer.name, 280, y, 520);
      ctx.fillStyle = "#b9caa2";
      ctx.font = `bold 26px ${FONT_FAMILY}`;
      ctx.textAlign = "right";
      ctx.fillText(scorer.teamAbbr, 900, y);
      ctx.textAlign = "center";
      y += 54;
    }
    if (data.scorers.length > shown.length) {
      ctx.font = `24px ${FONT_FAMILY}`;
      ctx.fillStyle = "#b9caa2";
      ctx.fillText(`e altri ${data.scorers.length - shown.length} gol`, CARD_WIDTH / 2, y);
    }
  }

  // Footer.
  ctx.fillStyle = "#b9caa2";
  ctx.font = `24px ${FONT_FAMILY}`;
  ctx.fillText("Risultato simulato · Android Calcio", CARD_WIDTH / 2, 1298);

  return canvas;
}

export async function shareMatchCard(data: MatchShareData): Promise<ShareCardOutcome> {
  if (typeof document === "undefined") return "error";
  try {
    const canvas = drawMatchCard(data);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((result) => resolve(result), "image/png"),
    );
    if (!blob) return "error";
    const fileName = `android-calcio-${data.homeAbbr}-${data.awayAbbr}-${data.stageLabel ? "coppa" : `g${data.matchday}`}.png`
      .replace(/\s+/g, "-")
      .toLowerCase();
    const file = new File([blob], fileName, { type: "image/png" });
    const nav = navigator as Navigator & { canShare?: (data?: ShareData) => boolean };
    if (
      typeof nav.share === "function" &&
      typeof nav.canShare === "function" &&
      nav.canShare({ files: [file] })
    ) {
      try {
        await nav.share({
          files: [file],
          title: "Android Calcio",
          text: `${data.homeName} ${data.homeGoals} - ${data.awayGoals} ${data.awayName}`,
        });
        return "shared";
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return "cancelled";
        }
        // Fall through to the download.
      }
    }
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return "downloaded";
  } catch (error) {
    console.error("[serie-a] share card failed:", error);
    return "error";
  }
}
