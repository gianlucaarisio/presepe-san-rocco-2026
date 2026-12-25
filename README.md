# 🎄 Presepe San Rocco 2026

An interactive, synchronized audio-text reader for the Nativity scene at San
Rocco Church. The editorial text is server-rendered, and the integrated audio
guide highlights the paragraph being read aloud. Tap any paragraph to jump the
audio to that point, or simply press play and let the page follow along.

<p align="center">
  <img src="./public/San-Rocco-2026.webp" alt="Presepe San Rocco 2026" width="300">
</p>

## ✨ Features

- 📖 **Synchronized reader** - The active paragraph is derived from the audio
  position via validated alignment data (`[startMs, endMs)` intervals). Inside
  the short alignment gaps (silences between passages) nothing is highlighted.
- 🎵 **Audio player dock** - Play/pause, seek slider (1-second steps), time and
  duration labels, previous/next paragraph, and mute. Backed by a single shared
  playback controller, so every control stays in sync; the server supports
  `Range` requests, so seeking works across the whole 4.3 MB track.
- 👆 **Click / tap / keyboard to seek** - Activating an aligned paragraph moves
  the audio position to its alignment start (Enter or Space when focused).
  Paragraphs without alignment render as plain, non-interactive text and can
  never trigger an invalid seek.
- 🔄 **Auto-scroll with manual-reading suspension** - While playing, the active
  paragraph is kept in view above the player dock. Scrolling manually (wheel,
  touch, scrollbar, or scroll keys) suspends following and shows a
  **"Riprendi"** control; following also resumes on seek, paragraph activation,
  paragraph stepping, or pressing play.
- 📱 **Mobile-first, responsive** - Works from 320 px phones to desktop, with
  ≥44 px touch targets, safe-area-aware player padding, and no horizontal
  overflow.
- ♿ **Accessible** - Italian document language (`lang="it"`), native button and
  range controls, visible focus outlines, `aria-current` on the active
  paragraph, polite live-region status messages, and `prefers-reduced-motion`
  support (instant scrolling, no transitions/transforms).
- 🛠️ **Graceful degradation** - If the audio fails to load, an error is shown
  and transport is disabled, but the full text stays readable. If alignment
  data is missing or invalid, the reader falls back to unsynchronized text.
- ⚡ **Server-side rendering (SSR)** - Fast initial page loads and
  SEO-friendly markup; unknown routes return a true HTTP 404.
- 📊 **Analytics** - Vercel Analytics and Cloudflare Web Analytics.

## 🎧 How listening works

1. Press **Ascolta** in the fixed bottom player.
2. The paragraph being read is highlighted and scrolled into the reading area
   above the player.
3. Scroll away to read ahead — following pauses and a **Riprendi** button
   appears in the player.
4. Tap a paragraph, use the slider, or step with **previous/next paragraph**
   to jump to another point. When playback ends, **Riascolta** restarts from
   the beginning.

## 🛠️ Tech Stack

