# Spare Setu website

The landing page for the Spare Setu Android app and DataBridge. Next.js, React and Tailwind.

```bash
bun install
bun run dev      # development server
bun run lint
bunx tsc --noEmit
bun run build
```

## Where things are

| Path | What it holds |
|---|---|
| `src/app/page.tsx` | Section order |
| `src/app/globals.css` | Color tokens copied from `app/src/theme/colors.ts`, light and dark |
| `src/app/landing.css` | Page layout |
| `src/components/` | Sections. `Sections.tsx` has the static ones |
| `src/config/links.ts` | Download, video and menu links |
| `src/config/media.ts` | Screenshot paths, alt text and captions |
| `public/screenshots/` | App (`app-*.webp`) and DataBridge (`db-*`) captures |

## Design rules

- Match the app: amber accent, Geist, flat fills, 1px borders, no shadows. If the app palette changes, update `globals.css`.
- Use real screenshots as the only imagery. Take app captures with demo data.
- Full app screens are 800x1785 WebP with small transparent corners (56px on the 1280px capture), to fit the boxy phone casing in `landing.css`. The repo README uses the same files, so keep the names.
- The demo video is a link because its owner has turned off playback on other websites.
