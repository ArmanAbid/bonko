// Generates the fine engraved line texture used behind Bonko surfaces.
// Run with: node scripts/generate-art.mjs
import { mkdirSync, writeFileSync } from "node:fs";

const out = new URL("../public/art/", import.meta.url);
mkdirSync(out, { recursive: true });

const round = (n) => Math.round(n * 10) / 10;

/* ---------- Wide engraved field (used behind product frame and dark sections) ---------- */
function field() {
  const w = 1600;
  const h = 760;
  const rows = [];
  for (let i = 0; i < 96; i += 1) {
    const base = 40 + i * 7.4;
    const pts = [];
    for (let x = 0; x <= w; x += 16) {
      const t = x / w;
      const y =
        base +
        Math.sin(t * Math.PI * 2 * 2.1 + i * 0.22) * (14 + i * 0.38) +
        Math.sin(t * Math.PI * 2 * 5.3 - i * 0.1) * 4;
      pts.push(`${x},${round(y)}`);
    }
    const copper = i % 17 === 0;
    rows.push(
      `<polyline points="${pts.join(" ")}" fill="none" stroke="${copper ? "#b4572f" : "#0e3a2c"}" stroke-width="${copper ? 0.8 : 0.5}" stroke-opacity="${copper ? 0.6 : 0.4}"/>`,
    );
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${rows.join("")}</svg>`;
}
writeFileSync(new URL("field.svg", out), field());

/* ---------- Paper grain texture ---------- */
const grain = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240" aria-hidden="true">
  <filter id="n"><feTurbulence type="fractalNoise" baseFrequency="0.86" numOctaves="3" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter>
  <rect width="240" height="240" filter="url(#n)" opacity="0.5"/>
</svg>`;
writeFileSync(new URL("grain.svg", out), grain);

console.log("art generated");
