// Turns a photo into a grid of brightness values, optionally with the background masked out.
import sharp from "sharp";

/**
 * Read the photo, crop it to the face, shrink it to `grid` x `grid` and
 * return rows of brightness values in 0..1, with null for background cells.
 *
 * With a `mask`, background is everything outside that ellipse (cx, cy, rx, ry
 * as fractions of the crop), plus cells inside it that are clearly green, such
 * as leaves behind the head. Without one, every cell is filled. Local contrast
 * is boosted first so that eyes, glasses and beard survive the shrink, then
 * brightness is stretched over the kept cells.
 */
export async function faceGrid(file, { crop, grid = 40, mask, gamma = 1, greenCutoff = 12, clahe = true }) {
  // sharp runs one resize per pipeline, so boost contrast at 8x first, then shrink.
  let boost = sharp(file)
    .extract({ left: crop.left, top: crop.top, width: crop.size, height: crop.size })
    .resize(grid * 8, grid * 8);
  if (clahe) boost = boost.clahe({ width: 48, height: 48, maxSlope: 3 });
  const boosted = await boost.png().toBuffer();
  const { data } = await sharp(boosted)
    .resize(grid, grid, { fit: "fill", kernel: "lanczos3" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const cells = [];
  for (let y = 0; y < grid; y++) {
    for (let x = 0; x < grid; x++) {
      const i = (y * grid + x) * 3;
      const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
      let keep = true;
      if (mask) {
        const dx = ((x + 0.5) / grid - mask.cx) / mask.rx;
        const dy = ((y + 0.5) / grid - mask.cy) / mask.ry;
        keep = dx * dx + dy * dy <= 1 && g - Math.max(r, b) <= greenCutoff;
      }
      cells.push(keep ? 0.299 * r + 0.587 * g + 0.114 * b : null);
    }
  }

  const values = cells.filter((v) => v !== null).sort((a, b) => a - b);
  const lo = values[Math.floor(values.length * 0.03)];
  const hi = values[Math.floor(values.length * 0.97)];
  const span = Math.max(1, hi - lo);

  const rows = [];
  for (let y = 0; y < grid; y++) {
    rows.push(
      cells.slice(y * grid, (y + 1) * grid).map((v) =>
        v === null ? null : Math.min(1, Math.max(0, (v - lo) / span)) ** gamma,
      ),
    );
  }
  return rows;
}
