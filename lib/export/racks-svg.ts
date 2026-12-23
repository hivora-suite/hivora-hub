// Front view of racks as a standalone SVG (export of the "Baies" tab): plain colours and fonts so
// it reads the same outside the hub. Pure (type imports only): scripts/check-export.mjs runs it.
import type { Rack } from "@/types/org";

const U = 22; // px per unit
const RACK_W = 380;
const RAIL = 30; // unit numbers column
const GAP = 48;
const MARGIN = 32;
const HEAD = 76; // title + subtitle
const RACK_HEAD = 30; // rack name above its frame
const C = { bg: "#f6f4ef", frame: "#2a2521", slot: "#fbfaf7", line: "#e3dfd6", text: "#2a2521", muted: "#6b645c", device: "#fdf6e7", edge: "#c98b1e" };
const FONT = "Outfit, 'Helvetica Neue', Arial, sans-serif";

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** Cut to about `px` wide (average glyph ~0.55 em), with an ellipsis. */
const fit = (s: string, px: number, size: number) => {
  const max = Math.max(1, Math.floor(px / (size * 0.55)));
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};

/** `racks` side by side under a title; returns the SVG and its size (px). */
export function racksSvg(racks: Rack[], { title, subtitle, roles }: { title: string; subtitle: string; roles: Record<string, string> }) {
  const tallest = Math.max(1, ...racks.map((r) => r.height));
  const width = Math.max(MARGIN * 2 + racks.length * RACK_W + (racks.length - 1) * GAP, 520);
  const height = MARGIN + HEAD + RACK_HEAD + tallest * U + 16 + MARGIN;
  const parts: string[] = [
    `<rect width="${width}" height="${height}" fill="${C.bg}"/>`,
    `<text x="${MARGIN}" y="${MARGIN + 26}" font-size="24" font-weight="600" fill="${C.text}">${esc(title)}</text>`,
    `<text x="${MARGIN}" y="${MARGIN + 50}" font-size="13" fill="${C.muted}">${esc(subtitle)}</text>`,
  ];
  racks.forEach((r, i) => {
    const x = MARGIN + i * (RACK_W + GAP);
    const top = MARGIN + HEAD + RACK_HEAD;
    const used = r.devices.reduce((n, d) => n + d.uHeight, 0);
    parts.push(
      `<text x="${x}" y="${top - 10}" font-size="15" font-weight="600" fill="${C.text}">${esc(fit(r.name, RACK_W - 90, 15))}</text>`,
      `<text x="${x + RACK_W}" y="${top - 10}" font-size="12" fill="${C.muted}" text-anchor="end">${used}/${r.height} U</text>`,
      `<rect x="${x - 6}" y="${top - 6}" width="${RACK_W + 12}" height="${r.height * U + 12}" rx="4" fill="${C.frame}"/>`,
      `<rect x="${x + RAIL}" y="${top}" width="${RACK_W - RAIL}" height="${r.height * U}" fill="${C.slot}"/>`
    );
    for (let u = 1; u <= r.height; u++) {
      const y = top + (r.height - u) * U;
      parts.push(
        `<text x="${x + RAIL - 8}" y="${y + U / 2 + 4}" font-size="10" fill="#d9d4c9" text-anchor="end">${u}</text>`,
        `<line x1="${x + RAIL}" y1="${y + U}" x2="${x + RACK_W}" y2="${y + U}" stroke="${C.line}" stroke-width="1"/>`
      );
    }
    for (const d of r.devices) {
      const y = top + (r.height - (d.rackU + d.uHeight - 1)) * U + 1;
      const h = d.uHeight * U - 2;
      const w = RACK_W - RAIL - 4;
      const detail = [roles[d.role] ?? d.role, d.vendor, d.model].filter(Boolean).join(" · ");
      const dash = d.status === "planned" ? ` stroke-dasharray="5 3"` : "";
      const fade = d.status === "retired" ? ` opacity="0.5"` : "";
      parts.push(`<g${fade}><rect x="${x + RAIL + 2}" y="${y}" width="${w}" height="${h}" rx="3" fill="${C.device}" stroke="${C.edge}" stroke-width="1.2"${dash}/>`);
      if (d.uHeight > 1) {
        parts.push(
          `<text x="${x + RAIL + 12}" y="${y + h / 2 - 2}" font-size="12" font-weight="600" fill="${C.text}">${esc(fit(d.name, w - 50, 12))}</text>`,
          `<text x="${x + RAIL + 12}" y="${y + h / 2 + 13}" font-size="10" fill="${C.muted}">${esc(fit(detail, w - 50, 10))}</text>`
        );
      } else {
        const name = fit(d.name, w * 0.45, 11);
        parts.push(
          `<text x="${x + RAIL + 12}" y="${y + h / 2 + 4}" font-size="11" font-weight="600" fill="${C.text}">${esc(name)}<tspan font-weight="400" fill="${C.muted}">  ${esc(fit(detail, w - 60 - name.length * 6, 10))}</tspan></text>`
        );
      }
      parts.push(`<text x="${x + RACK_W - 8}" y="${y + h / 2 + 4}" font-size="10" fill="${C.muted}" text-anchor="end">${d.uHeight} U</text></g>`);
    }
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${FONT}">${parts.join("")}</svg>`;
  return { svg, width, height };
}
