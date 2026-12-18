// Every card of the profile, drawn as an SVG string for one colour mode.
import { createHash } from "node:crypto";
import { d, esc, frame, num, rng } from "./svg.mjs";
import { pixelText } from "./pixelfont.mjs";
import { icon } from "./icons.mjs";
import { languageSizes, languageSquares, streaks } from "./data.mjs";

const FULL = 1280;
const HALF = 630;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const sq = (x, y, size, fill, cls = "", rx = 2) =>
  `<rect x="${num(x)}" y="${num(y)}" width="${num(size)}" height="${num(size)}" rx="${rx}" fill="${fill}"${cls ? ` class="${cls}"` : ""}/>`;

const formatNumber = (v) => (v >= 10000 ? `${Math.round(v / 1000)}k` : v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v));

function shortDate(date, withYear) {
  const [y, m, day] = date.split("-").map(Number);
  return `${MONTHS[m - 1]} ${day}${withYear ? ` ${y}` : ""}`;
}
function dateRange(start, end) {
  if (!start) return "no streak yet";
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  return start === end ? shortDate(start, true) : `${shortDate(start, !sameYear)} – ${shortDate(end, true)}`;
}

/** Split text into lines of at most `max` characters, on spaces. */
function wrap(text, max) {
  const lines = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    if (line && (line + " " + word).length > max) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}

// 1. Header: the name in pixel letters, then the role and location.
export async function header({ t, config }) {
  const P = 14;
  const random = rng(`header:${config.header.name}`);
  let body = "";

  // The name: a random contribution graph whose name squares light up left to right.
  const name = pixelText(config.header.name);
  const nameFill = config.header.nameColor?.[t.mode] ?? t.full;
  const cols = name.width + 4;
  const rows = name.height + 2;
  const step = Math.min(30, Math.floor((FULL - 80) / cols));
  const size = step - 4;
  const gw = cols * step;
  const gx = Math.round((FULL - gw) / 2);
  const gy = 48;
  const lit = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const r = random();
      const start = r < 0.45 ? 0 : r < 0.7 ? 1 : r < 0.85 ? 2 : r < 0.95 ? 3 : 4;
      const on = name.lit.has(`${x - 2},${y - 1}`);
      const cx = gx + x * step;
      const cy = gy + y * step;
      if (on) lit.push(sq(cx, cy, size, "#000", "", 3));
      body += sq(cx, cy, size, on ? nameFill : t.levels[0], `a ${on ? "n" : "g"}${start} ${d(x * 0.04)}`, 3);
    }
  }
  body +=
    `<defs><clipPath id="name">${lit.join("")}</clipPath>` +
    `<linearGradient id="shine"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>` +
    `<g clip-path="url(#name)"><rect class="sweep" x="${gx - 220}" y="${gy}" width="220" height="${rows * step}" fill="url(#shine)"/></g>`;

  // The role, with its "|" separators in the accent colour.
  const roleY = gy + rows * step + 58;
  const parts = config.header.role.split("|").map((part) => esc(part.trim()));
  body +=
    `<text x="${FULL / 2}" y="${roleY}" font-size="26" text-anchor="middle" class="b a rise ${d(1.8)}">` +
    parts.map((part, i) => (i ? `<tspan class="ac" dx="16">|</tspan><tspan dx="16">${part}</tspan>` : part)).join("") +
    `</text>`;

  // The location, centred, with a square as its pin.
  const locY = roleY + 42;
  const locWidth = 22 + config.header.location.length * 10.8;
  const lx = FULL / 2 - locWidth / 2;
  body +=
    `<g class="a rise ${d(2)}">${sq(lx, locY - 12, 12, t.accent, "", 2)}` +
    `<text x="${num(lx + 22)}" y="${locY}" font-size="18" class="m">${esc(config.header.location)}</text></g>`;

  let extraCss = `.sweep{animation:sweep ${P}s linear infinite}@keyframes sweep{0%,48%{transform:translateX(0)}62%,100%{transform:translateX(${gw + 220}px)}}`;
  for (let k = 0; k <= 4; k++) {
    extraCss +=
      `@keyframes g${k}{0%,30%{fill:${t.levels[k]}}38%,100%{fill:${t.levels[0]}}}.g${k}{animation-name:pop,g${k}}` +
      `@keyframes n${k}{0%,30%{fill:${t.levels[k]}}35%,100%{fill:${nameFill}}}.n${k}{animation-name:pop,n${k}}`;
  }

  return frame({
    w: FULL,
    h: locY + 46,
    t,
    period: P,
    keyframes: ["pop", "rise"],
    extraCss,
    title: config.header.fullName,
    desc: `${config.header.fullName}: ${parts.join(", ")}. ${config.header.location}. Name drawn in contribution squares.`,
    body,
  });
}

