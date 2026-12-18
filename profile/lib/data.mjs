// Loads the fetched GitHub data (or makes sample data) and works out streaks and language squares.
import { readFile } from "node:fs/promises";
import { rng } from "./svg.mjs";

const DAY = 86400000;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

/** Sample numbers for when nothing has been fetched yet. Clearly labelled on the cards. */
function sampleData() {
  const random = rng("sample");
  const today = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate());
  const sunday = today - new Date(today).getUTCDay() * DAY;
  const start = sunday - 52 * 7 * DAY;
  const calendar = [];
  for (let t = start; t <= today; t += DAY) {
    const r = random();
    const count = r < 0.45 ? 0 : r < 0.7 ? 1 + Math.floor(random() * 2) : r < 0.9 ? 3 + Math.floor(random() * 4) : 7 + Math.floor(random() * 8);
    calendar.push({ date: iso(t), count, level: count === 0 ? 0 : count < 3 ? 1 : count < 7 ? 2 : count < 11 ? 3 : 4 });
  }
  // A clear streak to light up.
  for (let i = 0; i < 18; i++) {
    const day = calendar[calendar.length - 120 + i];
    if (day.count === 0) Object.assign(day, { count: 2, level: 1 });
  }
  return {
    sample: true,
    totals: { commits: 640, pullRequests: 48, issues: 21, stars: 96, repos: 24, contributions: calendar.reduce((s, d) => s + d.count, 0) },
    calendar,
    history: calendar.map(({ date, count }) => ({ date, count })),
    languages: [
      { name: "Python", size: 420000, color: "#3572A5" },
      { name: "TypeScript", size: 260000, color: "#3178c6" },
      { name: "Java", size: 180000, color: "#b07219" },
      { name: "JavaScript", size: 90000, color: "#f1e05a" },
      { name: "Solidity", size: 40000, color: "#AA6746" },
      { name: "Shell", size: 12000, color: "#89e051" },
      { name: "CSS", size: 6000, color: "#663399" },
    ],
  };
}

/** Longest and current streaks of days with at least one contribution. */
export function streaks(history) {
  let longest = { length: 0, start: null, end: null };
  let run = { length: 0, start: null, end: null };
  for (const day of history) {
    if (day.count > 0) {
      run = run.length ? { length: run.length + 1, start: run.start, end: day.date } : { length: 1, start: day.date, end: day.date };
      if (run.length > longest.length) longest = { ...run };
    } else {
      run = { length: 0, start: null, end: null };
    }
  }
  // Today doesn't break the current streak until it's over.
  let i = history.length - 1;
  if (i >= 0 && history[i].count === 0) i--;
  let current = { length: 0, start: null, end: null };
  while (i >= 0 && history[i].count > 0) {
    current = { length: current.length + 1, start: history[i].date, end: current.end ?? history[i].date };
    i--;
  }
  return { longest, current };
}

/**
 * Code size per language, leaving out the repos named in `excludeRepos`.
 * Falls back to the overall totals when there is no per-repo data (sample data).
 */
export function languageSizes(data, { excludeRepos = [] } = {}) {
  if (!data.repoLanguages) return data.languages;
  const sizes = new Map();
  const colors = new Map();
  for (const { repo, languages } of data.repoLanguages) {
    if (excludeRepos.includes(repo)) continue;
    for (const { name, size, color } of languages) {
      sizes.set(name, (sizes.get(name) ?? 0) + size);
      if (color) colors.set(name, color);
    }
  }
  return [...sizes]
    .map(([name, size]) => ({ name, size, color: colors.get(name) ?? null }))
    .sort((a, b) => b.size - a.size);
}

/**
 * Split 100 squares between languages by code size (largest remainder),
 * keeping the biggest `show` and folding the rest into "Other".
 */
export function languageSquares(languages, { exclude = [], show = 6 }) {
  const kept = languages.filter((l) => !exclude.includes(l.name) && l.size > 0);
  const total = kept.reduce((s, l) => s + l.size, 0);
  if (!total) return [];
  let groups = kept.slice(0, show);
  const rest = kept.slice(show).reduce((s, l) => s + l.size, 0);
  if (rest > 0) groups.push({ name: "Other", size: rest });
  groups = groups.map((g) => ({ ...g, exact: (g.size / total) * 100 }));
  groups.forEach((g) => (g.squares = Math.floor(g.exact)));
  let left = 100 - groups.reduce((s, g) => s + g.squares, 0);
  [...groups].sort((a, b) => (b.exact % 1) - (a.exact % 1)).forEach((g) => {
    if (left > 0) {
      g.squares++;
      left--;
    }
  });
  return groups.filter((g) => g.squares > 0);
}

/** The fetched data if there is any, otherwise sample data. */
export async function loadData(dataUrl) {
  try {
    const data = JSON.parse(await readFile(dataUrl, "utf8"));
    return { ...data, sample: false };
  } catch {
    return sampleData();
  }
}
