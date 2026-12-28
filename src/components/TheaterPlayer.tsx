import { useEffect, useMemo, useRef, useState } from "react";
import { Shield, ShieldAlert, ShieldCheck, SkipForward } from "lucide-react";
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
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [frameLoaded, setFrameLoaded] = useState(false);
  const blockedCount = useBlockedCount();

  const counts = useMemo(() => (item ? tvEpisodeCounts(item) : []), [item]);
  const maxEp = item?.type === "tv" ? counts[season - 1] || 1 : 1;

  const isTv = item?.type === "tv";
  const playerUrl = item
    ? buildPlayerUrl(
        item.id,
        isTv ? season : "",
        isTv ? episode : "",
        activeProvider,
        activeServer,
        activeSubLang,
        activeFlowServer
      )
    : "";

  const useSandbox = shouldSandboxIframe(shieldMode, activeProvider);
  // Key strictly by resolved URL & sandbox state so toggling subtitles on 1Flow does NOT reload/trigger ads
  const iframeKey = `${playerUrl}|${useSandbox ? "sb" : "nosb"}`;

  useEffect(() => {
    setFrameLoaded(false);
  }, [iframeKey]);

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
      const idx = FLOW_PROVIDERS.findIndex((p) => p.id === activeFlowServer);
      const next = FLOW_PROVIDERS[(idx + 1) % FLOW_PROVIDERS.length];
      if (next) onFlowServerChange(next.id);
    } else {
      const idx = FRAME_SERVERS.findIndex((s) => s.id === activeServer);
      const next = FRAME_SERVERS[(idx + 1) % FRAME_SERVERS.length];
      if (next) onServerChange(next.id);
    }
  };

  const metaParts = [isTv ? "Série" : "Film", item.year, item.genre, `★ ${item.rating}`];
  if (item.runtime) metaParts.push(item.runtime);

  const shieldLabel =
    shieldMode === "strict"
      ? "Bouclier Strict"
      : shieldMode === "auto"
        ? "Bouclier Auto"
        : "Bouclier Off";

  const openSubLangCode =
    activeSubLang === "fr" ? "fre" : activeSubLang === "en" ? "eng" : "ara";
  const openSubLabel =
    activeSubLang === "fr"
      ? "FR Subs"
      : activeSubLang === "en"
        ? "EN Subs"
        : "AR Subs";

  const ShieldIcon =
    shieldMode === "strict"
      ? ShieldCheck
      : shieldMode === "auto"
        ? Shield
        : ShieldAlert;

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label="Lecteur plein écran"
      className={`theater-overlay fixed inset-0 z-[9999] flex h-[100dvh] w-full flex-col overflow-hidden bg-black ${
        isFullscreen ? "is-fullscreen" : ""
      }`}
    >
      {/* Top bar */}
      <div className="theater-top flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#1d1d24] bg-[#0a0a0d] px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:px-4">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <button
            type="button"
            onClick={handleClose}
            className="min-h-[36px] shrink-0 cursor-pointer whitespace-nowrap rounded-lg border border-[#30303b] bg-[#17171d] px-3 py-1.5 text-[0.8rem] font-semibold text-white transition-colors hover:border-zinc-500"
          >
            ← Retour
          </button>
          <div className="min-w-0">
            <div className="truncate text-[0.94rem] font-bold text-white sm:text-[1rem]">
              {item.title}
            </div>
            <div className="truncate text-[0.72rem] text-zinc-400">
              {metaParts.join(" · ")}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {isTv && (
            <>
              <select
                value={season}
                aria-label="Saison"
                onChange={(e) => {
                  const nextS = Number(e.target.value) || 1;
                  onSeasonChange(nextS);
                  onEpisodeChange(1);
                }}
                className="min-h-[36px] cursor-pointer rounded-[7px] border border-[#30303b] bg-[#17171d] px-2.5 py-1 text-[0.78rem] text-white outline-none"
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
                className="min-h-[36px] cursor-pointer rounded-[7px] border border-[#30303b] bg-[#17171d] px-2.5 py-1 text-[0.78rem] text-white outline-none"
              >
                {Array.from({ length: maxEp }, (_, idx) => idx + 1).map((ep) => (
                  <option key={ep} value={ep}>
                    Épisode {ep}
                  </option>
                ))}
              </select>
            </>
          )}

          <button
            type="button"
            onClick={handleNextServer}
            title="Passer rapidement au serveur suivant si celui-ci ne charge pas"
            className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-[7px] border border-[#30303b] bg-[#17171d] px-2.5 py-1 text-[0.78rem] font-semibold text-white transition-colors hover:border-[#e50914]"
          >
            <SkipForward className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Serveur suivant</span>
          </button>

          <a
            href={`https://www.opensubtitles.org/fr/search2/sublanguageid-${openSubLangCode}/moviename-${encodeURIComponent(item.title)}`}
            target="_blank"
            rel="noopener noreferrer"
            title={`Rechercher les sous-titres sur OpenSubtitles (${openSubLabel})`}
            className="inline-flex min-h-[36px] items-center whitespace-nowrap rounded-[7px] border border-[#30303b] bg-[#17171d] px-2.5 py-1 text-[0.78rem] font-medium text-white no-underline transition-colors hover:border-[#e50914]"
          >
            {openSubLabel}
          </a>

          <button
            type="button"
            onClick={handleDownloadClick}
            title="Liens de téléchargement (1Flow / Magnet sans pub)"
            className="min-h-[36px] cursor-pointer whitespace-nowrap rounded-[7px] border border-[#30303b] bg-[#17171d] px-2.5 py-1 text-[0.78rem] font-semibold text-white transition-colors hover:border-[#e50914] hover:bg-[#e50914]"
          >
            ⬇ Télécharger
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            className="min-h-[36px] cursor-pointer whitespace-nowrap rounded-[7px] border border-[#30303b] bg-[#17171d] px-2.5 py-1 text-[0.78rem] font-semibold text-white transition-colors hover:border-zinc-500"
          >
            {isFullscreen ? "Quitter" : "Plein écran"}
          </button>
        </div>
      </div>

      {/* Video iframe */}
      <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden bg-black">
        {!frameLoaded && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black text-zinc-400">
            <div className="h-7 w-7 animate-spin rounded-full border-2 border-zinc-700 border-t-[#e50914]" />
            <span className="text-[0.8rem]">
              Chargement {activeProvider === "p2" ? "1Flow" : "frameXTV"}…
            </span>
          </div>
        )}
        <iframe
          key={iframeKey}
          src={playerUrl}
          title={item.title}
          onLoad={() => setFrameLoaded(true)}
          className="absolute inset-0 z-10 block h-full w-full border-0 bg-black"
          allow="autoplay; encrypted-media; fullscreen; picture-in-picture; screen-wake-lock"
          allowFullScreen
          referrerPolicy="no-referrer"
          {...(useSandbox ? { sandbox: SANDBOX_FLAGS } : {})}
        />
      </div>

      {/* Bottom controls */}
      <div className="theater-bottom flex shrink-0 flex-col gap-2 border-t border-[#1d1d24] bg-[#0a0a0d] px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 sm:px-4">
        <div className="no-scrollbar flex flex-wrap items-center gap-1.5 overflow-x-auto">
          <span className="mr-1 text-[0.72rem] font-semibold uppercase tracking-[0.06em] text-zinc-400">
            Lecteur
          </span>
          <button
            type="button"
            onClick={() => onProviderChange("p2")}
            title="1Flow — serveurs scrapés depuis 1flow.st"
            className={`min-h-[32px] cursor-pointer whitespace-nowrap rounded-[7px] border px-2.5 py-1 text-[0.76rem] font-semibold transition-colors ${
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
            className={`min-h-[32px] cursor-pointer whitespace-nowrap rounded-[7px] border px-2.5 py-1 text-[0.76rem] font-semibold transition-colors ${
              activeProvider === "p1"
                ? "border-[#e50914] bg-[#e50914] text-white"
                : "border-[#30303b] bg-[#17171d] text-zinc-200 hover:border-zinc-500"
            }`}
          >
            Source 2 · frameXTV
          </button>

          <select
            value={activeSubLang}
            aria-label="Langue des sous-titres"
            onChange={(e) => onSubLangChange(e.target.value)}
            className="min-h-[32px] cursor-pointer rounded-[7px] border border-[#30303b] bg-[#17171d] px-2.5 py-1 text-[0.76rem] text-white outline-none"
          >
            <option value="ar">Sous-titres : AR</option>
            <option value="fr">Sous-titres : FR</option>
            <option value="en">Sous-titres : EN</option>
            <option value="off">Sous-titres : Off</option>
          </select>

          <button
            type="button"
            onClick={onShieldModeCycle}
            title="Cliquez pour changer le mode anti-pub : Auto -> Strict (bloque les popups même sur 1Flow) -> Off"
            className={`inline-flex min-h-[32px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-[7px] border px-2.5 py-1 text-[0.76rem] font-semibold transition-colors ${
              shieldMode === "strict"
                ? "border-emerald-500/80 bg-emerald-950/70 text-emerald-300"
                : shieldMode === "auto"
                  ? "border-emerald-700/70 bg-emerald-950/40 text-emerald-300/90"
                  : "border-amber-600/70 bg-amber-950/40 text-amber-300"
            }`}
          >
            <ShieldIcon className="h-3.5 w-3.5 shrink-0" />
            <span>{shieldLabel}</span>
            {blockedCount > 0 && (
              <span className="rounded bg-black/45 px-1.5 py-0.5 text-[0.68rem] tabular-nums text-emerald-200">
                {blockedCount}
              </span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
