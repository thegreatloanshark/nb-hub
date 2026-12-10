// Drawn art for the picture frame: flat, geometric illustrations in the charter's colours, drawn
// straight onto the canvas (no AI, no image service, no prompts), like NB Referrals' styles but on
// brand: NoBroker red #D80000, white and near-black, pale pink as the editorial ground, and gold
// only as one small accent. Each motif fits any frame shape and keeps the lower-left corner clear
// for the big-line tag.
import type { ArtId } from "@convex/createve/lib/createAi";

const RED = "#D80000";
const DEEP = "#A30000";
const INK = "#16161A";
const WHITE = "#FFFFFF";
const GOLD = "#FFD700";
const PINK = "#FFF1F2";
const ROSE = "#FFDCE0";
const BLUSH = "#FFC7CE";

type Pen = {
  c: CanvasRenderingContext2D;
  /** Size unit: 1/100 of the motif's square. */
  u: number;
  /** Centre of the motif. */
  x: number;
  y: number;
};

function rect(p: Pen, x: number, y: number, w: number, h: number, r: number, fill: string) {
  p.c.beginPath();
  p.c.roundRect(p.x + x * p.u, p.y + y * p.u, w * p.u, h * p.u, r * p.u);
  p.c.fillStyle = fill;
  p.c.fill();
}

function circle(p: Pen, x: number, y: number, r: number, fill: string, stroke?: { color: string; width: number }) {
  p.c.beginPath();
  p.c.arc(p.x + x * p.u, p.y + y * p.u, r * p.u, 0, Math.PI * 2);
  if (fill !== "none") {
    p.c.fillStyle = fill;
    p.c.fill();
  }
  if (stroke) {
    p.c.lineWidth = stroke.width * p.u;
    p.c.strokeStyle = stroke.color;
    p.c.stroke();
  }
}

function poly(p: Pen, pts: [number, number][], fill: string) {
  p.c.beginPath();
  pts.forEach(([x, y], i) => (i ? p.c.lineTo(p.x + x * p.u, p.y + y * p.u) : p.c.moveTo(p.x + x * p.u, p.y + y * p.u)));
  p.c.closePath();
  p.c.fillStyle = fill;
  p.c.fill();
}

function line(p: Pen, pts: [number, number][], color: string, width: number, dash?: number[]) {
  p.c.beginPath();
  pts.forEach(([x, y], i) => (i ? p.c.lineTo(p.x + x * p.u, p.y + y * p.u) : p.c.moveTo(p.x + x * p.u, p.y + y * p.u)));
  p.c.lineWidth = width * p.u;
  p.c.lineCap = "round";
  p.c.lineJoin = "round";
  p.c.strokeStyle = color;
  p.c.setLineDash(dash ? dash.map((n) => n * p.u) : []);
  p.c.stroke();
  p.c.setLineDash([]);
}

function tick(p: Pen, x: number, y: number, size: number, color: string) {
  line(p, [[x - size * 0.5, y], [x - size * 0.12, y + size * 0.38], [x + size * 0.55, y - size * 0.4]], color, size * 0.22);
}

/** The soft ground every motif sits on: one large rose disc on the pale pink. */
function ground(p: Pen) {
  circle(p, 8, 6, 44, ROSE);
}

