<p align="center">
  <img src="public/logo.jpg" alt="Lag Crusher" width="300">
</p>

<h1 align="center">Lag Crusher</h1>

<p align="center">
  Keep your mobile connection awake — with live latency and packet-loss stats.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/React-19-61DAFB.svg?logo=react&logoColor=white" alt="React 19">
  <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6.svg?logo=typescript&logoColor=white" alt="TypeScript 5.8">
  <img src="https://img.shields.io/badge/Tailwind_CSS-4.2-06B6D4.svg?logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4.2">
  <img src="https://img.shields.io/badge/Vite-8-646CFF.svg?logo=vite&logoColor=white" alt="Vite 8">
  <img src="https://img.shields.io/badge/Tauri-2-24C8DB.svg?logo=tauri&logoColor=white" alt="Tauri 2">
  <img src="https://img.shields.io/badge/License-MIT-green.svg" alt="MIT License">
</p>

---

## About

Lag Crusher is a Tauri Android app that stabilizes internet connections on Sri Lankan mobile networks (Dialog, Mobitel, Hutch, and Airtel). It continuously pings provider-optimised endpoints to prevent idle disconnects, reduce jitter, and surface live connection quality.

It started as a personal project. The existing tools that did this tended to put the basics behind a paywall — and it turns out that sitting through ads just to see whether your own connection is alive gets old fast. Lag Crusher is a straightforward alternative: no accounts, no ads, and no features locked behind a subscription. Just open it, pick your provider, and crush the lag.

## Features

- **Provider presets** — Dialog, Mobitel, Hutch, and Airtel, each with optimised ping URLs and automatic fallbacks
- **Custom endpoints** — ping any URL, with your choice saved locally
- **Configurable intervals** — 1s, 3s, 5s, or 10s between pings
- **Live stats** — current and average latency, packet loss, and an at-a-glance connection-quality rating
- **Ping log** — a scrollable history of the last 25 pings, with timestamps
- **Mobile-first UI** — a phone-optimised layout with playful themed interface effects
- **Tested** — 24 Vitest tests covering the ping and stats logic

## Getting Started

### Prerequisites

- [Bun](https://bun.sh) 1.0+ — package manager and runtime
- Node.js 18+ — required by Vite and tooling
- Rust (stable) + Cargo — required for Android builds ([rustup.rs](https://rustup.rs))
- Android SDK + NDK and JDK 17+ — required for Android builds

### Run locally

```sh
git clone https://github.com/nightfall53/Lag-Crusher.git
cd Lag-Crusher
bun install
bun run dev
```

Then open [http://localhost:3000](http://localhost:3000) in your browser.

## Usage

1. Select your **service provider** — Dialog, Mobitel, Hutch, or Airtel — or choose **Custom URL**.
2. If using a custom URL, enter your endpoint (saved to `localStorage`).
3. Choose an **interval** — `1s` (most responsive) through `10s` (battery saver).
4. Tap **START CRUSHER** to begin pinging.
5. Monitor **live latency**, **average latency**, **packet loss**, and **quality** in real time, and review the **ping log** for recent history.
6. Tap **STOP** to halt pinging.

Provider endpoints include fallback URLs, handled automatically in `src/lib/ping.ts`.

## Development

| Command | Description |
|---------|-------------|
| `bun run dev` | Start the Vite dev server at http://localhost:3000 |
| `bun run test` | Run the Vitest suite (24 tests) |
| `bun run lint` | Run ESLint |
| `bun run format` | Format with Prettier |
| `bun run build` | Production web build → `dist/` |
| `bun run tauri android dev` | Run on a connected Android device or emulator |
| `bun run tauri android build` | Build the Android APK + AAB |

Development uses Vite in SPA mode (no SSR). Routes are file-based via TanStack Router — `src/routeTree.gen.ts` is auto-generated and should not be edited manually.

## Project Structure

```
lag-crusher/
├── src/
│   ├── __tests__/        # Ping and stats tests
│   ├── components/       # UI components
│   ├── lib/              # Ping logic, stats calculations, utilities
│   ├── routes/           # File-based routes (TanStack Router)
│   ├── main.tsx          # SPA entry point
│   ├── router.tsx        # Router configuration
│   └── styles.css        # Global styles and Tailwind theme
├── public/               # Static assets
├── plugins/              # Android plugin (native tile/service)
├── src-tauri/            # Tauri Android wrapper and Rust backend
└── package.json          # Dependencies and scripts
```

## Technology

| Technology | Version | Purpose |
|------------|---------|---------|
| React | 19.2 | UI framework |
| TypeScript | 5.8 | Type safety |
| TanStack Router | 1.170 | File-based client routing |
| Tailwind CSS | 4.2 | Utility-first styling |
| Vite | 8 | Build tool (SPA) |
| Tauri | 2 | Android native wrapper |
| Vitest | 3.2 | Testing |

## Architecture

- **SPA, not SSR** — `src/main.tsx` bootstraps React as a client-only single-page app.
- **Routing** — TanStack Router with file-based routes under `src/routes/`.
- **Core logic** — `src/lib/ping.ts` performs fetch-based pings against provider-optimised URLs with fallbacks; `src/lib/stats.ts` derives latency averages, packet loss, and quality ratings from the ping history.
- **Native wrapper** — Tauri 2 packages the SPA for Android (`src-tauri/`), with a small Android plugin under `plugins/crusher-android/`.
- **Data flow** — the main screen owns the ping-interval state, calls `ping.ts` on each tick, accumulates results, and feeds `stats.ts` for display and the ping log.

No environment variables are required. Custom endpoints and preferences are stored client-side in `localStorage`.

## Troubleshooting

| Issue | Solution |
|-------|----------|
| `bun: command not found` | Install Bun from [bun.sh](https://bun.sh) and restart your shell |
| Dev server not on 5173 | This project runs on **http://localhost:3000**, not the Vite default |
| `tauri` command not found | Install Rust via [rustup.rs](https://rustup.rs), then run `bun install` (the CLI is a dev dependency) |
| Android build fails (SDK/NDK) | Install Android Studio, set `ANDROID_HOME`, and install the NDK via SDK Manager |
| Ping fails / high packet loss | Try a different provider preset or a custom URL closer to your network, and check the fallback endpoints in `src/lib/ping.ts` |

## License

MIT License — see [LICENSE](LICENSE) for details.
