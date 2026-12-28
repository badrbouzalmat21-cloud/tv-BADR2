import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw, Shield, ShieldCheck, SkipForward } from "lucide-react";
import {
  FLOW_PROVIDERS,
  FRAME_SERVERS,
  type CatalogItem,
} from "../data/catalog";
import {
  SANDBOX_FLAGS,
  shouldSandboxIframe,
  useBlockedCount,
  type ShieldMode,
} from "../utils/adShield";
import { buildPlayerUrl, tvEpisodeCounts } from "../utils/stream";
import { BrandLogo } from "./BrandLogo";

const AUTO_FAILOVER_SECONDS = 10;

interface TheaterPlayerProps {
  item: CatalogItem | null;
  season: number;
  episode: number;
  activeProvider: "p1" | "p2";
  activeServer: string;
  activeFlowServer: string;
  activeSubLang: string;
  shieldMode: ShieldMode;
  onSeasonChange: (season: number) => void;
  onEpisodeChange: (episode: number) => void;
  onProviderChange: (provider: "p1" | "p2") => void;
  onServerChange: (server: string) => void;
  onFlowServerChange: (serverId: string) => void;
  onSubLangChange: (lang: string) => void;
  onShieldModeCycle: () => void;
  onOpenDownload: (item: CatalogItem, season: number, episode: number) => void;
  onClose: () => void;
}

type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  msFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
  msExitFullscreen?: () => Promise<void> | void;
};

type FullscreenElement = HTMLDivElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
  msRequestFullscreen?: () => Promise<void> | void;
};

function getFsElement(): Element | null {
  const doc = document as FullscreenDocument;
  return (
    document.fullscreenElement ||
    doc.webkitFullscreenElement ||
    doc.msFullscreenElement ||
    null
  );
}

function isHostAllowedForMessage(origin: string): boolean {
  if (!origin) return false;
  const lower = origin.toLowerCase();
  return (
    lower.includes("vidy.") ||
    lower.includes("viduki.") ||
    lower.includes("vidfast.") ||
    lower.includes("vidlink.") ||
    lower.includes("vidrock.") ||
    lower.includes("vidzee.") ||
    lower.includes("framextv.")
  );
}