const MOTIFS: Record<Exclude<ArtId, "none">, (p: Pen) => void> = {
  // Home loans: a house with a red roof, a key and a gold sun.
  home(p) {
    ground(p);
    circle(p, 30, -30, 7, GOLD);
    rect(p, -46, 34, 92, 4, 2, BLUSH);
    rect(p, -26, -4, 52, 40, 2, WHITE);
    poly(p, [[-34, -2], [0, -34], [34, -2]], RED);
    rect(p, 14, -30, 7, 16, 1, DEEP);
    rect(p, -6, 12, 12, 24, 2, INK);
    rect(p, -20, 4, 10, 10, 1.5, ROSE);
    rect(p, 10, 4, 10, 10, 1.5, ROSE);
    // Key
    circle(p, 34, 18, 7, "none", { color: INK, width: 3 });
    line(p, [[34, 25], [34, 40]], INK, 3);
    line(p, [[34, 34], [39, 34]], INK, 3);
  },
  // Loan against property and lenders going live in cities: a skyline with a map pin.
  city(p) {
    ground(p);
    rect(p, -46, 36, 92, 4, 2, BLUSH);
    rect(p, -40, 2, 16, 34, 2, WHITE);
    rect(p, -22, -18, 18, 54, 2, INK);
    rect(p, -2, -6, 16, 42, 2, WHITE);
    rect(p, 16, 10, 22, 26, 2, ROSE);
    for (let i = 0; i < 4; i++) {
      rect(p, -18, -12 + i * 12, 4, 6, 1, WHITE);
      rect(p, -11, -12 + i * 12, 4, 6, 1, WHITE);
    }
    rect(p, -36, 8, 8, 5, 1, ROSE);
    rect(p, 2, 0, 8, 5, 1, ROSE);
    rect(p, 2, 10, 8, 5, 1, ROSE);
    // Pin
    circle(p, 22, -22, 13, RED);
    poly(p, [[12, -15], [22, 4], [32, -15]], RED);
    circle(p, 22, -22, 5, WHITE);
    circle(p, 22, 6, 3, GOLD);
  },
  // Partner growth: rising bars and an arrow.
  growth(p) {
    ground(p);
    rect(p, -46, 36, 92, 4, 2, BLUSH);
    rect(p, -36, 14, 14, 22, 3, WHITE);
    rect(p, -16, 2, 14, 34, 3, ROSE);
    rect(p, 4, -12, 14, 48, 3, INK);
    rect(p, 24, -26, 14, 62, 3, RED);
    line(p, [[-40, 0], [-18, -12], [0, -6], [30, -38]], INK, 3.2);
    poly(p, [[22, -40], [36, -44], [32, -30]], INK);
    circle(p, -40, 0, 3.5, GOLD);
  },
  // Lenders and partners together: a connected network around a hub.
  network(p) {
    ground(p);
    const nodes: [number, number, number, string][] = [
      [-32, -22, 8, WHITE],
      [30, -26, 9, INK],
      [36, 18, 8, WHITE],
      [-30, 24, 9, INK],
      [2, -40, 6, ROSE],
    ];
    for (const [x, y] of nodes) line(p, [[0, 0], [x, y]], INK, 1.6, [2, 2.5]);
    line(p, [[-32, -22], [2, -40], [30, -26]], BLUSH, 1.6);
    circle(p, 0, 0, 17, RED);
    circle(p, 0, -4, 5, WHITE);
    rect(p, -8, 3, 16, 8, 4, WHITE);
    for (const [x, y, r, fill] of nodes) circle(p, x, y, r, fill, fill === WHITE ? { color: RED, width: 2 } : undefined);
    circle(p, 36, 18, 3, GOLD);
  },
  // Payouts and FastPay: a rupee medallion with a coin stack.
  payout(p) {
    ground(p);
    rect(p, -46, 36, 92, 4, 2, BLUSH);
    for (let i = 0; i < 4; i++) rect(p, 12, 28 - i * 8, 30, 8, 4, i % 2 ? WHITE : ROSE);
    circle(p, -8, -4, 30, RED);
    circle(p, -8, -4, 23, "none", { color: WHITE, width: 2.5 });
    p.c.fillStyle = WHITE;
    p.c.font = `800 ${34 * p.u}px Arial`;
    p.c.textAlign = "center";
    p.c.textBaseline = "middle";
    p.c.fillText("₹", p.x - 8 * p.u, p.y - 2 * p.u);
    p.c.textAlign = "left";
    p.c.textBaseline = "alphabetic";
    line(p, [[26, -32], [38, -32]], GOLD, 3);
    line(p, [[30, -24], [42, -24]], INK, 3);
  },
  // Policy and process: a document with ticks.
  checklist(p) {
    ground(p);
    rect(p, -26, -38, 56, 76, 5, WHITE);
    rect(p, -26, -38, 56, 12, 5, INK);
    rect(p, -26, -30, 56, 4, 0, INK);
    for (let i = 0; i < 3; i++) {
      const y = -12 + i * 16;
      circle(p, -14, y, 5, i < 2 ? RED : ROSE);
      if (i < 2) tick(p, -14, y, 6, WHITE);
      rect(p, -4, y - 2.5, i === 1 ? 20 : 26, 5, 2.5, ROSE);
    }
    circle(p, 30, 28, 13, RED);
    tick(p, 30, 28, 14, WHITE);
    rect(p, -18, -35, 14, 5, 2.5, GOLD);
  },
  // Events and training: a calendar page with a marked date.
  calendar(p) {
    ground(p);
    rect(p, -32, -30, 64, 66, 6, WHITE);
    rect(p, -32, -30, 64, 16, 6, RED);
    rect(p, -32, -20, 64, 6, 0, RED);
    rect(p, -20, -38, 5, 14, 2.5, INK);
    rect(p, 15, -38, 5, 14, 2.5, INK);
    for (let r = 0; r < 4; r++)
      for (let col = 0; col < 5; col++) {
        const x = -25 + col * 11;
        const y = -6 + r * 10;
        if (r === 2 && col === 3) {
          circle(p, x + 3, y + 3, 6, RED);
          circle(p, x + 3, y + 3, 2, GOLD);
        } else rect(p, x, y, 6, 6, 1.5, r === 0 && col < 2 ? WHITE : ROSE);
      }
  },
  // Recognition and festive greetings: a ribbon medal with rays.
  celebrate(p) {
    circle(p, 0, 0, 46, ROSE);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      line(p, [[Math.cos(a) * 32, Math.sin(a) * 32 - 6], [Math.cos(a) * 42, Math.sin(a) * 42 - 6]], i % 3 === 0 ? RED : WHITE, 3);
    }
    poly(p, [[-12, 6], [-20, 40], [-8, 33], [-2, 42], [2, 10]], DEEP);
    poly(p, [[12, 6], [20, 40], [8, 33], [2, 42], [-2, 10]], RED);
    circle(p, 0, -6, 22, RED);
    circle(p, 0, -6, 16, WHITE);
    poly(
      p,
      Array.from({ length: 10 }, (_, i) => {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const r = i % 2 ? 4.5 : 10;
        return [Math.cos(a) * r, Math.sin(a) * r - 6] as [number, number];
      }),
      GOLD,
    );
  },
  // Hiring and people: three people, one highlighted.
  people(p) {
    ground(p);
    rect(p, -46, 36, 92, 4, 2, BLUSH);
    // Head and shoulders, standing on the ground line at y = 36.
    const person = (x: number, scale: number, color: string) => {
      const top = 36 - 62 * scale;
      circle(p, x, top + 10 * scale, 10 * scale, color);
      rect(p, x - 15 * scale, top + 25 * scale, 30 * scale, 37 * scale, 14 * scale, color);
    };
    person(-28, 0.78, INK);
    person(28, 0.78, WHITE);
    person(0, 1, RED);
    circle(p, 16, -30, 4, GOLD);
  },
  // Announcements: bold layered curves.
  abstract(p) {
    circle(p, 18, -10, 40, RED);
    circle(p, -24, 22, 26, INK);
    circle(p, 32, 30, 14, WHITE);
    circle(p, -30, -30, 10, ROSE);
    circle(p, 18, -10, 26, "none", { color: WHITE, width: 2.5 });
    circle(p, 18, -10, 12, DEEP);
    rect(p, -44, -6, 22, 5, 2.5, GOLD);
  },
};

/** Draws the motif into the frame: pale pink ground, then the illustration, clipped to the frame. */
export function drawArt(c: CanvasRenderingContext2D, id: ArtId, x: number, y: number, w: number, h: number, r: number) {
  c.save();
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.clip();
  c.fillStyle = PINK;
  c.fillRect(x, y, w, h);
  if (id !== "none") {
    const wide = w / h > 1.25;
    const size = Math.min(wide ? w * 0.62 : w * 0.9, h * 0.92);
    // Wide frames: motif to the right, so the big-line tag at the lower left stays clear.
    const pen: Pen = { c, u: size / 100, x: wide ? x + w - size * 0.58 : x + w / 2 + size * 0.04, y: y + h / 2 - size * 0.02 };
    MOTIFS[id](pen);
  }
  c.restore();
}
