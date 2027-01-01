<p align="center">
  <img src="public/logo.jpg" alt="Lag Crusher" width="300">
</p>

<h1 align="center">Lag Crusher</h1>

<p align="center">
  Keeps your mobile connection awake, with live latency and packet-loss stats.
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

## Why this exists

There was already an app that did exactly this job. It worked. Then came the ads between you and the one button you pressed, the features moved behind a paywall, and the simple thing stopped being simple.

So I built my own.

Here's the honest part: I started with **zero development experience**. I didn't know how to build an Android app, and I didn't know where to start. I just knew I was tired of it. So I learned as I went — breaking things, fixing them, breaking them again — and somehow ended up with Lag Crusher.

No investors. No subscriptions. No premium tier. No ads.

Just an app that does what it's supposed to do.

## What it does

Lag Crusher keeps your mobile data connection active by periodically pinging network-optimised endpoints, and shows live connection stats while it runs — so you can see what's happening instead of hoping for the best.

- **Network presets**: built-in configurations for Dialog, Mobitel, Hutch, and Airtel
- **Custom endpoints**: ping any URL of your choice, saved locally
- **Adjustable intervals**: 1s, 3s, 5s, 10s, or 20s between pings
- **Live statistics**: current latency, average latency, packet loss, and connection quality
- **Ping history**: your last 25 pings, with timestamps, in a scrollable log
- **Background running**: a persistent notification and background service keep the crusher going even if you close the app (it stops itself if the network drops)
- **Quick-settings tile**: start/stop from your Android quick settings panel
- **No ads, no subscriptions**: none. This is the whole point

## Worth knowing

- This app was originally built around **my own Hutch connection**, and Hutch is still the preset I test daily.
- Dialog, Mobitel, and Airtel presets are included, but may still need further tuning.
- Results vary with your carrier, device, and network conditions.
- Lag Crusher doesn't magically increase your speed or fix poor coverage. It helps keep an idle connection awake through periodic requests, and shows you the numbers.

## Getting Started

### Prerequisites

- [Bun](https://bun.sh) 1.0+: package manager and runtime
- Node.js 18+: required by Vite and tooling
- Rust (stable) + Cargo: required for Android builds ([rustup.rs](https://rustup.rs))
- Android SDK + NDK and JDK 17+: required for Android builds

### Run locally

```sh
git clone https://github.com/nightfall53/Lag-Crusher.git
cd Lag-Crusher
bun install
bun run dev
```

Then open [http://localhost:1420](http://localhost:1420) in your browser.

## Usage

1. Select your **service provider** (Dialog, Mobitel, Hutch, or Airtel), or choose **Custom URL**.
2. If using a custom URL, enter your endpoint and save it. It's stored locally.
3. Choose an **interval**: `1s` for the most responsive pinging, up to `20s` for a gentle session keeper.
4. Tap **START CRUSHER** to begin pinging.
5. Watch **live latency**, **average latency**, **packet loss**, and **quality** update in real time, and scroll the **ping log** for recent history.
6. Tap **STOP** to halt pinging. The persistent notification's Stop button and the quick-settings tile stop it too.

Provider endpoints include fallback URLs, handled automatically in `src/lib/ping.ts`. On Android, the actual pinging runs in the background service (`plugins/crusher-android`), so it keeps going when the app is closed.

## Development

| Command | Description |
|---------|-------------|
| `bun run dev` | Start the Vite dev server at http://localhost:1420 |
| `bun run test` | Run the Vitest suite (24 tests) |
| `bun run lint` | Run ESLint |
| `bun run format` | Format with Prettier |
| `bun run build` | Production web build, output to `dist/` |
| `bun run tauri android dev` | Run on a connected Android device or emulator |
| `bun run tauri android build` | Build the Android APK + AAB |

Development uses Vite in SPA mode (no SSR). Routes are file-based via TanStack Router, and `src/routeTree.gen.ts` is auto-generated, so do not edit it manually.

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

- **SPA, not SSR**: `src/main.tsx` bootstraps React as a client-only single-page app.
- **Routing**: TanStack Router with file-based routes under `src/routes/`.
- **Core logic**: `src/lib/ping.ts` performs fetch-based pings against provider-optimised URLs with fallbacks, and `src/lib/stats.ts` derives latency averages, packet loss, and quality ratings from the ping history.
- **Native wrapper**: Tauri 2 packages the SPA for Android (`src-tauri/`), with a small Android plugin under `plugins/crusher-android/`.
- **Background service**: on Android, a foreground service (`CrusherService`) owns the ping loop and the persistent notification, so crushing continues with the app closed. It stops itself when the network drops. The UI polls it for stats while open.
- **Data flow**: the main screen owns the UI state, starts/stops the service with your provider + interval, and renders the service's reported beats and stats.

No environment variables are required. Custom endpoints and preferences are stored client-side in `localStorage`.

## Troubleshooting

| Issue | Solution |
|-------|----------|
| `bun: command not found` | Install Bun from [bun.sh](https://bun.sh) and restart your shell |
| Dev server not on 5173 | This project runs on **http://localhost:1420** (see `vite.config.ts`), not the Vite default |
| `tauri` command not found | Install Rust via [rustup.rs](https://rustup.rs), then run `bun install` (the CLI is a dev dependency) |
| Android build fails (SDK/NDK) | Install Android Studio, set `ANDROID_HOME`, and install the NDK via SDK Manager |
| Ping fails / high packet loss | Try a different provider preset or a custom URL closer to your network, and check the fallback endpoints in `src/lib/ping.ts` |
| Crusher stops when I clear recents | On Xiaomi/HyperOS, enable Autostart and set Battery saver to "No restrictions" for Lag Crusher (see the Background Running panel in-app) |

## Contributing

Found a bug or have an idea? Pull requests and suggestions are welcome — especially help tuning the Dialog, Mobitel, and Airtel presets.

## License

MIT License. See [LICENSE](LICENSE) for details. Free to use and modify — keep it that way.

---

*Made out of frustration. Built from zero. Free, because it should be.*
