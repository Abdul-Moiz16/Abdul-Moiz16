// Logos from simple-icons, with simple line icons for the ones it doesn't have.
import * as simpleIcons from "simple-icons";
import { esc } from "./svg.mjs";

const bySlug = new Map(
  Object.values(simpleIcons)
    .filter((icon) => icon && icon.slug)
    .map((icon) => [icon.slug, icon]),
);

// Line icons on a 24x24 grid, drawn with a stroke instead of a fill.
const LINE_ICONS = {
  linkedin:
    '<rect x="2.5" y="2.5" width="19" height="19" rx="3"/><path d="M7.5 10.5v6M7.5 7.5v.01M11.5 16.5v-6M11.5 13c0-1.7 1-2.6 2.4-2.6 1.5 0 2.6 1 2.6 2.9v3.2"/>',
  email: '<rect x="2.5" y="5" width="19" height="14" rx="2"/><path d="M3 6.5l9 6.5 9-6.5"/>',
  // simple-icons dropped the AWS logo, so AWS gets a cloud.
  aws: '<path d="M7 18.5h10.5a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.6 9.1 4.75 4.75 0 0 0 7 18.5z"/>',
  // simple-icons dropped the Java logo, so Java gets a steaming cup.
  java: '<path d="M4.5 10.5h12v4a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5z"/><path d="M16.5 11.5h1.5a2.5 2.5 0 0 1 0 5h-1.8"/><path d="M3 22h16"/><path d="M8.5 2.5c-1.2 1.3 1.2 2.2 0 4M12.5 2.5c-1.2 1.3 1.2 2.2 0 4"/>',
};

/**
 * Draw a logo into a box of `size` at (x, y) in `color`. `slug` is a
 * simple-icons slug; `fallback` is the short text for a line icon when the
 * slug is unknown (e.g. "C#").
 */
export function icon(slug, { x, y, size, color, fallback = "" }) {
  const scale = size / 24;
  const at = `transform="translate(${x} ${y}) scale(${scale})"`;
  const known = bySlug.get(slug);
  if (known) return `<path ${at} fill="${color}" d="${known.path}"/>`;
  if (LINE_ICONS[slug]) {
    return `<g ${at} fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${LINE_ICONS[slug]}</g>`;
  }
  // Generic line icon: a hexagon with up to two letters inside.
  const label = esc((fallback || slug).slice(0, 2));
  return (
    `<g ${at}><path fill="none" stroke="${color}" stroke-width="1.6" stroke-linejoin="round" d="M12 2l8.66 5v10L12 22l-8.66-5V7z"/>` +
    `<text x="12" y="15.6" font-size="9.5" text-anchor="middle" class="b" style="fill:${color}">${label}</text></g>`
  );
}

export const hasIcon = (slug) => bySlug.has(slug) || slug in LINE_ICONS;