// A commit message with its type ("feat:", "learn:" ...) in bold accent.
function message(text) {
  const match = /^([\w-]+:)\s*(.*)$/.exec(text);
  return match ? `<tspan class="b ac">${esc(match[1])}</tspan> <tspan>${esc(match[2])}</tspan>` : `<tspan>${esc(text)}</tspan>`;
}

// 2. About: a git log --graph where each line about me is a commit.
export async function about({ t, config }) {
  const P = 12;
  const items = config.about;
  const top = 140;
  const gap = 54;
  const lastY = top + (items.length - 1) * gap;
  const lineLength = lastY - top;
  let body = `<text x="40" y="96" font-size="16" class="m a fade ${d(0)}">$ git log --graph --oneline</text>`;
  body += `<line x1="64" y1="${top}" x2="64" y2="${lastY}" stroke="${t.levels[2]}" stroke-width="3" class="branch"/>`;
  items.forEach((item, i) => {
    const y = top + i * gap;
    const hash = createHash("sha1").update(item.message).digest("hex").slice(0, 7);
    const delay = 0.2 + i * 0.35;
    body += sq(57, y - 7, 14, i === 0 ? t.full : t.accent, `a pop ${d(delay)}`, 3);
    body +=
      `<text x="96" y="${y + 6}" font-size="19" class="a rise ${d(delay + 0.1)}">` +
      `<tspan class="m">${hash}</tspan>${i === 0 ? ` <tspan class="b ac">(HEAD -&gt; main)</tspan>` : ""} ${message(item.message)}</text>`;
    body += `<text x="${FULL - 40}" y="${y + 6}" font-size="16" text-anchor="end" class="m a rise ${d(delay + 0.15)}">${esc(item.date)}</text>`;
  });
  const extraCss =
    `.branch{stroke-dasharray:${lineLength};animation:branch ${P}s cubic-bezier(.4,0,.2,1) infinite both ${num(0.2)}s}` +
    `@keyframes branch{0%{stroke-dashoffset:${lineLength}}${num(((items.length - 1) * 0.35 * 100) / P + 4)}%{stroke-dashoffset:0}88%{stroke-dashoffset:0;opacity:1}93%,100%{stroke-dashoffset:0;opacity:0}}`;
  return frame({
    w: FULL,
    h: lastY + 56,
    t,
    period: P,
    keyframes: ["pop", "rise", "fade"],
    extraCss,
    label: "about",
    title: "About",
    desc: items.map((item) => `${item.message} (${item.date})`).join(". "),
    body,
  });
}

// 3. Stack: tiles with a logo and a name, flipping in one by one.
export async function stack({ t, config }) {
  const P = 12;
  const tools = config.stack.slice(0, 16);
  const perRow = 8;
  const gap = 16;
  const w = (FULL - 80 - gap * (perRow - 1)) / perRow;
  const h = 120;
  const top = 80;
  const even = Math.ceil(tools.length / Math.ceil(tools.length / perRow));
  let body = "";
  tools.forEach((tool, i) => {
    // Tiles are spread evenly over the rows, and each row is centred.
    const row = Math.floor(i / even);
    const inRow = Math.min(even, tools.length - row * even);
    const x = 40 + ((perRow - inRow) * (w + gap)) / 2 + (i % even) * (w + gap);
    const y = top + row * (h + gap);
    body +=
      `<g class="a flip ${d(i * 0.12)}">` +
      `<rect x="${num(x)}" y="${y}" width="${num(w)}" height="${h}" rx="10" fill="${t.levels[0]}" stroke="${t.border}"/>` +
      icon(tool.icon, { x: x + w / 2 - 22, y: y + 18, size: 44, color: t.text, fallback: tool.name }) +
      `<text x="${num(x + w / 2)}" y="${y + 96}" font-size="15" text-anchor="middle">${esc(tool.name.slice(0, 14))}</text></g>`;
  });
  const rows = Math.ceil(tools.length / perRow);
  return frame({
    w: FULL,
    h: top + rows * h + (rows - 1) * gap + 40,
    t,
    period: P,
    keyframes: ["flip"],
    label: "stack",
    title: "Stack",
    desc: `Tools I use: ${tools.map((tool) => tool.name).join(", ")}.`,
    body,
  });
}