- **[React 19](https://react.dev/)** + **[TypeScript](https://www.typescriptlang.org/)**
- **[Vite 6](https://vitejs.dev/)** - dev server and dual client/SSR builds
- **[Tailwind CSS 4](https://tailwindcss.com/)** - utility styling plus a small
  custom reader/player stylesheet (`src/index.css`)
- **[React Router 7](https://reactrouter.com/)** - routing with SSR entry points
- **[Express 5](https://expressjs.com/)** (+ `sirv`, `compression`) - SSR server
- **[Vercel](https://vercel.com/)** - serverless deployment
- **Testing** - Node's built-in test runner (`node:test`), no extra test
  dependencies

## 🧭 Architecture

The app is layered so editorial content, timing data, and playback stay
independent and each side can change without breaking the others:

- **`src/data-model/`** - Pure types and a validation layer for editorial
  content, audio tracks, segment alignment, and the experience manifest.
  Validators report errors with JSON-path locations and never repair data.
  Alignment items must be chronologically ordered and non-overlapping;
  touching intervals and gaps are allowed.
- **`src/content/`** - Bundled JSON for the 2026 experience (9 sections,
  32 paragraphs; 32 segment-alignment items, last ending at 368100 ms; one
  `m4a` track) plus a loader that validates everything at startup. Invalid
  alignment is downgraded to `null` so the text remains fully readable.
- **`src/audio/`** - A framework-agnostic `PlaybackController` owns the single
  `HTMLAudioElement` (source fallback, integer-ms state, cleanup on dispose).
  `PlaybackProvider` exposes it via React context and `useSyncExternalStore`;
  it is created client-side only, never during SSR.
- **`src/reader/`** - Pure synchronization helpers (`activeParagraph.ts`,
  `navigation.ts`, `scrollLogic.ts` — all unit-tested) and the
  `useAutoScroll` hook that implements follow / manual-suspension / scrubbing
  behavior.
- **`src/components/`** - `ParagraphText` (rich-text runs, optional seek
  button) and `PlaybackBar` (transport controls reading the shared snapshot).
- **`src/pages/Reader.tsx`** - Wires playback position → active paragraph →
  auto-scroll, and renders sections as paragraphs, styled quotes, and prayers.

## 📁 Project Structure

```
presepe-san-rocco-2026/
├── public/                            # Static assets
│   ├── Presepe_2026_audio.m4a         # Audio guide (~4.3 MB)
│   ├── San-Rocco-2026.webp            # Favicon and OG image
│   ├── Presepe-2026.pdf               # Printable text
│   └── Presepe-2026.md                # Plain-text editorial source
├── src/
│   ├── audio/                         # PlaybackController, context, provider, hook
│   ├── components/
│   │   ├── ParagraphText.tsx          # Paragraph with optional seek button
│   │   └── PlaybackBar.tsx            # Fixed player dock
│   ├── content/                       # Experience JSON + validated loader
│   ├── data-model/                    # Content/audio/alignment models + validation
│   ├── reader/                        # Active-paragraph, navigation, scroll logic
│   ├── pages/
│   │   ├── Reader.tsx                 # Synchronized reader (route "/")
│   │   └── NotFound.tsx               # 404 page
│   ├── App.tsx                        # Routes + PlaybackProvider
│   ├── entry-client.tsx               # Client hydration entry
│   ├── entry-server.tsx               # SSR render entry
│   └── index.css                      # Tailwind + reader/player styles
├── api/index.js                       # Vercel serverless function
├── server.js                          # Express SSR server (dev + production)
├── startServer.js                     # Server starter (PORT env, default 5173)
├── index.html                         # HTML template (lang="it", SEO meta)
├── vercel.json                        # Vercel rewrites/functions config
├── vite.config.ts                     # Vite config (dev SSR ESM aliasing, prod inlining)
├── tailwind.config.js                 # Tailwind theme colors
└── package.json                       # Dependencies and scripts
```

> Earlier-iteration files (`Home`, `ComingSoon`, `Layout`, `Header`,
> `AudioPlayer`, `hooks/useAudio`, `constants`) remain in the tree but are not
> routed or bundled; the live app is `Reader` + `PlaybackBar` above.

## 🚀 Getting Started

### Prerequisites

- **Node.js 24.x** (see `.nvmrc`)
- **npm**

### Installation

1. **Clone the repository**

   ```bash
   git clone https://github.com/gianlucaarisio/presepe-san-rocco-2026.git
   cd presepe-san-rocco-2026
   ```

2. **Install dependencies**

   ```bash
   npm install
   ```

3. **Start the development server**

   ```bash
   npm run dev
   ```

   The app will be available at `http://localhost:5173` (override with `PORT`).

## 📜 Available Scripts

| Script                 | Description                                     |
| ---------------------- | ----------------------------------------------- |
| `npm run dev`          | Development server with HMR and SSR (port 5173) |
| `npm run build`        | Build client and SSR bundles for production     |
| `npm run build:client` | Build the client bundle only                    |
| `npm run build:server` | Build the SSR server bundle only                |
| `npm run preview`      | Preview the production build locally            |
| `npm run lint`         | ESLint with zero-warnings policy                |
| `npm run lint:fix`     | Auto-fix lint issues                            |
| `npm run type-check`   | TypeScript type checking                        |
| `npm run format`       | Format `src/` with Prettier                     |
| `npm run format:check` | Check formatting                                |
| `npm run test`         | Lint + type-check + format check + unit tests   |
| `npm run test:unit`    | Unit tests only (`node --test`, 57 tests)       |
| `npm run clean`        | Remove `dist` and `node_modules`                |

## ✅ Testing

Unit tests live next to the code they cover and run on Node's built-in test
runner — no browser or DOM test environment is required:

- `src/audio/playback.test.ts` - PlaybackController state machine (loading,
  play/pause, seeking, ended/replay, source fallback, fatal-error handling,
  dispose cleanup) using a fake audio element.
- `src/reader/activeParagraph.test.ts` - Interval resolution: boundaries,
  gaps, before-first/after-end, malformed items.
- `src/reader/navigation.test.ts` - Paragraph seek targets and previous/next
  resolution, including gaps and audio end.
- `src/reader/scrollLogic.test.ts` - Reading-band geometry, scroll targets,
  reduced-motion behavior, and manual-scroll key policy.

Run everything with `npm test`. The app was additionally verified manually in
headless Chrome (playback, seeking, auto-scroll suspension, keyboard and
touch-sized targets, reduced motion, responsive widths, and the production
server's status codes). Safari/iOS, Firefox on physical devices, and real
screen readers have **not** yet been tested — the implementation uses standard
web platform features (native audio, range inputs, buttons), but please treat
unverified platforms accordingly.

## 🏗️ Build & Production

The application uses a dual-build approach for SSR:

1. **Client build** - optimized browser bundle in `dist/client/`
2. **Server build** - SSR bundle in `dist/server/`

```bash
npm run build
npm run preview   # serve the production build locally
```

The production server serves static assets with gzip compression, answers
HTTP `Range` requests for the audio file (required for seeking), returns true
404s for unknown routes and missing assets, and never leaks stack traces.

## 🌐 Deployment

### Vercel (Recommended)

The app uses a custom Vite + Express SSR serverless function on Vercel. It is
not using React Router Framework Mode, so the `@vercel/react-router` preset is
not part of this deployment setup.

In Vercel Dashboard → **Project Settings → Build and Deployment**, configure:

- Framework Preset: **Other**
- Build Command: `npm run build`
- Install Command: `npm ci`
- Do not override the Output Directory to `dist/client`; Express serves the
  client build from the SSR function.

Set **Node.js Version** to **24.x** under **Project Settings → General** (the
version in `.nvmrc`).

`vercel.json` rewrites all requests to `api/index.js`, which exports the
Express app; the function deployment includes both `dist/client` and
`dist/server`.

### Environment Variables

- `NODE_ENV=production` - set automatically in production (`npm run preview`
  sets it locally)
- `PORT` - server port (default 5173 locally; assigned by the platform in
  production)

## 🎨 Design System

### CSS Custom Properties

Consistent theming via CSS variables (mirrored in `tailwind.config.js`):

```css
--color-bg-primary: #f8fafc; /* Page background */
--color-text-primary: #1e293b; /* Body text */
--color-accent-start: #d6e8db; /* Active-paragraph highlight */
--color-accent-end: #a8cdb3; /* Highlight edge / decorative accents */
--color-accent-strong: #00843d; /* Focus outlines and slider accent */
```

### Content Model

Editorial content is a hierarchy of
`EditorialDocument → Section → Block → Paragraph → RichTextRun`, where each
block is one of:

- **paragraph** - regular body text
- **quote** - blockquote with optional attribution
- **prayer** - centered prayer group with accent background

Paragraphs can contain bold/italic runs and line breaks (`\n`, preserved with
`whitespace-pre-line`). The first section's heading is the page title
(`h1`); remaining section headings are `h2`.

## 🔧 Configuration Files

- `tsconfig.json` / `tsconfig.node.json` - strict TypeScript (`strict`,
  `noUnusedLocals`, `noUnusedParameters`); app code in `src/`
- `eslint.config.ts` - TypeScript ESLint, React, Hooks, and Refresh rules
  with a zero-warnings policy
- `.prettierrc` - Prettier formatting, enforced by `npm run format:check`
- `vite.config.ts` - in production builds the router is inlined into the SSR
  bundle; in dev it is aliased to its ESM build so Vite SSR can load it

## 📱 Browser Support

Built on standard platform features (native `<audio>`, `<input type="range">`,
`useSyncExternalStore`, CSS `env()` safe areas) and fluid layouts from 320 px
up. Verified in headless Chrome; Safari/iOS, Firefox, and screen readers are
untested as noted under [Testing](#-testing).

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Make your changes
4. Run `npm run format` and `npm run test`
5. Commit your changes (`git commit -m 'Add amazing feature'`)
6. Push to the branch (`git push origin feature/amazing-feature`)
7. Open a Pull Request

Please keep editorial text and alignment timestamps unchanged unless you are
intentionally revising them through the data model in `src/data-model/`, and
add unit tests next to any playback/reader logic you touch.

## 📄 License

This project is created for San Rocco Church. All rights reserved.

## 🙏 Acknowledgments

- **San Rocco Church** - For the beautiful Nativity scene
- **Content Authors** - For the narrative and audio guide
- **Open Source Community** - For the amazing tools and libraries

## 📞 Contact

For questions or support, please contact the San Rocco Church office.

---

**Made with ❤️ for the San Rocco community**
