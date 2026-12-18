// Shared pieces for every card: colours, the embedded font, animation CSS and the frame.
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import subsetFont from "subset-font";

const require = createRequire(import.meta.url);
const FONT_FILES = {
  400: require.resolve("@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2"),
  700: require.resolve("@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2"),
};
const fontCache = new Map();

/** Seconds between two neighbouring delay steps (the .dN classes). */
export const STEP = 0.03;

export const esc = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const unesc = (s) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");

const n = (v) => Math.round(v * 100) / 100;
export { n as num };

function mix(a, b, t) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return "#" + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, "0")).join("").toUpperCase();
}

/** `count` colours spread evenly along a list of colour stops. */
export function ramp(stops, count) {
  return Array.from({ length: count }, (_, i) => {
    const pos = (i / (count - 1)) * (stops.length - 1);
    const k = Math.min(stops.length - 2, Math.floor(pos));
    return mix(stops[k], stops[k + 1], pos - k);
  });
}

/** The colours for one mode, from config.colors.light or config.colors.dark. */
export function theme(colors, mode) {
  const c = colors[mode];
  return {
    mode,
    bg: c.card,
    border: c.border,
    text: c.text,
    muted: c.secondary,
    levels: c.squares, // empty .. full, 5 steps
    accent: c.squares[3],
    full: c.squares[4],
    shades: [c.squares[0], ...ramp(c.squares.slice(1), 7)], // empty + 7 shades for towers and languages
  };
}

/** A small seeded random number generator, so every render draws the same pattern. */
export function rng(seed) {
  let s = 0;
  for (const ch of String(seed)) s = (Math.imul(s ^ ch.charCodeAt(0), 2654435761) + 1) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Delay class for an element that starts `seconds` into the loop. */
export const d = (seconds) => `d${Math.max(0, Math.round(seconds / STEP))}`;

async function fontFace(weight, chars) {
  const key = `${weight}:${chars}`;
  if (!fontCache.has(key)) {
    const source = await readFile(FONT_FILES[weight]);
    const subset = await subsetFont(source, chars, { targetFormat: "woff2" });
    fontCache.set(key, subset.toString("base64"));
  }
  return `@font-face{font-family:JBM;font-weight:${weight};src:url(data:font/woff2;base64,${fontCache.get(key)}) format("woff2")}`;
}

// Keyframes as fractions of one loop: build fast, hold, clear near the end.
export const KEYFRAMES = {
  pop: "0%{opacity:0;transform:scale(.2)}4%{opacity:1;transform:scale(1)}88%{opacity:1;transform:scale(1)}93%,100%{opacity:0;transform:scale(.2)}",
  fade: "0%{opacity:0}5%{opacity:1}88%{opacity:1}93%,100%{opacity:0}",
  rise: "0%{opacity:0;transform:translateY(8px)}5%{opacity:1;transform:translateY(0)}88%{opacity:1;transform:translateY(0)}93%,100%{opacity:0;transform:translateY(0)}",
  drop: "0%{opacity:0;transform:translateY(-70px)}5%{opacity:1;transform:translateY(0)}88%{opacity:1;transform:translateY(0)}93%,100%{opacity:0;transform:translateY(0)}",
  flip: "0%{opacity:0;transform:scaleX(0)}4%{opacity:1;transform:scaleX(1)}88%{opacity:1;transform:scaleX(1)}93%,100%{opacity:0;transform:scaleX(0)}",
};

/**
 * Wrap a card body in an SVG with its frame, title, font and animation CSS.
 * `keyframes` names entries of KEYFRAMES; `extraCss` adds card-specific rules.
 */
export async function frame({ w, h, t, title, desc, period, keyframes = [], extraCss = "", body, label, sample }) {
  const labelSvg = label
    ? `<rect x="40" y="38" width="12" height="12" rx="2" fill="${t.accent}"/>` +
      `<text x="62" y="49" font-size="18" class="b">${esc(label)}</text>`
    : "";
  const sampleSvg = sample
    ? `<g><rect x="${w - 164}" y="30" width="124" height="28" rx="6" fill="${t.levels[0]}" stroke="${t.border}"/>` +
      `<text x="${w - 102}" y="49" font-size="13" text-anchor="middle" class="m">Sample data</text></g>`
    : "";
  const inner = labelSvg + sampleSvg + body;

  const texts = [...inner.matchAll(/<(?:text|tspan)\b[^>]*>([^<]*)/g)].map((m) => unesc(m[1])).join("");
  const chars = [...new Set(texts + " ")].sort().join("");
  const fonts = (await fontFace(400, chars)) + (await fontFace(700, chars));

  const delays = [...new Set([...inner.matchAll(/\bd(\d+)\b/g)].map((m) => Number(m[1])))].sort((a, b) => a - b);
  const delayCss = delays.map((k) => `.d${k}{animation-delay:${n(k * STEP)}s}`).join("");
  const kf = keyframes.map((k) => `@keyframes ${k}{${KEYFRAMES[k]}}.${k}{animation-name:${k}}`).join("");

  const css =
    fonts +
    `text{font-family:JBM,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;fill:${t.text}}` +
    `.b{font-weight:700}.m{fill:${t.muted}}.ac{fill:${t.accent}}` +
    `.a{animation-duration:${period}s;animation-iteration-count:infinite;animation-fill-mode:both;` +
    `animation-timing-function:cubic-bezier(.2,.8,.2,1);transform-box:fill-box;transform-origin:center}` +
    kf +
    delayCss +
    extraCss +
    `@media (prefers-reduced-motion:reduce){*{animation:none!important}}`;

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-labelledby="title desc">` +
    `<title id="title">${esc(title)}</title><desc id="desc">${esc(desc)}</desc>` +
    `<style>${css}</style>` +
    `<rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="16" fill="${t.bg}" stroke="${t.border}"/>` +
    inner +
    `</svg>\n`
  );
}