// 4. Stats: towers of blocks on a log scale, with the number on top.
export async function stats({ t, data }) {
  const P = 12;
  const metrics = [
    ["contributions", data.totals.contributions], // the number above the profile graph
    ["PRs", data.totals.pullRequests],
    ["issues", data.totals.issues],
    ["stars", data.totals.stars],
    ["repos", data.totals.repos],
  ];
  const maxBlocks = 8;
  const block = 26;
  const pitch = 30;
  const base = 330;
  const column = (HALF - 80) / metrics.length;
  const biggest = Math.max(1, ...metrics.map(([, v]) => v));
  let body = "";
  metrics.forEach(([label, value], i) => {
    const cx = 40 + column * i + column / 2;
    const blocks = value > 0 ? Math.max(1, Math.round((maxBlocks * Math.log10(value + 1)) / Math.log10(biggest + 1))) : 0;
    for (let k = 0; k < Math.max(blocks, 1); k++) {
      const shade = blocks ? t.shades[1 + Math.round((k / (maxBlocks - 1)) * 6)] : t.levels[0];
      body += sq(cx - block / 2, base - (k + 1) * pitch + (pitch - block), block, shade, blocks ? `a drop ${d(i * 0.25 + k * 0.1)}` : "", 4);
    }
    const topY = base - Math.max(blocks, 1) * pitch - 6;
    body += `<text x="${num(cx)}" y="${topY}" font-size="22" text-anchor="middle" class="b a rise ${d(i * 0.25 + blocks * 0.1 + 0.2)}">${formatNumber(value)}</text>`;
    body += `<text x="${num(cx)}" y="${base + 30}" font-size="${label.length > 8 ? 13 : 15}" text-anchor="middle" class="m">${label}</text>`;
  });
  body += `<text x="${HALF - 40}" y="${base + 58}" font-size="11" text-anchor="end" class="m">contributions: past year · the rest: all time</text>`;
  return frame({
    w: HALF,
    h: 400,
    t,
    period: P,
    keyframes: ["drop", "rise"],
    label: "stats",
    sample: data.sample,
    title: "GitHub stats",
    desc: metrics.map(([label, value]) => `${label}: ${value}`).join(", ") + (data.sample ? " (sample data)" : ""),
    body,
  });
}

// 5. Languages: 100 squares, one per percent of code.
export async function languages({ t, config, data }) {
  const P = 12;
  const groups = languageSquares(languageSizes(data, config.languages), config.languages);
  // Neighbouring languages alternate strong and soft shades so they stay apart.
  const colors = [7, 4, 6, 3, 5, 2, 1].map((k) => t.shades[k]);
  const fills = groups.flatMap((g, i) => Array(g.squares).fill(colors[Math.min(i, colors.length - 1)]));
  const size = 24;
  const pitch = 29;
  const x0 = 40;
  const y0 = 82;
  let body = "";
  for (let i = 0; i < 100; i++) {
    const x = x0 + (i % 10) * pitch;
    const y = y0 + Math.floor(i / 10) * pitch;
    body += sq(x, y, size, fills[i] ?? t.levels[0], `a pop ${d(i * 0.022)}`, 3);
  }
  groups.forEach((g, i) => {
    const y = 104 + i * 38;
    body +=
      `<g class="a rise ${d(0.4 + i * 0.15)}">${sq(360, y - 13, 16, colors[Math.min(i, colors.length - 1)], "", 3)}` +
      `<text x="388" y="${y}" font-size="15">${esc(g.name.slice(0, 13))}</text>` +
      `<text x="${HALF - 40}" y="${y}" font-size="15" text-anchor="end" class="m">${g.squares}%</text></g>`;
  });
  body += `<text x="360" y="${y0 + 10 * pitch - 4}" font-size="11" class="m">1 square = 1% of code</text>`;
  return frame({
    w: HALF,
    h: 400,
    t,
    period: P,
    keyframes: ["pop", "rise"],
    label: "languages",
    sample: data.sample,
    title: "Languages",
    desc: groups.map((g) => `${g.name} ${g.squares}%`).join(", ") + (data.sample ? " (sample data)" : ""),
    body,
  });
}

