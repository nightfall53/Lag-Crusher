import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { JojoFxProvider, useDramatic, useJojoFx } from "@/lib/jojo-fx";
import { JojoSelect, type Option } from "@/components/JojoSelect";
import { calcAverage, calcLoss, connectionQuality, QUALITY_LABELS } from "@/lib/stats";
import { pingWithFallback } from "@/lib/ping";
import { invoke } from "@tauri-apps/api/core";
import { getVersion } from "@tauri-apps/api/app";
import { openUrl } from "@tauri-apps/plugin-opener";
import { checkForUpdate, type UpdateInfo } from "@/lib/updater";
import tauriConf from "../../src-tauri/tauri.conf.json";

const FALLBACK_VERSION = (tauriConf as { version: string }).version;

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "LagCrusher — reimagined by nightfall53" },
      {
        name: "description",
        content:
          "Crush lag on Dialog, Mobitel, Hutch and Airtel mobile internet with a looping pinger. Pick a provider or custom URL, set the interval, and unleash Stand Power.",
      },
      { property: "og:title", content: "LagCrusher — reimagined by nightfall53" },
      {
        property: "og:description",
        content:
          "A menacing pinger UI for Sri Lankan networks: provider presets, interval control, live latency readout.",
      },
    ],
  }),
  component: () => (
    <JojoFxProvider>
      <PingerScreen />
    </JojoFxProvider>
  ),
});

type ProviderOption = Option & { urls: string[] };

const PROVIDERS: ProviderOption[] = [
  {
    value: "dialog",
    label: "Dialog",
    sub: "Dialog Axiata · optimized nodes",
    urls: ["https://selfcare.dialog.lk/", "https://www.dialog.lk/favicon.ico"],
  },
  {
    value: "mobitel",
    label: "Mobitel",
    sub: "SLT-Mobitel · optimized nodes",
    urls: ["https://mas.mobitel.lk/", "https://www.mobitel.lk/favicon.ico"],
  },
  {
    value: "hutch",
    label: "Hutch",
    sub: "Hutchison · optimized nodes",
    urls: ["https://selfcare.hutch.lk/selfcare/login.html", "https://hutch.lk/favicon.ico"],
  },
  {
    value: "airtel",
    label: "Airtel",
    sub: "Airtel Lanka · optimized nodes",
    urls: ["https://my.airtel.lk/", "https://www.airtel.lk/favicon.ico"],
  },
  { value: "custom", label: "Custom URL", sub: "Your own address", urls: [] },
];

const INTERVALS: Option[] = [
  { value: "1000", label: "1 Second", sub: "Aggressive · オラオラ" },
  { value: "3000", label: "3 Seconds", sub: "Balanced" },
  { value: "5000", label: "5 Seconds", sub: "Steady" },
  { value: "10000", label: "10 Seconds", sub: "Battery saver" },
  { value: "20000", label: "20 Seconds", sub: "Session keeper" },
];

type Beat = { id: number; ms: number | null; at: string };

const BG_SFX = [
  "ゴゴゴゴ",
  "ドドドド",
  "オラオラオラ",
  "無駄無駄無駄",
  "ババババ",
  "シュタタタ",
  "メメタァ",
  "ズキュゥゥン",
  "ドギャーン",
  "ギュオオオ",
  "パキッ",
  "ボボボボ",
];

const BG_CHARS = [...BG_SFX.join("")];

type BgPhase = "idle" | "out" | "in";

type BgLetter = {
  id: number;
  ch: string;
  phase: BgPhase;
  left: number;
  top: number;
  size: number;
  dur: number;
  delay: number;
  dx: number;
  dy: number;
  rot: number;
  scale: number;
};

function makeBgLetters(): BgLetter[] {
  const letters: BgLetter[] = [];
  for (let w = 0; w < 6; w++) {
    const word = BG_SFX[Math.floor(Math.random() * BG_SFX.length)] ?? "ゴゴゴゴ";
    const text = word.repeat(3);
    for (const ch of text) {
      letters.push({
        id: letters.length,
        ch,
        phase: "idle",
        left: 2 + Math.random() * 94,
        top: 2 + Math.random() * 94,
        size: 20 + Math.random() * 38,
        dur: 4 + Math.random() * 7,
        delay: -Math.random() * 11,
        dx: Math.random() * 16 - 8,
        dy: -(6 + Math.random() * 26),
        rot: Math.random() * 16 - 8,
        scale: 0.85 + Math.random() * 0.5,
      });
    }
  }
  return letters;
}

