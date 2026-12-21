/**
 * Deterministic placeholder artwork (no third-party assets): a warm still-life of the
 * product's silhouette. `/placeholder/<slug>/<n>.svg` → same image every time.
 */

type Palette = { bg: [string, string]; floor: string; obj: string; accent: string };

const PALETTES: Palette[] = [
  { bg: ["#f3ece2", "#e8dccb"], floor: "#dccbb4", obj: "#8a6a4f", accent: "#c79a6b" },
  { bg: ["#efe9e1", "#ddd3c6"], floor: "#cfc2b1", obj: "#5e5149", accent: "#b9a58c" },
  { bg: ["#f1e6dc", "#e4cfbd"], floor: "#d6bca6", obj: "#a0674a", accent: "#e0b48f" },
  { bg: ["#eceae3", "#d9d6cb"], floor: "#c9c5b8", obj: "#6f7462", accent: "#a9ae97" },
  { bg: ["#f4eee6", "#e9e0d2"], floor: "#ddd0bd", obj: "#3f3833", accent: "#9b8a78" },
  { bg: ["#f2e9e4", "#e5d4cb"], floor: "#d7c1b5", obj: "#7d4f43", accent: "#c98f78" },
];

type Shape = "lamp" | "vase" | "chair" | "table" | "garment" | "mug" | "tote" | "beanie" | "throw" | "trio";

const SHAPE_RULES: [RegExp, Shape][] = [
  [/trio/, "trio"],
  [/lamp|lighting/, "lamp"],
  [/vase|ceramics/, "vase"],
  [/chair|living|hero/, "chair"],
  [/table/, "table"],
  [/sweater|cardigan|knitwear/, "garment"],
  [/mug/, "mug"],
  [/tote|accessories/, "tote"],
  [/beanie/, "beanie"],
  [/throw|textiles/, "throw"],
];

