import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { JojoFxProvider, useDramatic, useJojoFx } from "@/lib/jojo-fx";
import { JojoSelect, type Option } from "@/components/JojoSelect";
import { calcAverage, calcLoss, connectionQuality, QUALITY_LABELS } from "@/lib/stats";
import { pingWithFallback } from "@/lib/ping";
import { invoke } from "@tauri-apps/api/core";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "LagCrusher — powered by TH4RU5H4" },
      {
        name: "description",
        content:
          "Crush lag on Dialog, Mobitel, Hutch and Airtel mobile internet with a looping pinger. Pick a provider or custom URL, set the interval, and unleash Stand Power.",
      },
      { property: "og:title", content: "LagCrusher — powered by TH4RU5H4" },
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
    urls: ["https://www.dialog.lk/favicon.ico", "https://www.dialog.lk/media/images/favicon.png"],
  },
  {
    value: "mobitel",
    label: "Mobitel",
    sub: "SLT-Mobitel · optimized nodes",
    urls: ["https://www.mobitel.lk/favicon.ico", "https://www.mobitel.lk/media/favicon.ico"],
  },
  {
    value: "hutch",
    label: "Hutch",
    sub: "Hutchison · optimized nodes",
    urls: ["https://www.hutch.lk/favicon.ico", "https://www.hutch.lk/favicon.png"],
  },
  {
    value: "airtel",
    label: "Airtel",
    sub: "Airtel Lanka · optimized nodes",
    urls: ["https://www.airtel.lk/favicon.ico", "https://www.airtel.lk/images/favicon.png"],
  },
  { value: "custom", label: "Custom URL", sub: "Your own address", urls: [] },
];

const INTERVALS: Option[] = [
  { value: "1000", label: "1 Second", sub: "Aggressive · オラオラ" },
  { value: "3000", label: "3 Seconds", sub: "Balanced" },
  { value: "5000", label: "5 Seconds", sub: "Steady" },
  { value: "10000", label: "10 Seconds", sub: "Battery saver" },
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

type BgLetter = {
  ch: string;
  left: number;
  top: number;
  size: number;
  dur: number;
  delay: number;
  morphDelay: number;
  dx: number;
  dy: number;
  rot: number;
  scale: number;
};

type BgLayer = { id: number; letters: BgLetter[]; leaving: boolean };

function makeBgLetters(): BgLetter[] {
  const letters: BgLetter[] = [];
  for (let w = 0; w < 6; w++) {
    const word = BG_SFX[Math.floor(Math.random() * BG_SFX.length)] ?? "ゴゴゴゴ";
    const text = word.repeat(3);
    for (const ch of text) {
      letters.push({
        ch,
        left: 2 + Math.random() * 94,
        top: 2 + Math.random() * 94,
        size: 20 + Math.random() * 38,
        dur: 4 + Math.random() * 7,
        delay: -Math.random() * 11,
        morphDelay: Math.random() * 0.55,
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
  const [provider, setProvider] = useState("dialog");
  const [interval, setInterval_] = useState("3000");
  const [customUrl, setCustomUrl] = useState("");
  const [savedUrl, setSavedUrl] = useState("");
  const [running, setRunning] = useState(false);
  const [beats, setBeats] = useState<Beat[]>([]);
  const bgSeq = useRef(0);
  const [bgLayers, setBgLayers] = useState<BgLayer[]>(() => [
    { id: bgSeq.current++, letters: makeBgLetters(), leaving: false },
  ]);

  // Reshuffle the background SFX words at irregular intervals.
  // A new layer morphs in while the previous one drifts and fades out.
  useEffect(() => {
    let alive = true;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const loop = () => {
      const id = setTimeout(() => {
        timers.delete(id);
        if (!alive) return;
        const layer: BgLayer = { id: bgSeq.current++, letters: makeBgLetters(), leaving: false };
        setBgLayers((prev) => [...prev.map((l) => ({ ...l, leaving: true })), layer]);
        const cleanup = setTimeout(() => {
          timers.delete(cleanup);
          if (!alive) return;
          setBgLayers((prev) => prev.filter((l) => !l.leaving));
        }, 1300);
        timers.add(cleanup);
        loop();
      }, 3200 + Math.random() * 4600);
      timers.add(id);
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

  useEffect(() => {
    if (!running) return;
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
      invoke("update_notification", {
        latency: ms === null ? "LOST" : String(ms),
        pingCount: String(seq.current),
      }).catch(() => {});
      timer.current = setTimeout(loop, Number(intervalRef.current));
    };

    loop();

    return () => {
      alive = false;
      if (timer.current) clearTimeout(timer.current);
      invoke("stop_crusher").catch(() => {});
    };
  }, [running, getTargets]);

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
        {bgLayers.map((layer) => (
          <div
            key={layer.id}
            className={`absolute inset-0 ${layer.leaving ? "bg-layer-out" : "bg-layer-in"}`}
          >
            {layer.letters.map((l, li) => (
              <span
                key={li}
                className="absolute"
                style={{ left: `${l.left}%`, top: `${l.top}%`, fontSize: `${l.size}px` }}
              >
                <span
                  className="bg-letter-morph inline-block"
                  style={{ animationDelay: `${l.morphDelay}s` }}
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
            powered by TH4RU5H4
          </p>
          <p className="text-paper/70 font-jp mt-3 text-xs">
            ラグ粉砕 · Sri Lanka mobile net stabilizer
          </p>
        </header>

        <section className="mt-7 space-y-5">
          <JojoSelect
            label="Service Provider"
            value={provider}
            options={PROVIDERS}
            onChange={setProvider}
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
            onChange={setInterval_}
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
                  invoke("start_crusher").catch(() => {});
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
          ].map((s) => (
            <div key={s.k} className="panel px-2 py-3 text-center">
              <p className="font-display text-gold truncate text-lg">{s.v}</p>
              <p className="font-slab text-paper/60 text-xs tracking-[0.2em] uppercase">{s.k}</p>
            </div>
          ))}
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
    </main>
  );
}