function PingerScreen() {
  const drama = useDramatic();
  const { backBurst } = useJojoFx();
  const [provider, setProvider] = useState(() => {
    try {
      const v = localStorage.getItem("lagcrusher-provider");
      return v && PROVIDERS.some((p) => p.value === v) ? v : "dialog";
    } catch {
      return "dialog";
    }
  });
  const [interval, setInterval_] = useState(() => {
    try {
      const v = localStorage.getItem("lagcrusher-interval");
      return v && INTERVALS.some((i) => i.value === v) ? v : "3000";
    } catch {
      return "3000";
    }
  });
  const [customUrl, setCustomUrl] = useState("");
  const [savedUrl, setSavedUrl] = useState("");
  const [running, setRunning] = useState(false);
  const [nativeMode, setNativeMode] = useState<boolean | null>(null);
  const [batteryExempt, setBatteryExempt] = useState(false);
  const [showTip, setShowTip] = useState(false);

  const dismissTip = () => {
    try {
      localStorage.setItem("lagcrusher-seen-recents-tip", "1");
    } catch {}
    setShowTip(false);
  };
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);

  // Check GitHub for a newer release (once per launch, dismissible per version)
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const current = await getVersion().catch(() => FALLBACK_VERSION);
        const info = await checkForUpdate(current);
        if (!alive || !info) return;
        let dismissed: string | null = null;
        try {
          dismissed = localStorage.getItem("lagcrusher-dismissed-update");
        } catch {}
        if (dismissed !== info.version) setUpdateInfo(info);
      } catch {}
    })();
    return () => {
      alive = false;
    };
  }, []);
  const [beats, setBeats] = useState<Beat[]>([]);
  const [bgLetters, setBgLetters] = useState<BgLetter[]>(() => makeBgLetters());
  const bgLettersRef = useRef(bgLetters);
  bgLettersRef.current = bgLetters;

  // Convert a random subset of letters in place at irregular intervals:
  // each fades/shrinks out, swaps character midway, then morphs back in.
  useEffect(() => {
    let alive = true;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const later = (fn: () => void, ms: number) => {
      const id = setTimeout(() => {
        timers.delete(id);
        if (alive) fn();
      }, ms);
      timers.add(id);
    };
    const convert = (id: number, delay: number) => {
      later(() => {
        setBgLetters((prev) => prev.map((l) => (l.id === id ? { ...l, phase: "out" as const } : l)));
        later(() => {
          const ch = BG_CHARS[Math.floor(Math.random() * BG_CHARS.length)] ?? "ゴ";
          setBgLetters((prev) =>
            prev.map((l) => (l.id === id ? { ...l, ch, phase: "in" as const } : l)),
          );
          later(() => {
            setBgLetters((prev) =>
              prev.map((l) => (l.id === id ? { ...l, phase: "idle" as const } : l)),
            );
          }, 460);
        }, 440);
      }, delay);
    };
    const loop = () => {
      later(() => {
        const ids = bgLettersRef.current.filter((l) => l.phase === "idle").map((l) => l.id);
        const picks = [...ids].sort(() => Math.random() - 0.5).slice(0, 8 + Math.floor(Math.random() * 18));
        picks.forEach((pid, i) => convert(pid, i * (25 + Math.random() * 65)));
        loop();
      }, 1400 + Math.random() * 2600);
    };
    loop();
    return () => {
      alive = false;
      timers.forEach(clearTimeout);
    };
  }, []);
  const [count, setCount] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);
  const intervalRef = useRef("3000");
  const logRef = useRef<HTMLDivElement>(null);
  const fadeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [thumb, setThumb] = useState({ top: 0, height: 0, visible: false });

  const handleLogScroll = useCallback(() => {
    const el = logRef.current;
    if (!el) return;
    const max = el.scrollHeight - el.clientHeight;
    if (max <= 0) {
      setThumb((t) => ({ ...t, height: 0, visible: false }));
      return;
    }
    const height = Math.max(24, (el.clientHeight / el.scrollHeight) * el.clientHeight);
    setThumb({ top: (el.scrollTop / max) * (el.clientHeight - height), height, visible: true });
    if (fadeTimer.current) clearTimeout(fadeTimer.current);
    fadeTimer.current = setTimeout(() => setThumb((t) => ({ ...t, visible: false })), 1200);
  }, []);

  useEffect(() => {
    handleLogScroll();
  }, [beats.length, handleLogScroll]);

  useEffect(
    () => () => {
      if (fadeTimer.current) clearTimeout(fadeTimer.current);
    },
    [],
  );

  useEffect(() => {
    intervalRef.current = interval;
  }, [interval]);

  useEffect(() => {
    try {
      localStorage.setItem("lagcrusher-provider", provider);
    } catch {}
  }, [provider]);

  useEffect(() => {
    try {
      localStorage.setItem("lagcrusher-interval", interval);
    } catch {}
  }, [interval]);

  useEffect(() => {
    const stored = localStorage.getItem("stand-pinger-url");
    if (stored) {
      setSavedUrl(stored);
      setCustomUrl(stored);
    }
  }, []);

  const getTargets = useCallback((): string[] => {
    if (provider === "custom") {
      const url = savedUrl || customUrl;
      return url ? [url] : [];
    }
    const p = PROVIDERS.find((p) => p.value === provider);
    return p?.urls ?? [];
  }, [provider, savedUrl, customUrl]);

  // Native mode: the Android service owns the kick loop; poll its stats.
  // Browser preview (no native plugin): fall back to the JS loop below.
  const prevRunningRef = useRef(false);
  const lastRestartAtRef = useRef(0);
  useEffect(() => {
    if (nativeMode === false) return;
    let alive = true;
    const poll = async () => {
      try {
        const stats = await invoke<{
          running: boolean;
          pingCount: number;
          intervalMs: number;
          batteryExempt: boolean;
          desiredRunning: boolean;
          urls: string[];
          beats: { ms: number; at: number }[];
        }>("get_crusher_stats");
        if (!alive) return;
        setNativeMode(true);
        // On a fresh "running" observation (app reopened / tile-started),
        // sync the UI selections to what the service is actually running.
        if (stats.running && !prevRunningRef.current) {
          if (stats.intervalMs > 0) setInterval_(String(stats.intervalMs));
          if (stats.urls?.length) {
            const match = PROVIDERS.find(
              (p) => p.value !== "custom" && stats.urls.some((u) => p.urls.includes(u)),
            );
            if (match) {
              setProvider(match.value);
            } else {
              setProvider("custom");
              const first = stats.urls[0];
              if (first) {
                setSavedUrl(first);
                setCustomUrl(first);
              }
            }
          }
        }
        prevRunningRef.current = stats.running;
        setRunning(stats.running);
        // Auto-resume: process/service was killed (e.g. recents swipe on
        // HyperOS) while the crusher was desired-running. Restart it,
        // throttled so a kill-loop can't spin. Real stops clear the desired
        // flag natively, so this never overrides a user stop.
        if (!stats.running && stats.desiredRunning) {
          const now = Date.now();
          if (now - lastRestartAtRef.current > 10_000) {
            lastRestartAtRef.current = now;
            const urls = getTargets();
            if (urls.length) {
              invoke("start_crusher", { urls, intervalMs: Number(intervalRef.current) }).catch(
                () => {},
              );
            }
          }
        }
        setCount(stats.pingCount);
        setBatteryExempt(stats.batteryExempt);
        setBeats(
          stats.beats.map((b) => ({
            id: b.at,
            ms: b.ms < 0 ? null : b.ms,
            at: new Date(b.at).toLocaleTimeString(),
          })),
        );
      } catch {
        if (alive) setNativeMode(false);
      }
    };
    poll();
    const id = setInterval(poll, 2000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [nativeMode]);

  // Changing provider/interval while running reconfigures the live service.
  const applyProvider = (p: string) => {
    setProvider(p);
    if (!running) return;
    const urls =
      p === "custom"
        ? savedUrl
          ? [savedUrl]
          : []
        : (PROVIDERS.find((x) => x.value === p)?.urls ?? []);
    if (urls.length) {
      invoke("start_crusher", { urls, intervalMs: Number(interval) }).catch(() => {});
    }
  };

  const applyInterval = (iv: string) => {
    setInterval_(iv);
    if (!running) return;
    const urls = getTargets();
    if (urls.length) {
      invoke("start_crusher", { urls, intervalMs: Number(iv) }).catch(() => {});
    }
  };

  // JS ping loop — browser preview fallback only (never in native mode).
  useEffect(() => {
    if (!running || nativeMode !== false) return;
    const targets = getTargets();
    if (targets.length === 0) return;

    let alive = true;

    const loop = async () => {
      if (!alive) return;
      const ms = await pingWithFallback(targets);
      if (!alive) return;
      const id = ++seq.current;
      setBeats((prev) => [{ id, ms, at: new Date().toLocaleTimeString() }, ...prev.slice(0, 24)]);
      setCount((c) => c + 1);
      timer.current = setTimeout(loop, Number(intervalRef.current));
    };

    loop();

    return () => {
      alive = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [running, getTargets, nativeMode]);

  useEffect(() => {
    if (!running) return;
    const spawn = () => {
      const x = Math.random() * window.innerWidth;
      const y = Math.random() * window.innerHeight;
      backBurst(x, y);
    };
    spawn();
    const id = setInterval(spawn, 1600);
    return () => clearInterval(id);
  }, [running, backBurst]);

  const latest = beats[0];
  const avg = calcAverage(beats);
  const loss = calcLoss(beats);
  const quality = connectionQuality(latest?.ms, navigator.onLine);
  const target = getTargets()[0] ?? "";
  const selectedProvider = PROVIDERS.find((p) => p.value === provider);
  const targetLabel =
    provider === "custom" ? target || "Set a target URL" : (selectedProvider?.sub ?? "Provider endpoint");

  return (
    <main className="inkwash relative min-h-screen overflow-hidden pb-16">
      <div className="halftone pointer-events-none absolute inset-0 opacity-[0.12]" />
      <div className="pointer-events-none absolute inset-0 overflow-hidden opacity-30">
        {bgLetters.map((l) => (
          <span
            key={l.id}
            className="absolute"
            style={{ left: `${l.left}%`, top: `${l.top}%`, fontSize: `${l.size}px` }}
          >
            <span
              className={`inline-block ${
                l.phase === "out" ? "letter-convert-out" : l.phase === "in" ? "letter-convert-in" : ""
              }`}
            >
              <span
                className="animate-letter-drift font-jp text-paper inline-block font-black will-change-transform"
                style={
                  {
                    animationDuration: `${l.dur}s`,
                    animationDelay: `${l.delay}s`,
                    "--dx": `${l.dx}px`,
                    "--dy": `${l.dy}px`,
                    "--rot": `${l.rot}deg`,
                    "--sc": `${l.scale}`,
                  } as CSSProperties
                }
              >
                {l.ch}
              </span>
            </span>
          </span>
        ))}
      </div>

      <div className="relative mx-auto w-full max-w-md px-5 pt-8">
        <header className="animate-stamp">
          <h1 className="jojo-title text-5xl leading-[0.85]">
            Lag
            <br />
            Crusher
          </h1>
          <p className="font-slab text-cyan mt-2 text-right text-sm tracking-[0.2em] uppercase">
            reimagined by nightfall53
          </p>
          <p className="text-paper/70 font-jp mt-3 text-xs">
            ラグ粉砕 · Network Stabilizer
          </p>
        </header>

        {updateInfo && (
          <div className="panel mt-5 flex items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="font-display text-gold text-sm">
                NEW VERSION {updateInfo.version} IS OUT
              </p>
              <p className="text-muted-foreground text-xs">
                A newer Lag Crusher is ready to download.
              </p>
            </div>
            <button
              type="button"
              onClick={async (e) => {
                drama(e);
                const target = updateInfo.downloadUrl || updateInfo.url;
                try {
                  await openUrl(target);
                } catch {
                  try {
                    window.open(target, "_blank");
                  } catch {}
                }
              }}
              className="bg-cyan text-ink font-display shrink-0 border-2 border-black px-3 py-2 text-xs uppercase transition-transform active:scale-95"
            >
              Download
            </button>
            <button
              type="button"
              onClick={() => {
                try {
                  localStorage.setItem("lagcrusher-dismissed-update", updateInfo.version);
                } catch {}
                setUpdateInfo(null);
              }}
              className="border-paper/40 font-slab shrink-0 border-2 px-2 py-2 text-xs tracking-widest uppercase transition-transform active:scale-95"
            >
              Later
            </button>
          </div>
        )}

        <section className="mt-7 space-y-5">
          <JojoSelect
            label="Service Provider"
            value={provider}
            options={PROVIDERS}
            onChange={applyProvider}
            accent="magenta"
          />

          {provider === "custom" && (
            <div className="animate-flip-in panel origin-top p-4">
              <label className="font-slab text-paper/70 block text-base tracking-[0.3em] uppercase">
                Custom URL
              </label>
              <input
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
                placeholder="https://example.com"
                className="border-paper/40 font-display placeholder:text-muted-foreground mt-2 w-full border-2 bg-black/40 px-3 py-2 text-sm outline-none focus:border-cyan"
              />
              <button
                type="button"
                onClick={(e) => {
                  drama(e, { text: "ズキュゥゥン", shake: true });
                  const clean = customUrl.trim();
                  if (!clean) return;
                  localStorage.setItem("stand-pinger-url", clean);
                  setSavedUrl(clean);
                  if (running) {
                    invoke("start_crusher", {
                      urls: [clean],
                      intervalMs: Number(interval),
                    }).catch(() => {});
                  }
                }}
                className="bg-cyan text-ink font-display mt-3 w-full border-2 border-black py-2 text-sm uppercase transition-transform active:scale-95"
              >
                Save Address
              </button>
              {savedUrl && <p className="text-gold mt-2 truncate text-xs">SAVED · {savedUrl}</p>}
            </div>
          )}

          <JojoSelect
            label="Interval Delay"
            value={interval}
            options={INTERVALS}
            onChange={applyInterval}
            accent="cyan"
          />
        </section>

        <section className="relative mt-9 flex flex-col items-center">
          <div className="relative flex items-center justify-center">
            {running && (
              <div className="speedlines animate-aura pointer-events-none absolute top-1/2 left-1/2 h-64 w-64 -translate-x-1/2 -translate-y-1/2 rounded-full opacity-35" />
            )}
            <button
              type="button"
              disabled={!target}
              onClick={(e) => {
                drama(e, { text: running ? "やれやれだぜ" : "ゴゴゴゴ", shake: true });
                const next = !running;
                setRunning(next);
                if (next) {
                  invoke("start_crusher", {
                    urls: getTargets(),
                    intervalMs: Number(interval),
                  }).catch(() => {});
                  try {
                    if (!localStorage.getItem("lagcrusher-seen-recents-tip")) setShowTip(true);
                  } catch {
                    setShowTip(true);
                  }
                } else {
                  invoke("stop_crusher").catch(() => {});
                }
              }}
              className={`relative z-10 flex h-44 w-44 flex-col items-center justify-center rounded-full border-[5px] border-black text-center transition-transform active:scale-90 disabled:opacity-40 ${
                running ? "bg-gold" : "bg-magenta"
              }`}
              style={{ boxShadow: "0 0 0 6px var(--paper), var(--shadow-glow)" }}
            >
              <span className="font-display text-ink text-2xl leading-6">
                {running ? "STOP" : "START"}
                <br />
                CRUSHER
              </span>
              <span className="font-jp text-ink/80 mt-1 text-[10px] font-black">
                {running ? "スタンド解除" : "スタンドパワー"}
              </span>
            </button>
          </div>

          <div className="panel mt-6 flex w-full items-center gap-3 px-4 py-3">
            <span
              className={`h-4 w-4 shrink-0 border-2 border-black ${
                running
                  ? latest?.ms === null
                    ? "bg-destructive"
                    : "bg-cyan animate-pulse"
                  : "bg-muted"
              }`}
            />
            <span className="min-w-0 flex-1">
              <span className="font-display block truncate text-sm">
                {running
                  ? `CRUSHER ACTIVE — ${QUALITY_LABELS[quality].toUpperCase()}`
                  : "CRUSHER DORMANT"}
              </span>
              <span className="text-muted-foreground block truncate text-xs">{targetLabel}</span>
            </span>
          </div>
        </section>

        <section className="mt-5 grid grid-cols-4 gap-2">
          {[
            { k: "Latency", v: latest ? (latest.ms === null ? "LOST" : `${latest.ms}ms`) : "—" },
            { k: "Average", v: avg === null ? "—" : `${avg}ms` },
            { k: "Loss", v: `${loss}%` },
            { k: "Quality", v: QUALITY_LABELS[quality] },
          ].map((s) => {
            const len = s.v.length;
            const sizeClass = len <= 4 ? "text-lg" : len <= 6 ? "text-base" : "text-sm";
            return (
              <div key={s.k} className="panel px-2 py-3 text-center">
                <p className={`font-display text-gold truncate ${sizeClass}`}>{s.v}</p>
                <p className="font-slab text-paper/60 text-xs tracking-[0.2em] uppercase">{s.k}</p>
              </div>
            );
          })}
        </section>

        <section className="panel mt-5 px-4 py-3">
          <h2 className="font-slab text-paper/70 text-sm tracking-[0.35em] uppercase">
            Background Running
          </h2>
          <p className="text-muted-foreground mt-1 text-xs">
            The crusher keeps pinging from its background service — even if you clear it from
            recents. Stop it from here, the notification, or the quick-settings tile. It stops
            itself if the network drops.
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={(e) => {
                drama(e);
                invoke("open_battery_settings").catch(() => {});
              }}
              className="border-paper/40 font-slab bg-ink px-3 py-2 text-xs tracking-widest uppercase transition-transform active:scale-95"
            >
              Battery: {batteryExempt ? "No restrictions" : "Allow background"}
            </button>
            <button
              type="button"
              onClick={(e) => {
                drama(e);
                invoke("open_app_details").catch(() => {});
              }}
              className="border-paper/40 font-slab bg-ink px-3 py-2 text-xs tracking-widest uppercase transition-transform active:scale-95"
            >
              Autostart settings
            </button>
          </div>
          <p className="text-paper/40 mt-2 text-[10px]">
            On Xiaomi/HyperOS, enable Autostart, set Battery saver to “No restrictions”, and lock
            Lag Crusher in recents (pull down its card, tap the padlock). Otherwise the system
            may kill the crusher when you clear recents.
          </p>
        </section>

        <section className="mt-6">
          <h2 className="font-slab text-paper/70 text-lg tracking-[0.35em] uppercase">
            Ping Log · {count}
          </h2>
          <div className="relative mt-2">
            <div
              ref={logRef}
              onScroll={handleLogScroll}
              className="panel no-scrollbar max-h-[186px] overflow-y-auto"
            >
              {beats.length === 0 ? (
                <p className="text-muted-foreground p-4 text-sm">
                  No pings yet. Unleash your Crusher.
                </p>
              ) : (
                beats.map((b, i) => (
                  <div
                    key={b.id}
                    className={`flex h-9 items-center justify-between px-4 py-2 ${
                      i > 0 ? "border-paper/20 border-t" : "animate-stamp"
                    }`}
                  >
                    <span className="text-muted-foreground font-display text-xs">{b.at}</span>
                    <span
                      className={`font-display text-sm ${b.ms === null ? "text-destructive" : "text-cyan"}`}
                    >
                      {b.ms === null ? "TIMEOUT" : `${b.ms} ms`}
                    </span>
                  </div>
                ))
              )}
            </div>
            {thumb.height > 0 && (
              <div
                aria-hidden="true"
                className="bg-paper/50 pointer-events-none absolute top-0 right-[7px] w-[5px] rounded-full transition-opacity duration-300"
                style={{
                  height: thumb.height,
                  transform: `translateY(${thumb.top + 3}px)`,
                  opacity: thumb.visible ? 1 : 0,
                }}
              />
            )}
          </div>
        </section>

        <p className="text-paper/40 font-jp mt-8 text-center text-[10px]">
          ゴゴゴ · Keep the app open in the background to hold the connection.
        </p>
      </div>

      {showTip && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 px-5"
          onClick={dismissTip}
        >
          <div
            className="panel animate-stamp w-full max-w-sm p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="font-display text-gold text-lg tracking-wide">KEEP IT ALIVE</p>
            <p className="font-jp text-paper/50 mt-1 text-[10px]">背景で生き続けろ</p>
            <p className="text-paper/80 mt-3 text-sm leading-relaxed">
              Some phones (especially Xiaomi/HyperOS) kill background apps when you clear them
              from recents. That stops the crusher and removes its notification too.
            </p>
            <p className="text-paper/80 mt-2 text-sm leading-relaxed">
              To keep it running: open recents, pull down on Lag Crusher and tap the{" "}
              <span className="text-gold">padlock</span>. Also keep battery saver on{" "}
              <span className="text-gold">No restrictions</span>.
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  invoke("open_battery_settings").catch(() => {});
                  dismissTip();
                }}
                className="border-paper/40 font-slab flex-1 border-2 px-3 py-2 text-xs tracking-widest uppercase transition-transform active:scale-95"
              >
                Battery settings
              </button>
              <button
                type="button"
                onClick={dismissTip}
                className="bg-cyan text-ink font-display flex-1 border-2 border-black px-3 py-2 text-xs uppercase transition-transform active:scale-95"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
