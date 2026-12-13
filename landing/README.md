# Bonko — marketing site

The public page for Bonko, a payment workspace for payroll-style payouts on
Cardano. React 19 + TypeScript + Tailwind v4, built with Vite+ and Bun.

The app itself is one folder up; see the [top-level README](../README.md).

## Run it

```bash
bun install
bun run dev     # http://localhost:5173
bun run build   # typecheck + production build
```

Node 20+ or Bun 1.2+ works.

## Where things live

| Path | What's in it |
| --- | --- |
| `src/App.tsx` | Page order and the scroll-reveal observer |
| `src/index.css` | Design tokens (`@theme`), fonts, `.btn`, motion classes |
| `src/components/Hero.tsx` | Serif headline, aurora, 3D window intro |
| `src/components/AppWindow.tsx` | The product mock in the hero |
| `src/components/RunStage.tsx` | Pinned four-step scroll section |
| `src/components/Identity.tsx` | One recipient card changing role |
| `src/components/Chain.tsx` | Dark settlement section |
| `src/components/Footer.tsx` | Closing headline and links |
| `src/components/motion.tsx` | Hand-rolled scroll engine, no libraries |
| `public/fonts` | Self-hosted typefaces |
| `public/art` | Generative line field and grain (`scripts/generate-art.mjs`) |

## Notes

- Palette is deep pine and mint only. Pill buttons on this page, small radii in
  the app.
- Scroll motion is intentional here and only here; the app stays still.
- `src/lib/data.ts` holds the sample people and amounts used by the mock window.
  That data is illustration for the marketing page and never touches the app.
- `bun run lint` is broken on Node 24 in some environments; `bun run build` is
  the check that matters.