// 6. Streak: the year graph, with the longest streak lighting up day by day.
export async function streak({ t, data }) {
  const P = 14;
  const { longest, current } = streaks(data.history);
  const days = data.calendar;
  const first = new Date(days[0].date + "T00:00:00Z").getUTCDay();
  const pitch = 18;
  const size = 15;
  const x0 = 40;
  const y0 = 100;
  let body = "";
  let lastMonth = -1;
  const streakDays = [];
  days.forEach((day, i) => {
    const col = Math.floor((i + first) / 7);
    const row = (i + first) % 7;
    const x = x0 + col * pitch;
    const y = y0 + row * pitch;
    const month = Number(day.date.slice(5, 7)) - 1;
    if (row === 0 && month !== lastMonth) {
      if (col < 52) body += `<text x="${x}" y="${y0 - 12}" font-size="12" class="m">${MONTHS[month]}</text>`;
      lastMonth = month;
    }
    body += sq(x, y, size, t.levels[day.level], `a pop ${d(col * 0.025)}`, 3);
    if (longest.start && day.date >= longest.start && day.date <= longest.end) streakDays.push([x, y]);
  });
  const each = streakDays.length ? Math.min(0.12, 2.6 / streakDays.length) : 0;
  streakDays.forEach(([x, y], i) => {
    body += `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="3" fill="${t.full}" stroke="${t.text}" stroke-width="1.5" class="a lit ${d(1.6 + i * each)}"/>`;
  });

  const sx = 1030;
  const blocks = [
    ["contributions", formatNumber(data.totals.contributions), "in the past year"],
    ["current streak", `${current.length} ${current.length === 1 ? "day" : "days"}`, dateRange(current.start, current.end)],
    ["longest streak", `${longest.length} ${longest.length === 1 ? "day" : "days"}`, dateRange(longest.start, longest.end)],
  ];
  blocks.forEach(([label, value, note], i) => {
    const y = 92 + i * 72;
    body +=
      `<g class="a rise ${d(0.6 + i * 0.2)}"><text x="${sx}" y="${y}" font-size="13" class="m">${label}</text>` +
      `<text x="${sx}" y="${y + 28}" font-size="24" class="b${i === 2 ? " ac" : ""}">${esc(value)}</text>` +
      `<text x="${sx}" y="${y + 46}" font-size="12" class="m">${esc(note)}</text></g>`;
  });
  const extraCss = `@keyframes lit{0%{opacity:0}2%{opacity:1}88%{opacity:1}93%,100%{opacity:0}}.lit{animation-name:lit}`;
  return frame({
    w: FULL,
    h: 300,
    t,
    period: P,
    keyframes: ["pop", "rise"],
    extraCss,
    label: "streak",
    sample: data.sample,
    title: "Contribution streak",
    desc:
      `${data.totals.contributions} contributions in the past year. Current streak ${current.length} days, ` +
      `longest streak ${longest.length} days (${dateRange(longest.start, longest.end)}).` +
      (data.sample ? " Sample data." : ""),
    body,
  });
}

// 7. Projects: a heading card, then one card per repo.
export async function projectsHeading({ t, config }) {
  const P = 10;
  const random = rng("projects");
  let body = `<text x="40" y="80" font-size="15" class="m a rise ${d(0.1)}">selected public repositories</text>`;
  for (let i = 0; i < 24; i++) {
    const level = 1 + Math.floor(random() * 4);
    body += sq(FULL - 40 - (24 - i) * 22 + 4, 40, 18, t.levels[level], `a pop ${d(i * 0.05)}`, 3);
  }
  return frame({
    w: FULL,
    h: 110,
    t,
    period: P,
    keyframes: ["pop", "rise"],
    label: "projects",
    title: "Projects",
    desc: `Selected public repositories: ${config.projects.map((p) => p.name).join(", ")}.`,
    body,
  });
}