export function TheaterPlayer({
  item,
  season,
  episode,
  activeProvider,
  activeServer,
  activeFlowServer,
  activeSubLang,
  shieldMode,
  onSeasonChange,
  onEpisodeChange,
  onProviderChange,
  onServerChange,
  onFlowServerChange,
  onSubLangChange,
  onShieldModeCycle,
  onOpenDownload,
  onClose,
}: TheaterPlayerProps) {
  void activeSubLang;
  void onSubLangChange;

  const overlayRef = useRef<HTMLDivElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const triedServersRef = useRef<Set<string>>(new Set());

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [frameLoaded, setFrameLoaded] = useState(false);
  const [autoFailover, setAutoFailover] = useState(true);
  const [countdown, setCountdown] = useState<number>(AUTO_FAILOVER_SECONDS);
  const [watchdogStopped, setWatchdogStopped] = useState(false);
  const [failoverExhausted, setFailoverExhausted] = useState(false);
  const blockedCount = useBlockedCount();

  const counts = useMemo(() => (item ? tvEpisodeCounts(item) : []), [item]);
  const maxEp = item?.type === "tv" ? counts[season - 1] || 1 : 1;
  const isTv = item?.type === "tv";

  // Always request Arabic subtitles automatically where supported
  const playerUrl = item
    ? buildPlayerUrl(
        item.id,
        isTv ? season : "",
        isTv ? episode : "",
        activeProvider,
        activeServer,
        "ar",
        activeFlowServer
      )
    : "";

  const useSandbox = shouldSandboxIframe(shieldMode, activeProvider);
  const iframeKey = `${playerUrl}|${useSandbox ? "sb" : "nosb"}`;

  // Advance to the next untried 1Flow server
  const switchToNextFlowServer = useCallback(
    (manual = false) => {
      if (manual) {
        triedServersRef.current.clear();
        setFailoverExhausted(false);
      }
      const currentIdx = FLOW_PROVIDERS.findIndex((p) => p.id === activeFlowServer);
      const startIdx = currentIdx >= 0 ? currentIdx : 0;

      if (!manual) {
        triedServersRef.current.add(activeFlowServer);
        for (let step = 1; step <= FLOW_PROVIDERS.length; step++) {
          const candidate = FLOW_PROVIDERS[(startIdx + step) % FLOW_PROVIDERS.length];
          if (candidate && !triedServersRef.current.has(candidate.id)) {
            onFlowServerChange(candidate.id);
            return true;
          }
        }
        setFailoverExhausted(true);
        setWatchdogStopped(true);
        return false;
      }

      const next = FLOW_PROVIDERS[(startIdx + 1) % FLOW_PROVIDERS.length];
      if (next) {
        onFlowServerChange(next.id);
        return true;
      }
      return false;
    },
    [activeFlowServer, onFlowServerChange]
  );

  // Reset tried servers whenever the selected title/episode changes
  const titleKey = item ? `${item.type}:${item.id}:${season}:${episode}` : "";
  useEffect(() => {
    triedServersRef.current.clear();
    setFailoverExhausted(false);
    setWatchdogStopped(false);
    setCountdown(AUTO_FAILOVER_SECONDS);
  }, [titleKey]);

  // Reset spinner + start fresh 10s watchdog when iframe source changes
  useEffect(() => {
    if (!item) return;
    setFrameLoaded(false);
    setWatchdogStopped(false);
    setCountdown(AUTO_FAILOVER_SECONDS);
    // Safety spinner timeout so a slow cross-origin onLoad never hides video
    const spinnerTimer = window.setTimeout(() => setFrameLoaded(true), 3500);
    return () => window.clearTimeout(spinnerTimer);
  }, [iframeKey, item]);

  // 10-second Auto-Failover Watchdog for Source 1 · 1Flow
  useEffect(() => {
    if (
      !item ||
      activeProvider !== "p2" ||
      !autoFailover ||
      watchdogStopped ||
      failoverExhausted
    ) {
      return;
    }

    const tick = window.setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          window.clearInterval(tick);
          switchToNextFlowServer(false);
          return AUTO_FAILOVER_SECONDS;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(tick);
  }, [
    item,
    activeProvider,
    autoFailover,
    watchdogStopped,
    failoverExhausted,
    iframeKey,
    switchToNextFlowServer,
  ]);

  // Listen for iframe playback confirmation or fatal error postMessages
  useEffect(() => {
    if (!item) return;

    const onMessage = (ev: MessageEvent) => {
      if (!isHostAllowedForMessage(ev.origin)) return;
      const raw = ev.data;
      if (!raw || (typeof raw !== "object" && typeof raw !== "string")) return;

      const text =
        typeof raw === "string"
          ? raw.toLowerCase()
          : JSON.stringify(raw).toLowerCase();

      if (
        text.includes('"event":"play"') ||
        text.includes('"event":"playing"') ||
        text.includes('"event":"timeupdate"') ||
        text.includes('"event":"loadeddata"') ||
        text.includes('"event":"canplay"')
      ) {
        setFrameLoaded(true);
        setWatchdogStopped(true);
        setFailoverExhausted(false);
        return;
      }

      if (
        activeProvider === "p2" &&
        autoFailover &&
        !failoverExhausted &&
        (text.includes('"event":"error"') ||
          text.includes('"event":"fatal"') ||
          text.includes("source_error") ||
          text.includes("video_error"))
      ) {
        switchToNextFlowServer(false);
      }
    };

    // If user clicks inside the video iframe, window loses focus to the iframe -> stop auto-failover
    const onBlur = () => {
      window.setTimeout(() => {
        if (iframeRef.current && document.activeElement === iframeRef.current) {
          setWatchdogStopped(true);
        }
      }, 80);
    };

    window.addEventListener("message", onMessage);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("message", onMessage);
      window.removeEventListener("blur", onBlur);
    };
  }, [item, activeProvider, autoFailover, failoverExhausted, switchToNextFlowServer]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(getFsElement()));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    document.addEventListener("webkitfullscreenchange", onFsChange);
    return () => {
      document.removeEventListener("fullscreenchange", onFsChange);
      document.removeEventListener("webkitfullscreenchange", onFsChange);
    };
  }, []);

  if (!item) return null;

  const exitFs = () => {
    const doc = document as FullscreenDocument;
    if (!getFsElement()) return;
    try {
      const p =
        document.exitFullscreen?.() ??
        doc.webkitExitFullscreen?.() ??
        doc.msExitFullscreen?.();
      if (p && typeof p.catch === "function") p.catch(() => {});
    } catch {
      // ignore
    }
  };

  const toggleFullscreen = () => {
    if (getFsElement()) {
      exitFs();
      return;
    }
    const el = overlayRef.current as FullscreenElement | null;
    if (!el) return;
    try {
      const p =
        el.requestFullscreen?.() ??
        el.webkitRequestFullscreen?.() ??
        el.msRequestFullscreen?.();
      if (p && typeof p.catch === "function") p.catch(() => {});
    } catch {
      // ignore
    }
  };

  const handleClose = () => {
    exitFs();
    onClose();
  };

  const handleDownloadClick = () => {
    exitFs();
    onOpenDownload(item, season, episode);
  };

  const handleNextServer = () => {
    if (activeProvider === "p2") {
      switchToNextFlowServer(true);
    } else {
      const idx = FRAME_SERVERS.findIndex((s) => s.id === activeServer);
      const next = FRAME_SERVERS[(idx + 1) % FRAME_SERVERS.length];
      if (next) onServerChange(next.id);
    }
  };

  const activeFlowLabel =
    FLOW_PROVIDERS.find((p) => p.id === activeFlowServer)?.label ??
    FLOW_PROVIDERS[0]?.label ??
    "Main 1";
  const activeFrameLabel =
    FRAME_SERVERS.find((s) => s.id === activeServer)?.label ?? "Auto";

  const metaParts = [isTv ? "Série" : "Film", item.year, item.genre, `★ ${item.rating}`];
  if (item.runtime) metaParts.push(item.runtime);
  metaParts.push(
    activeProvider === "p2"
      ? `1Flow · ${activeFlowLabel}`
      : `frameXTV · ${activeFrameLabel}`
  );

  const ShieldIcon = shieldMode === "strict" ? ShieldCheck : Shield;

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label="Lecteur vidéo"
      className={`theater-overlay fixed inset-0 z-[9999] flex h-[100dvh] w-full flex-col overflow-hidden bg-black ${
        isFullscreen ? "is-fullscreen" : ""
      }`}
    >
      {/* Top bar — clean 2-row layout on mobile so all buttons & text remain clearly visible */}
      <div className="theater-top flex shrink-0 flex-col gap-2 border-b border-[#1d1d24] bg-[#0a0a0d] px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:flex-row sm:items-center sm:justify-between sm:px-4">
        <div className="flex min-w-0 items-center gap-2.5 sm:flex-1">
          <button
            type="button"
            onClick={handleClose}
            className="min-h-[36px] shrink-0 cursor-pointer whitespace-nowrap rounded-lg border border-[#30303b] bg-[#17171d] px-3 py-1.5 text-[0.8rem] font-semibold text-white transition-colors hover:border-zinc-500"
          >
            ← Retour
          </button>
          <div className="min-w-0 flex-1">
            <div className="font-display truncate text-[0.94rem] font-bold tracking-[-0.02em] text-white sm:text-[1rem]">
              {item.title}
            </div>
            <div className="truncate text-[0.7rem] text-zinc-400 tabular-nums sm:text-[0.72rem]">
              {metaParts.join(" · ")}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0 sm:justify-end sm:gap-2">
          {isTv && (
            <div className="flex w-full items-center gap-1.5 sm:w-auto">
              <select
                value={season}
                aria-label="Saison"
                onChange={(e) => {
                  const nextS = Number(e.target.value) || 1;
                  onSeasonChange(nextS);
                  onEpisodeChange(1);
                }}
                className="min-h-[36px] min-w-0 flex-1 cursor-pointer rounded-[7px] border border-[#30303b] bg-[#17171d] px-2 py-1 text-[0.76rem] text-white outline-none sm:flex-none sm:px-2.5 sm:text-[0.78rem]"
              >
                {counts.map((epCount, idx) => (
                  <option key={idx + 1} value={idx + 1}>
                    Saison {idx + 1} ({epCount} ép.)
                  </option>
                ))}
              </select>

              <select
                value={Math.min(episode, maxEp)}
                aria-label="Épisode"
                onChange={(e) => onEpisodeChange(Number(e.target.value) || 1)}
                className="min-h-[36px] min-w-0 flex-1 cursor-pointer rounded-[7px] border border-[#30303b] bg-[#17171d] px-2 py-1 text-[0.76rem] text-white outline-none sm:flex-none sm:px-2.5 sm:text-[0.78rem]"
              >
                {Array.from({ length: maxEp }, (_, idx) => idx + 1).map((ep) => (
                  <option key={ep} value={ep}>
                    Épisode {ep}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex w-full items-center gap-1.5 sm:w-auto sm:gap-2">
            <button
              type="button"
              onClick={handleNextServer}
              title="Passer rapidement au serveur suivant si celui-ci ne charge pas"
              className="inline-flex min-h-[36px] flex-1 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-[7px] border border-[#30303b] bg-[#17171d] px-2 py-1 text-[0.74rem] font-semibold text-white transition-colors hover:border-[#e50914] sm:flex-none sm:px-2.5 sm:text-[0.78rem]"
            >
              <SkipForward className="h-3.5 w-3.5 shrink-0" />
              <span className="sm:hidden">Suivant</span>
              <span className="hidden sm:inline">Serveur suivant</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadClick}
              title="Liens de téléchargement (1Flow / Magnet sans pub)"
              className="min-h-[36px] flex-1 cursor-pointer whitespace-nowrap rounded-[7px] border border-[#30303b] bg-[#17171d] px-2 py-1 text-[0.74rem] font-semibold text-white transition-colors hover:border-[#e50914] hover:bg-[#e50914] sm:flex-none sm:px-2.5 sm:text-[0.78rem]"
            >
              ⬇ Télécharger
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              className="min-h-[36px] flex-1 cursor-pointer whitespace-nowrap rounded-[7px] border border-[#30303b] bg-[#17171d] px-2 py-1 text-[0.74rem] font-semibold text-white transition-colors hover:border-zinc-500 sm:flex-none sm:px-2.5 sm:text-[0.78rem]"
            >
              {isFullscreen ? "Quitter" : "Plein écran"}
            </button>
          </div>
        </div>
      </div>

      {/* Video stage + fixed transparent TV-BADR watermark */}
      <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden bg-black">
        {/* Fixed transparent TV-BADR watermark (top-left of video frame, exact spot marked by user) */}
        <div className="pointer-events-none absolute left-3 top-2.5 z-20 select-none sm:left-4 sm:top-3.5">
          <BrandLogo watermark />
        </div>

        {!frameLoaded && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black text-zinc-400">
            <div className="h-7 w-7 animate-spin rounded-full border-2 border-zinc-700 border-t-[#e50914]" />
            <span className="text-[0.8rem]">
              Chargement {activeProvider === "p2" ? `1Flow · ${activeFlowLabel}` : "frameXTV"}…
            </span>
          </div>
        )}

        <iframe
          ref={iframeRef}
          key={iframeKey}
          src={playerUrl}
          title={item.title}
          onLoad={() => setFrameLoaded(true)}
          onError={() => {
            if (activeProvider === "p2" && autoFailover && !failoverExhausted) {
              switchToNextFlowServer(false);
            }
          }}
          className="absolute inset-0 z-10 block h-full w-full border-0 bg-black"
          allow="autoplay; encrypted-media; fullscreen; picture-in-picture; screen-wake-lock"
          allowFullScreen
          referrerPolicy="no-referrer"
          {...(useSandbox ? { sandbox: SANDBOX_FLAGS } : {})}
        />
      </div>

      {/* Bottom controls — source switcher + auto-failover + server selector row */}
      <div className="theater-bottom flex shrink-0 flex-col gap-2 border-t border-[#1d1d24] bg-[#0a0a0d] px-3 pb-[max(0.55rem,env(safe-area-inset-bottom))] pt-2 sm:px-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-0.5 text-[0.7rem] font-semibold uppercase tracking-[0.06em] text-zinc-400 sm:mr-1 sm:text-[0.72rem]">
            Lecteur
          </span>
          <button
            type="button"
            onClick={() => onProviderChange("p2")}
            title="1Flow — serveurs scrapés depuis 1flow.st"
            className={`min-h-[34px] cursor-pointer whitespace-nowrap rounded-[7px] border px-2.5 py-1 text-[0.74rem] font-semibold transition-colors sm:text-[0.76rem] ${
              activeProvider === "p2"
                ? "border-[#e50914] bg-[#e50914] text-white"
                : "border-[#30303b] bg-[#17171d] text-zinc-200 hover:border-zinc-500"
            }`}
          >
            Source 1 · 1Flow
          </button>
          <button
            type="button"
            onClick={() => onProviderChange("p1")}
            title="frameXTV — serveur de secours"
            className={`min-h-[34px] cursor-pointer whitespace-nowrap rounded-[7px] border px-2.5 py-1 text-[0.74rem] font-semibold transition-colors sm:text-[0.76rem] ${
              activeProvider === "p1"
                ? "border-[#e50914] bg-[#e50914] text-white"
                : "border-[#30303b] bg-[#17171d] text-zinc-200 hover:border-zinc-500"
            }`}
          >
            Source 2 · frameXTV
          </button>

          <button
            type="button"
            onClick={onShieldModeCycle}
            title="Anti-pub toujours actif (Auto / Strict sur frameXTV)"
            className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-[7px] border border-emerald-500/60 bg-emerald-950/55 px-2.5 py-1 text-[0.74rem] font-semibold text-emerald-300 transition-colors hover:border-emerald-400 sm:text-[0.76rem]"
          >
            <ShieldIcon className="h-3.5 w-3.5 shrink-0" />
            <span>
              Anti-pub ON{shieldMode === "strict" ? " · Strict" : ""}
            </span>
            {blockedCount > 0 && (
              <span className="rounded bg-black/45 px-1.5 py-0.5 text-[0.66rem] tabular-nums text-emerald-200">
                {blockedCount}
              </span>
            )}
          </button>

          {activeProvider === "p2" && (
            <button
              type="button"
              onClick={() => {
                setAutoFailover((prev) => {
                  const next = !prev;
                  if (next) {
                    setWatchdogStopped(false);
                    setFailoverExhausted(false);
                    setCountdown(AUTO_FAILOVER_SECONDS);
                  }
                  return next;
                });
              }}
              title="Bascule automatiquement vers le serveur 1Flow suivant après 10s si non démarré"
              className={`inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-[7px] border px-2.5 py-1 text-[0.74rem] font-semibold transition-colors sm:text-[0.76rem] ${
                autoFailover
                  ? "border-sky-500/55 bg-sky-950/45 text-sky-200 hover:border-sky-400"
                  : "border-[#30303b] bg-[#17171d] text-zinc-400 hover:border-zinc-500"
              }`}
            >
              <RefreshCw
                className={`h-3 w-3 shrink-0 ${
                  autoFailover && !watchdogStopped && !failoverExhausted
                    ? "animate-spin"
                    : ""
                }`}
                style={{ animationDuration: "3s" }}
              />
              <span className="tabular-nums">
                {!autoFailover
                  ? "Auto 10s OFF"
                  : failoverExhausted
                    ? "Tous testés"
                    : watchdogStopped
                      ? "Auto 10s ON"
                      : `Auto · ${countdown}s`}
              </span>
            </button>
          )}
        </div>

        {/* Restored Server Selector Row */}
        {activeProvider === "p2" ? (
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap">
            <span className="mr-0.5 shrink-0 text-[0.7rem] font-semibold uppercase tracking-[0.06em] text-zinc-400 sm:mr-1 sm:text-[0.72rem]">
              Serveur 1Flow
            </span>
            {FLOW_PROVIDERS.map((srv) => {
              const isActive = srv.id === activeFlowServer;
              return (
                <button
                  key={srv.id}
                  type="button"
                  onClick={() => {
                    triedServersRef.current.clear();
                    setFailoverExhausted(false);
                    setWatchdogStopped(false);
                    setCountdown(AUTO_FAILOVER_SECONDS);
                    onProviderChange("p2");
                    onFlowServerChange(srv.id);
                  }}
                  title={`1Flow — ${srv.label}`}
                  className={`min-h-[32px] shrink-0 cursor-pointer whitespace-nowrap rounded-[7px] border px-2.5 py-1 text-[0.74rem] font-semibold transition-colors ${
                    isActive
                      ? "border-[#e50914] bg-[#e50914] text-white"
                      : "border-[#30303b] bg-[#17171d] text-zinc-200 hover:border-zinc-500 hover:text-white"
                  }`}
                >
                  {srv.label}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap">
            <span className="mr-0.5 shrink-0 text-[0.7rem] font-semibold uppercase tracking-[0.06em] text-zinc-400 sm:mr-1 sm:text-[0.72rem]">
              Serveur
            </span>
            {FRAME_SERVERS.map((srv) => {
              const isActive = srv.id === activeServer;
              return (
                <button
                  key={srv.id || "auto"}
                  type="button"
                  onClick={() => {
                    onProviderChange("p1");
                    onServerChange(srv.id);
                  }}
                  title={`frameXTV — ${srv.label}`}
                  className={`min-h-[32px] shrink-0 cursor-pointer whitespace-nowrap rounded-[7px] border px-2.5 py-1 text-[0.74rem] font-semibold transition-colors ${
                    isActive
                      ? "border-[#e50914] bg-[#e50914] text-white"
                      : "border-[#30303b] bg-[#17171d] text-zinc-200 hover:border-zinc-500 hover:text-white"
                  }`}
                >
                  {srv.label}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