export function shapeFor(slug: string): Shape {
  return SHAPE_RULES.find(([re]) => re.test(slug))?.[1] ?? "vase";
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function shapeSvg(shape: Shape, p: Palette): string {
  const o = p.obj;
  const a = p.accent;
  switch (shape) {
    case "lamp":
      return `<path d="M300 330h200l44 170H256z" fill="${a}"/><path d="M300 330h200l44 170H256z" fill="url(#sheen)"/><rect x="392" y="500" width="16" height="170" fill="${o}"/><ellipse cx="400" cy="680" rx="92" ry="22" fill="${o}"/>`;
    case "vase":
      return `<path d="M352 360c-6 40-62 80-62 180 0 70 30 120 50 140h120c20-20 50-70 50-140 0-100-56-140-62-180z" fill="${o}"/><ellipse cx="400" cy="360" rx="50" ry="11" fill="${a}"/><path d="M352 360c-6 40-62 80-62 180 0 70 30 120 50 140h120c20-20 50-70 50-140 0-100-56-140-62-180z" fill="url(#sheen)"/>`;
    case "trio":
      return `<path d="M232 470c-4 30-46 60-46 120 0 46 20 76 34 90h84c14-14 34-44 34-90 0-60-42-90-46-120z" fill="${a}"/><path d="M378 400c-6 40-58 80-58 170 0 60 26 96 42 110h104c16-14 42-50 42-110 0-90-52-130-58-170z" fill="${o}"/><path d="M552 520c-4 24-38 50-38 96 0 36 16 56 26 64h68c10-8 26-28 26-64 0-46-34-72-38-96z" fill="${a}" opacity=".8"/>`;
    case "chair":
      return `<path d="M246 400c0-90 308-90 308 0l10 170H236z" fill="${o}"/><rect x="226" y="520" width="348" height="112" rx="54" fill="${a}"/><rect x="226" y="520" width="348" height="112" rx="54" fill="url(#sheen)"/><path d="M286 628l-10 70M514 628l10 70" stroke="${o}" stroke-width="14" stroke-linecap="round"/>`;
    case "table":
      return `<path d="M306 486q94 70 16 212M494 486q-94 70-16 212" fill="none" stroke="${o}" stroke-width="20" stroke-linecap="round"/><ellipse cx="400" cy="470" rx="176" ry="28" fill="${o}"/><ellipse cx="400" cy="464" rx="176" ry="26" fill="${a}"/>`;
    case "garment":
      return `<path d="M300 320l62-30q38 34 76 0l62 30 84 100-44 44-40-36v262H300V428l-40 36-44-44z" fill="${o}"/><path d="M362 290q38 34 76 0" fill="none" stroke="${a}" stroke-width="10"/><path d="M300 640h200" stroke="${a}" stroke-width="14"/><path d="M300 320l62-30q38 34 76 0l62 30 84 100-44 44-40-36v262H300V428l-40 36-44-44z" fill="url(#sheen)"/>`;
    case "mug":
      return `<path d="M470 520c64 0 64 100 0 100" fill="none" stroke="${o}" stroke-width="18"/><rect x="320" y="480" width="152" height="196" rx="20" fill="${o}"/><rect x="320" y="480" width="152" height="196" rx="20" fill="url(#sheen)"/><circle cx="360" cy="540" r="4" fill="${a}"/><circle cx="420" cy="590" r="4" fill="${a}"/><circle cx="380" cy="630" r="4" fill="${a}"/><circle cx="440" cy="520" r="3" fill="${a}"/>`;
    case "tote":
      return `<path d="M334 450c0-130 132-130 132 0" fill="none" stroke="${o}" stroke-width="16"/><path d="M262 450h276l28 240H234z" fill="${o}"/><path d="M262 450h276l28 240H234z" fill="url(#sheen)"/><rect x="380" y="500" width="40" height="8" rx="4" fill="${a}"/>`;
    case "beanie":
      return `<path d="M276 604c0-236 248-236 248 0z" fill="${o}"/><path d="M276 604c0-236 248-236 248 0z" fill="url(#sheen)"/><rect x="262" y="590" width="276" height="78" rx="16" fill="${a}"/><path d="M300 600v60M340 600v60M380 600v60M420 600v60M460 600v60M500 600v60" stroke="${o}" stroke-opacity=".25" stroke-width="6"/><circle cx="400" cy="378" r="36" fill="${a}"/>`;
    case "throw":
      return `<rect x="236" y="600" width="328" height="76" rx="26" fill="${o}"/><rect x="250" y="530" width="300" height="76" rx="26" fill="${a}"/><rect x="264" y="460" width="272" height="76" rx="26" fill="${o}" opacity=".85"/><path d="M290 498h220M276 568h248M262 638h276" stroke="#fff" stroke-opacity=".18" stroke-width="6" stroke-dasharray="10 12"/>`;
  }
}

/** n ≥ 1. Different n of the same product rotate the palette and framing. */
export function renderPlaceholderSvg(slug: string, n: number): string {
  const h = hash(slug);
  const p = PALETTES[(h + (n - 1)) % PALETTES.length]!;
  const shape = shapeFor(slug);
  const scale = [1, 0.86, 1.12, 0.94][(n - 1) % 4]!;
  const dx = [0, -40, 30, 50][(n - 1) % 4]!;
  const sun = 180 + (h % 360);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1000" preserveAspectRatio="xMidYMid slice" role="img">
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.bg[0]}"/><stop offset="1" stop-color="${p.bg[1]}"/></linearGradient>
<linearGradient id="sheen" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".12"/></linearGradient>
<radialGradient id="glow" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
</defs>
<rect width="800" height="1000" fill="url(#bg)"/>
<circle cx="${sun}" cy="260" r="220" fill="url(#glow)"/>
<rect y="700" width="800" height="300" fill="${p.floor}"/>
<rect y="700" width="800" height="3" fill="#000" opacity=".05"/>
<g transform="translate(${400 + dx} 700) scale(${scale}) translate(-400 -700)">
<ellipse cx="400" cy="702" rx="210" ry="16" fill="#000" opacity=".08"/>
${shapeSvg(shape, p)}
</g>
</svg>`;
}

export const PLACEHOLDER_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