export async function project({ t, project: p, index }) {
  const P = 10;
  const random = rng(`project:${p.name}`);
  let body = "";
  for (let y = 0; y < 3; y++) {
    for (let x = 0; x < 5; x++) {
      const level = Math.floor(random() * 5);
      body += sq(HALF - 40 - (5 - x) * 16 + 2, 34 + y * 16, 13, t.levels[level], `a pop ${d((x + y) * 0.06)}`, 2);
    }
  }
  body += `<text x="40" y="62" font-size="24" class="b a rise ${d(0.1)}">${esc(p.name)}</text>`;
  wrap(p.description, 52)
    .slice(0, 3)
    .forEach((line, i) => {
      body += `<text x="40" y="${102 + i * 24}" font-size="16" class="m a rise ${d(0.2 + i * 0.08)}">${esc(line)}</text>`;
    });
  let x = 40;
  let tags = sq(x, 166, 14, t.accent, "", 3) + `<text x="${x + 22}" y="178" font-size="14">${esc(p.language)}</text>`;
  x += 22 + p.language.length * 8.4 + 20;
  for (const tag of p.tags.slice(0, 3)) {
    const w = tag.length * 7.8 + 22;
    tags +=
      `<rect x="${num(x)}" y="160" width="${num(w)}" height="26" rx="13" fill="${t.levels[0]}" stroke="${t.border}"/>` +
      `<text x="${num(x + w / 2)}" y="178" font-size="13" text-anchor="middle" class="m">${esc(tag)}</text>`;
    x += w + 8;
  }
  body += `<g class="a rise ${d(0.5)}">${tags}</g>`;
  return frame({
    w: HALF,
    h: 210,
    t,
    period: P,
    keyframes: ["pop", "rise"],
    title: p.name,
    desc: `${p.description} Language: ${p.language}. Tags: ${p.tags.join(", ")}.`,
    body,
  });
}

// 8. Links: one small button per link.
export async function link({ t, link: l }) {
  const P = 10;
  const body =
    `<g class="a pop ${d(0.1)}"><rect x="28" y="22" width="46" height="46" rx="10" fill="${t.levels[0]}" stroke="${t.border}"/>` +
    icon(l.icon, { x: 37, y: 31, size: 28, color: t.accent, fallback: l.label }) +
    `</g>` +
    `<text x="92" y="${l.detail ? 46 : 52}" font-size="20" class="b a rise ${d(0.25)}">${esc(l.label)}</text>` +
    (l.detail ? `<text x="92" y="68" font-size="12" class="m a rise ${d(0.35)}">${esc(l.detail.slice(0, 26))}</text>` : "");
  return frame({
    w: 320,
    h: 90,
    t,
    period: P,
    keyframes: ["pop", "rise"],
    title: l.label,
    desc: `${l.label}: ${l.detail ?? l.url}`,
    body,
  });
}

// 9. Footer: git push, a bar of squares filling up, then "Everything up-to-date".
export async function footer({ t }) {
  const P = 10;
  const command = "$ git push origin main";
  let body = "";
  [...command].forEach((ch, i) => {
    if (ch !== " ") body += `<text x="${num(40 + i * 12)}" y="62" font-size="20" class="${i < 1 ? "m " : ""}a fade ${d(i * 0.05)}">${esc(ch)}</text>`;
  });
  const count = 50;
  const pitch = (FULL - 80) / count;
  for (let i = 0; i < count; i++) {
    const x = 40 + i * pitch;
    body += sq(x, 86, pitch - 5, t.levels[0], "", 3);
    body += sq(x, 86, pitch - 5, t.shades[1 + Math.floor((i / count) * 7)], `a pop ${d(1.3 + i * 0.035)}`, 3);
  }
  body += `<text x="40" y="146" font-size="18" class="ac b a rise ${d(3.2)}">Everything up-to-date</text>`;
  return frame({
    w: FULL,
    h: 170,
    t,
    period: P,
    keyframes: ["pop", "rise", "fade"],
    title: "git push origin main",
    desc: "git push origin main, a progress bar of squares, then: Everything up-to-date.",
    body,
  });
}
