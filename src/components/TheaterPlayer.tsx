import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Hls from "hls.js";
import {
  AlertCircle,
  ArrowLeft,
  Download,
  ExternalLink,
  ListVideo,
  Maximize2,
  Minimize2,
  Play,
  RefreshCw,
  Server,
  ShieldCheck,
  SkipForward,
  Subtitles,
  X,
} from "lucide-react";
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
import {
  buildCinejoyWatchUrl,
  buildVedgeUrl,
  CJ_SUB_LABELS,
  countArabicCues,
  formatSubOptionLabel,
  getCinejoySubOptions,
  loadCinejoySubtitleCandidate,
  resolveItemImdbId,
  type CinejoySubCandidate,
} from "../utils/cinejoy";
import {
  buildPlayerUrl,
  pad2,
  tvEpisodeCounts,
  type PlayerProvider,
} from "../utils/stream";
import {
  parseRuntimeMinutes,
  type WatchProgressMap,
} from "../utils/watchProgress";
import { BrandLogo, TbWatermark } from "./BrandLogo";

const AUTO_FAILOVER_SECONDS = 20;

interface TheaterPlayerProps {
  item: CatalogItem | null;
  season: number;
  episode: number;
  activeProvider: PlayerProvider;
  activeServer: string;
  activeFlowServer: string;
  activeSubLang: string;
  shieldMode: ShieldMode;
  progressMap?: WatchProgressMap;
  onSeasonChange: (season: number) => void;
  onEpisodeChange: (episode: number) => void;
  onProviderChange: (provider: PlayerProvider) => void;
  onServerChange: (server: string) => void;
  onFlowServerChange: (serverId: string) => void;
  onSubLangChange: (lang: string) => void;
  onShieldModeCycle: () => void;
  onProgressUpdate?: (
    item: CatalogItem,
    progress: number,
    season: number,
    episode: number
  ) => void;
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
    lower.includes("vidnest.") ||
    lower.includes("vidrock.") ||
    lower.includes("vidzee.") ||
    lower.includes("framextv.")
  );
}

function extractProgressRatio(raw: unknown): number | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const data = (obj.data && typeof obj.data === "object"
    ? obj.data
    : obj) as Record<string, unknown>;

  const cur = Number(data.currentTime ?? data.time ?? data.position);
  const dur = Number(data.duration ?? data.length);
  if (Number.isFinite(cur) && Number.isFinite(dur) && dur > 0 && cur >= 0) {
    return Math.max(0.06, Math.min(1, cur / dur));
  }
  const pct = Number(data.progress ?? data.percent);
  if (Number.isFinite(pct) && pct > 0) {
    return Math.max(0.06, Math.min(1, pct > 1 ? pct / 100 : pct));
  }
  return null;
}

function extractMessageEventText(raw: unknown): string {
  if (typeof raw === "string") {
    return raw.length > 512 ? raw.slice(0, 512).toLowerCase() : raw.toLowerCase();
  }
  if (!raw || typeof raw !== "object") return "";
  const obj = raw as Record<string, unknown>;
  const direct = obj.event ?? obj.type ?? obj.action ?? obj.status;
  if (typeof direct === "string") return `"event":"${direct.toLowerCase()}"`;
  const data = obj.data;
  if (data && typeof data === "object") {
    const inner = (data as Record<string, unknown>).event ?? (data as Record<string, unknown>).type;
    if (typeof inner === "string") return `"event":"${inner.toLowerCase()}"`;
  }
  try {
    const serialized = JSON.stringify(raw);
    return serialized && serialized.length <= 512 ? serialized.toLowerCase() : "";
  } catch {
    return "";
  }
}

interface WatchdogButtonProps {
  active: boolean;
  autoFailover: boolean;
  watchdogStopped: boolean;
  failoverExhausted: boolean;
  hasPendingPrompt: boolean;
  episodesOpen: boolean;
  resetToken: string;
  onTimeout: () => void;
  onToggle: () => void;
}

function WatchdogButton({
  active,
  autoFailover,
  watchdogStopped,
  failoverExhausted,
  hasPendingPrompt,
  episodesOpen,
  resetToken,
  onTimeout,
  onToggle,
}: WatchdogButtonProps) {
  const [countdown, setCountdown] = useState<number>(AUTO_FAILOVER_SECONDS);
  const onTimeoutRef = useRef(onTimeout);
  onTimeoutRef.current = onTimeout;

  useEffect(() => {
    setCountdown(AUTO_FAILOVER_SECONDS);
  }, [resetToken, autoFailover, watchdogStopped]);

  useEffect(() => {
    if (
      !active ||
      !autoFailover ||
      watchdogStopped ||
      failoverExhausted ||
      hasPendingPrompt ||
      episodesOpen
    ) {
      return;
    }

    const tick = window.setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          window.clearInterval(tick);
          onTimeoutRef.current();
          return AUTO_FAILOVER_SECONDS;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(tick);
  }, [
    active,
    autoFailover,
    watchdogStopped,
    failoverExhausted,
    hasPendingPrompt,
    episodesOpen,
    resetToken,
  ]);

  return (
    <button
      type="button"
      onClick={onToggle}
      title="Après 20s sans signal de lecture, propose de changer de serveur (ne saute jamais sans votre clic)"
      className={`inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-[7px] border px-2.5 py-1 text-[0.74rem] font-semibold transition-colors sm:text-[0.76rem] ${
        autoFailover
          ? "border-sky-500/55 bg-sky-950/45 text-sky-200 hover:border-sky-400"
          : "border-[#30303b] bg-[#17171d] text-zinc-400 hover:border-zinc-500"
      }`}
    >
      <RefreshCw
        className={`h-3 w-3 shrink-0 ${
          autoFailover && !watchdogStopped && !failoverExhausted && !hasPendingPrompt
            ? "animate-spin"
            : ""
        }`}
        style={{ animationDuration: "3s" }}
      />
      <span className="tabular-nums">
        {!autoFailover
          ? "Alerte 20s OFF"
          : failoverExhausted
            ? "Tous testés"
            : hasPendingPrompt
              ? "En attente…"
              : watchdogStopped
                ? "Alerte 20s ON"
                : `Check · ${countdown}s`}
      </span>
    </button>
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
  progressMap,
  onSeasonChange,
  onEpisodeChange,
  onProviderChange,
  onServerChange,
  onFlowServerChange,
  onSubLangChange,
  onShieldModeCycle,
  onProgressUpdate,
  onOpenDownload,
  onClose,
}: TheaterPlayerProps) {
  void onShieldModeCycle;

  const overlayRef = useRef<HTMLDivElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const cjLoadTimerRef = useRef<number | null>(null);
  const cjSubTrackRef = useRef<HTMLTrackElement | null>(null);
  const cjSubUrlRef = useRef<string>("");
  const cjSubTokenRef = useRef<number>(0);
  const fsExitTimerRef = useRef<number | null>(null);
  const triedServersRef = useRef<Set<string>>(new Set());
  const receivedRealProgressRef = useRef(false);
  const openTimestampRef = useRef<number>(Date.now());
  const lastReportedRef = useRef<number>(0);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fsExitVisible, setFsExitVisible] = useState(false);
  const [frameLoaded, setFrameLoaded] = useState(false);
  const [episodesOpen, setEpisodesOpen] = useState(false);
  const [drawerSeason, setDrawerSeason] = useState(season);
  const [autoFailover, setAutoFailover] = useState(true);
  const [watchdogStopped, setWatchdogStopped] = useState(false);
  const [failoverExhausted, setFailoverExhausted] = useState(false);
  const [watchdogResetTick, setWatchdogResetTick] = useState(0);
  const [pendingNextServer, setPendingNextServer] = useState<{
    id: string;
    label: string;
    reason: "slow" | "error";
  } | null>(null);
  const [cjImdbId, setCjImdbId] = useState<string>("");
  const [cjImdbResolved, setCjImdbResolved] = useState<boolean>(false);
  const [cjLoading, setCjLoading] = useState<boolean>(false);
  const [cjError, setCjError] = useState<string | null>(null);
  const [cjSubStatus, setCjSubStatus] = useState<string>("");
  const [cjSubOptions, setCjSubOptions] = useState<CinejoySubCandidate[]>([]);
  const [cjSubLangResolved, setCjSubLangResolved] = useState<string>("ar");
  const [cjSubIdx, setCjSubIdx] = useState<number>(0);
  const blockedCount = useBlockedCount();

  const counts = useMemo(() => (item ? tvEpisodeCounts(item) : []), [item]);
  const isTv = item?.type === "tv";
  const safeDrawerSeason = Math.max(1, Math.min(drawerSeason, counts.length || 1));
  const drawerEpCount = isTv ? counts[safeDrawerSeason - 1] || 1 : 0;

  const isCinejoy = activeProvider === "p3";
  const cjStreamUrl =
    item && cjImdbId
      ? buildVedgeUrl(cjImdbId, isTv ? "tv" : "movie", isTv ? season : "", isTv ? episode : "")
      : "";
  const cjWatchUrl = item
    ? buildCinejoyWatchUrl(item.id, isTv ? season : "", isTv ? episode : "")
    : "";

  // Always request Arabic subtitles automatically where supported
  const playerUrl =
    item && !isCinejoy
      ? buildPlayerUrl(
          item.id,
          isTv ? season : "",
          isTv ? episode : "",
          activeProvider,
          activeServer,
          "ar",
          activeFlowServer,
          cjImdbId
        )
      : "";

  const useSandbox = shouldSandboxIframe(shieldMode, activeProvider);
  const iframeKey = `${playerUrl}|${useSandbox ? "sb" : "nosb"}`;

  // Sync drawer season with currently playing season when opening
  useEffect(() => {
    setDrawerSeason(season);
  }, [season, episodesOpen]);

  // Close Episodes drawer whenever changing title
  useEffect(() => {
    setEpisodesOpen(false);
  }, [item?.id, item?.type]);

  // Find the next untried 1Flow server candidate without switching automatically
  const findNextFlowCandidate = useCallback(() => {
    const currentIdx = FLOW_PROVIDERS.findIndex((p) => p.id === activeFlowServer);
    const startIdx = currentIdx >= 0 ? currentIdx : 0;
    const tried = triedServersRef.current;
    for (let step = 1; step <= FLOW_PROVIDERS.length; step++) {
      const candidate = FLOW_PROVIDERS[(startIdx + step) % FLOW_PROVIDERS.length];
      if (candidate && candidate.id !== activeFlowServer && !tried.has(candidate.id)) {
        return candidate;
      }
    }
    return null;
  }, [activeFlowServer]);

  // Ask user permission before switching servers (never silently skip)
  const requestSwitchPermission = useCallback(
    (reason: "slow" | "error") => {
      const candidate = findNextFlowCandidate();
      if (!candidate) {
        setFailoverExhausted(true);
        setWatchdogStopped(true);
        setPendingNextServer(null);
        return;
      }
      setWatchdogStopped(true);
      setPendingNextServer({ id: candidate.id, label: candidate.label, reason });
    },
    [findNextFlowCandidate]
  );

  // Switch immediately when user clicks a button
  const switchToNextFlowServer = useCallback(
    (manual = false) => {
      setPendingNextServer(null);
      if (manual) {
        triedServersRef.current.clear();
        setFailoverExhausted(false);
      } else {
        triedServersRef.current.add(activeFlowServer);
      }
      const currentIdx = FLOW_PROVIDERS.findIndex((p) => p.id === activeFlowServer);
      const startIdx = currentIdx >= 0 ? currentIdx : 0;

      if (!manual) {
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

  // Reset tried servers & progress tracking whenever the selected title/episode changes
  const titleKey = item ? `${item.type}:${item.id}:${season}:${episode}` : "";
  const prevTitleKeyRef = useRef<string>("");
  useEffect(() => {
    triedServersRef.current.clear();
    receivedRealProgressRef.current = false;
    openTimestampRef.current = Date.now();
    lastReportedRef.current = 0;
    setFailoverExhausted(false);
    setWatchdogStopped(false);
    setPendingNextServer(null);
    setWatchdogResetTick((n) => n + 1);
    const prevKey = prevTitleKeyRef.current;
    prevTitleKeyRef.current = titleKey;
    // Skip duplicate progress write when opening from App.handlePlay (which already saves 0.06)
    if (item && onProgressUpdate && prevKey && prevKey !== titleKey) {
      const prevBase = prevKey.split(":").slice(0, 2).join(":");
      const nextBase = `${item.type}:${item.id}`;
      if (prevBase === nextBase) {
        onProgressUpdate(item, 0.06, season, episode);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [titleKey]);

  // Elapsed-time fallback progress update every 20s when embed doesn't send timeupdate
  useEffect(() => {
    if (!item || !onProgressUpdate) return;
    const runtimeSec = parseRuntimeMinutes(item.runtime, item.type) * 60;
    const entry = progressMap?.[`${item.type}:${item.id}`];
    const baseRatio =
      item.type === "tv"
        ? entry?.episodes?.[`${season}:${episode}`] ?? 0.06
        : entry?.progress ?? 0.06;

    const timer = window.setInterval(() => {
      if (receivedRealProgressRef.current) return;
      const elapsedSec = (Date.now() - openTimestampRef.current) / 1000;
      const estimate = Math.min(0.95, baseRatio + elapsedSec / Math.max(600, runtimeSec));
      if (estimate - lastReportedRef.current >= 0.01) {
        lastReportedRef.current = estimate;
        onProgressUpdate(item, estimate, season, episode);
      }
    }, 20000);

    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [titleKey]);

  // Resolve IMDb ID for Source 1 (Cinejoy/vedge)
  useEffect(() => {
    if (!item) {
      setCjImdbId("");
      setCjImdbResolved(false);
      return;
    }
    const direct = (item.imdbId ?? "").trim();
    if (/^tt\d+$/.test(direct)) {
      setCjImdbId(direct);
      setCjImdbResolved(true);
      return;
    }
    let cancelled = false;
    setCjImdbId("");
    setCjImdbResolved(false);
    resolveItemImdbId(item).then((resolved) => {
      if (cancelled) return;
      setCjImdbId(resolved);
      setCjImdbResolved(true);
    });
    return () => {
      cancelled = true;
    };
  }, [item]);

  const clearCinejoyTrack = useCallback(() => {
    if (cjSubTrackRef.current) {
      try {
        cjSubTrackRef.current.track.mode = "disabled";
      } catch {
        // ignore
      }
      try {
        cjSubTrackRef.current.parentNode?.removeChild(cjSubTrackRef.current);
      } catch {
        // ignore
      }
      cjSubTrackRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.querySelectorAll("track").forEach((t) => {
        try {
          if (t.track) t.track.mode = "disabled";
        } catch {
          // ignore
        }
        try {
          t.parentNode?.removeChild(t);
        } catch {
          // ignore
        }
      });
    }
    if (cjSubUrlRef.current) {
      try {
        URL.revokeObjectURL(cjSubUrlRef.current);
      } catch {
        // ignore
      }
      cjSubUrlRef.current = "";
    }
  }, []);

  const destroyCinejoyPlayer = useCallback(
    (clearSubs = true) => {
      if (clearSubs) cjSubTokenRef.current += 1;
      if (cjLoadTimerRef.current !== null) {
        window.clearTimeout(cjLoadTimerRef.current);
        cjLoadTimerRef.current = null;
      }
      if (hlsRef.current) {
        try {
          hlsRef.current.destroy();
        } catch {
          // ignore
        }
        hlsRef.current = null;
      }
      if (clearSubs) {
        clearCinejoyTrack();
        setCjSubStatus("");
        setCjSubOptions([]);
        setCjSubIdx(0);
      }
      const video = videoRef.current;
      if (video) {
        try {
          video.pause();
          video.removeAttribute("src");
          video.load();
        } catch {
          // ignore
        }
      }
    },
    [clearCinejoyTrack]
  );

  // Re-assert the active subtitle track mode (used after HLS attach/start/play)
  const ensureActiveSubShowing = useCallback(() => {
    const video = videoRef.current;
    const track = cjSubTrackRef.current;
    if (!video || !track || !track.parentNode) return;
    try {
      for (let i = 0; i < video.textTracks.length; i++) {
        const tt = video.textTracks[i];
        tt.mode = tt === track.track ? "showing" : "disabled";
      }
      track.track.mode = "showing";
    } catch {
      // ignore
    }
  }, []);

  // Mount / destroy Source 1 (Cinejoy/vedge) HLS player
  useEffect(() => {
    if (!item || !isCinejoy) {
      destroyCinejoyPlayer(true);
      setCjError(null);
      setCjLoading(false);
      return;
    }

    if (!cjImdbResolved) {
      setCjError(null);
      setCjLoading(true);
      return;
    }

    if (!cjStreamUrl) {
      destroyCinejoyPlayer(true);
      setCjLoading(false);
      setCjError("identifiant IMDB introuvable");
      return;
    }

    const video = videoRef.current;
    if (!video) return;

    // Preserve any in-flight/loaded subtitles when initializing the HLS stream
    destroyCinejoyPlayer(false);
    setCjError(null);
    setCjLoading(true);

    let failed = false;
    let disposed = false;

    const clearLoading = () => {
      if (cjLoadTimerRef.current !== null) {
        window.clearTimeout(cjLoadTimerRef.current);
        cjLoadTimerRef.current = null;
      }
      if (!disposed) setCjLoading(false);
    };

    const fail = (reason: string) => {
      if (failed || disposed) return;
      failed = true;
      clearLoading();
      destroyCinejoyPlayer(true);
      setCjError(reason || "");
      const doc = document as FullscreenDocument;
      if (getFsElement()) {
        try {
          const p =
            document.exitFullscreen?.() ??
            doc.webkitExitFullscreen?.() ??
            doc.msExitFullscreen?.();
          if (p && typeof p.catch === "function") p.catch(() => {});
        } catch {
          // ignore
        }
      }
    };

    const tryPlay = () => {
      try {
        const p = video.play();
        if (p && typeof p.catch === "function") p.catch(() => {});
      } catch {
        // ignore
      }
    };

    const onLoadedData = () => {
      clearLoading();
      ensureActiveSubShowing();
    };
    const onPlaying = () => {
      clearLoading();
      ensureActiveSubShowing();
    };
    const onVideoError = () => fail("erreur vidéo");
    const onNativeMetadata = () => {
      clearLoading();
      ensureActiveSubShowing();
    };

    video.addEventListener("loadeddata", onLoadedData);
    video.addEventListener("playing", onPlaying);
    video.addEventListener("error", onVideoError);

    if (Hls.isSupported()) {
      try {
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          startLevel: -1,
          abrEwmaDefaultEstimate: 1_500_000,
          capLevelToPlayerSize: true,
          startFragPrefetch: true,
          maxBufferLength: 20,
          maxMaxBufferLength: 45,
          maxBufferHole: 0.4,
          backBufferLength: 20,
          nudgeMaxRetry: 5,
          manifestLoadingTimeOut: 7000,
          manifestLoadingMaxRetry: 2,
          manifestLoadingRetryDelay: 200,
          levelLoadingTimeOut: 7000,
          levelLoadingMaxRetry: 2,
          levelLoadingRetryDelay: 200,
          fragLoadingTimeOut: 10000,
          fragLoadingMaxRetry: 3,
          fragLoadingRetryDelay: 200,
        });
        hlsRef.current = hls;
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          clearLoading();
          tryPlay();
          window.setTimeout(ensureActiveSubShowing, 150);
        });
        hls.on(Hls.Events.ERROR, (_evt, data) => {
          if (!data || !data.fatal) return;
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !data.response) {
            try {
              hls.recoverMediaError();
              return;
            } catch {
              // fall through to fail
            }
          }
          const code = data.response?.code;
          if (code === 404 || data.details === "manifestLoadError") {
            fail("flux introuvable");
          } else {
            fail("erreur de lecture");
          }
        });
        hls.loadSource(cjStreamUrl);
        hls.attachMedia(video);
      } catch {
        fail("erreur du lecteur");
      }
    } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = cjStreamUrl;
      video.addEventListener("loadedmetadata", onNativeMetadata);
      tryPlay();
    } else {
      fail("HLS non supporté");
    }

    cjLoadTimerRef.current = window.setTimeout(() => {
      if (disposed || failed) return;
      if (video.readyState < 2) fail("délai dépassé");
    }, 15000);

    return () => {
      disposed = true;
      video.removeEventListener("loadeddata", onLoadedData);
      video.removeEventListener("playing", onPlaying);
      video.removeEventListener("error", onVideoError);
      video.removeEventListener("loadedmetadata", onNativeMetadata);
      destroyCinejoyPlayer(false);
    };
  }, [
    item,
    isCinejoy,
    cjImdbResolved,
    cjStreamUrl,
    season,
    episode,
    destroyCinejoyPlayer,
    ensureActiveSubShowing,
  ]);

  // Attach a VTT subtitle string cleanly onto Source 1 <video>
  const attachCinejoyTrack = useCallback(
    (vtt: string, lang: string): boolean => {
      const video = videoRef.current;
      if (!video) return false;
      clearCinejoyTrack();
      let blobUrl = "";
      try {
        blobUrl = URL.createObjectURL(
          new Blob([vtt], { type: "text/vtt;charset=utf-8" })
        );
      } catch {
        return false;
      }
      cjSubUrlRef.current = blobUrl;
      const track = document.createElement("track");
      track.kind = "subtitles";
      track.label = CJ_SUB_LABELS[lang] || lang.toUpperCase();
      track.srclang = lang;
      track.src = blobUrl;
      track.default = true;
      video.appendChild(track);
      cjSubTrackRef.current = track;
      const enable = () => {
        if (cjSubTrackRef.current !== track || !track.parentNode) return;
        ensureActiveSubShowing();
      };
      track.addEventListener("load", enable);
      enable();
      window.setTimeout(enable, 120);
      window.setTimeout(enable, 450);
      return true;
    },
    [clearCinejoyTrack, ensureActiveSubShowing]
  );

  // Always load ALL Arabic subtitle choices from the Source 1 provider (in parallel with HLS)
  useEffect(() => {
    void activeSubLang;
    void onSubLangChange;
    if (!item || !isCinejoy || cjError) {
      return;
    }
    const token = ++cjSubTokenRef.current;

    setCjSubStatus("Sous-titres AR…");
    setCjSubOptions([]);
    setCjSubIdx(0);
    let disposed = false;

    const isCancelled = () => disposed || token !== cjSubTokenRef.current;

    getCinejoySubOptions(item, season, episode, "ar")
      .then(async (group) => {
        if (isCancelled()) return;
        if (!group || group.options.length === 0) {
          clearCinejoyTrack();
          setCjSubStatus("Sous-titres AR indisponibles");
          return;
        }
        setCjSubOptions(group.options);
        setCjSubLangResolved("ar");

        // Auto-load the best working Arabic track with real Arabic dialogue cues (>= 5 cues)
        let fallbackIdx = -1;
        let fallbackVtt = "";
        for (let i = 0; i < group.options.length; i++) {
          if (isCancelled()) return;
          const vtt = await loadCinejoySubtitleCandidate(group.options[i], isCancelled);
          if (isCancelled() || !vtt) continue;
          const arCueCount = countArabicCues(vtt);
          if (arCueCount >= 5) {
            if (attachCinejoyTrack(vtt, "ar")) {
              setCjSubIdx(i);
              setCjSubStatus(`AR ${i + 1}/${group.options.length} ✓`);
              return;
            }
          } else if (fallbackIdx === -1 && arCueCount > 0) {
            fallbackIdx = i;
            fallbackVtt = vtt;
          }
        }
        if (fallbackIdx !== -1 && attachCinejoyTrack(fallbackVtt, "ar")) {
          setCjSubIdx(fallbackIdx);
          setCjSubStatus(`AR ${fallbackIdx + 1}/${group.options.length} ✓`);
          return;
        }
        clearCinejoyTrack();
        setCjSubStatus("Sous-titres AR indisponibles");
      })
      .catch(() => {
        if (isCancelled()) return;
        setCjSubStatus("Sous-titres AR indisponibles");
      });

    return () => {
      disposed = true;
    };
  }, [item, isCinejoy, cjError, season, episode, activeSubLang, onSubLangChange, clearCinejoyTrack, attachCinejoyTrack]);

  // Switch between provider subtitle choices (AR 1, AR 2, AR 3...) instantaneously via LRU cache
  const handleSelectSubOption = useCallback(
    async (nextIdx: number) => {
      const cand = cjSubOptions[nextIdx];
      if (!cand) return;
      const token = ++cjSubTokenRef.current;
      const lang = cjSubLangResolved;
      setCjSubIdx(nextIdx);
      setCjSubStatus(`Chargement ${lang.toUpperCase()} ${nextIdx + 1}/${cjSubOptions.length}…`);
      const isCancelled = () => token !== cjSubTokenRef.current;
      const vtt = await loadCinejoySubtitleCandidate(cand, isCancelled);
      if (isCancelled()) return;
      if (vtt && attachCinejoyTrack(vtt, lang)) {
        setCjSubStatus(`${lang.toUpperCase()} ${nextIdx + 1}/${cjSubOptions.length} ✓`);
      } else {
        setCjSubStatus(`${lang.toUpperCase()} ${nextIdx + 1} indisponible`);
      }
    },
    [cjSubOptions, cjSubLangResolved, attachCinejoyTrack]
  );

  // Reset spinner + start fresh 20s check only when iframe URL/sandbox actually changes
  useEffect(() => {
    if (isCinejoy || !iframeKey) return;
    setFrameLoaded(false);
    setWatchdogStopped(false);
    setPendingNextServer(null);
    setWatchdogResetTick((n) => n + 1);
    // Keep spinner brief so slow cross-origin onLoad never delays showing the player
    const spinnerTimer = window.setTimeout(() => setFrameLoaded(true), 600);
    return () => window.clearTimeout(spinnerTimer);
  }, [isCinejoy, iframeKey]);

  // Listen for iframe playback confirmation, real watch progress, or fatal error postMessages
  useEffect(() => {
    if (!item) return;

    const onMessage = (ev: MessageEvent) => {
      if (!isHostAllowedForMessage(ev.origin)) return;
      const raw = ev.data;
      if (!raw || (typeof raw !== "object" && typeof raw !== "string")) return;

      const ratio = extractProgressRatio(raw);
      if (ratio !== null && onProgressUpdate) {
        receivedRealProgressRef.current = true;
        if (Math.abs(ratio - lastReportedRef.current) >= 0.02) {
          lastReportedRef.current = ratio;
          onProgressUpdate(item, ratio, season, episode);
        }
      }

      const text = extractMessageEventText(raw);

      if (
        text.includes('"event":"play"') ||
        text.includes('"event":"playing"') ||
        text.includes('"event":"timeupdate"') ||
        text.includes('"event":"loadeddata"') ||
        text.includes('"event":"canplay"') ||
        text.includes('"event":"durationchange"') ||
        ratio !== null
      ) {
        setFrameLoaded(true);
        setWatchdogStopped(true);
        setPendingNextServer(null);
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
        requestSwitchPermission("error");
      }
    };

    // If user clicks inside the video iframe, window loses focus to the iframe -> assume player is active & cancel skip prompt
    const onBlur = () => {
      window.setTimeout(() => {
        if (iframeRef.current && document.activeElement === iframeRef.current) {
          setWatchdogStopped(true);
          setPendingNextServer(null);
        }
      }, 80);
    };

    window.addEventListener("message", onMessage);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("message", onMessage);
      window.removeEventListener("blur", onBlur);
    };
  }, [
    item,
    season,
    episode,
    activeProvider,
    autoFailover,
    failoverExhausted,
    onProgressUpdate,
    requestSwitchPermission,
  ]);

  useEffect(() => {
    let lastRedirectAt = 0;
    const onFsChange = () => {
      const fsEl = getFsElement();
      // If fullscreen targets the bare <video> element (native button, shortcut, or extension),
      // sibling watermarks are hidden behind the Top Layer. Immediately swap fullscreen to the overlay.
      if (fsEl && videoRef.current && fsEl === videoRef.current && overlayRef.current) {
        const now = Date.now();
        if (now - lastRedirectAt < 800) return;
        lastRedirectAt = now;
        const overlayEl = overlayRef.current as FullscreenElement;
        const doc = document as FullscreenDocument;
        const requestOverlay = () => {
          try {
            return (
              overlayEl.requestFullscreen?.() ??
              overlayEl.webkitRequestFullscreen?.() ??
              overlayEl.msRequestFullscreen?.()
            );
          } catch {
            return undefined;
          }
        };
        const exitAndEnterOverlay = () => {
          try {
            const exitPromise =
              document.exitFullscreen?.() ??
              doc.webkitExitFullscreen?.() ??
              doc.msExitFullscreen?.();
            if (exitPromise && typeof exitPromise.then === "function") {
              exitPromise
                .then(() => {
                  const p = requestOverlay();
                  if (p && typeof p.catch === "function") p.catch(() => {});
                })
                .catch(() => {});
            } else {
              window.setTimeout(() => {
                const p = requestOverlay();
                if (p && typeof p.catch === "function") p.catch(() => {});
              }, 30);
            }
          } catch {
            // ignore
          }
        };

        const directSwap = requestOverlay();
        if (directSwap && typeof directSwap.catch === "function") {
          directSwap.catch(exitAndEnterOverlay);
        } else {
          exitAndEnterOverlay();
        }
        return;
      }
      setIsFullscreen(Boolean(fsEl));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    document.addEventListener("webkitfullscreenchange", onFsChange);
    return () => {
      document.removeEventListener("fullscreenchange", onFsChange);
      document.removeEventListener("webkitfullscreenchange", onFsChange);
    };
  }, []);

  // Show "Quitter plein écran" briefly (2s) on entering fullscreen or user activity, then hide it
  useEffect(() => {
    const clearHideTimer = () => {
      if (fsExitTimerRef.current !== null) {
        window.clearTimeout(fsExitTimerRef.current);
        fsExitTimerRef.current = null;
      }
    };

    if (!isFullscreen) {
      clearHideTimer();
      setFsExitVisible(false);
      return;
    }

    const scheduleHide = () => {
      clearHideTimer();
      setFsExitVisible(true);
      fsExitTimerRef.current = window.setTimeout(() => {
        setFsExitVisible(false);
        fsExitTimerRef.current = null;
      }, 2000);
    };

    scheduleHide();

    const onActivity = () => scheduleHide();
    const events: (keyof WindowEventMap)[] = ["mousemove", "pointermove", "touchstart", "keydown"];
    events.forEach((evt) => window.addEventListener(evt, onActivity, { passive: true }));

    return () => {
      clearHideTimer();
      events.forEach((evt) => window.removeEventListener(evt, onActivity));
    };
  }, [isFullscreen]);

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
    if (isCinejoy && (cjError || !videoRef.current)) return;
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
    destroyCinejoyPlayer();
    setEpisodesOpen(false);
    onClose();
  };

  const handleDownloadClick = () => {
    exitFs();
    setEpisodesOpen(false);
    onOpenDownload(item, season, episode);
  };

  const handleNextServer = () => {
    if (activeProvider === "p2") {
      switchToNextFlowServer(true);
    } else if (activeProvider === "p1") {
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

  const activeProviderLabel =
    activeProvider === "p3"
      ? "Source 1"
      : activeProvider === "p1"
        ? `Source 2 · ${activeFrameLabel}`
        : `Source 3 · ${activeFlowLabel}`;

  const activeMobileLabel =
    activeProvider === "p3"
      ? "Source 1"
      : activeProvider === "p1"
        ? activeFrameLabel
        : activeFlowLabel;

  const metaParts = [isTv ? "Série" : "Film", item.year, item.genre, `★ ${item.rating}`];
  if (isTv) metaParts.push(`S${season} · E${episode}`);
  if (item.runtime) metaParts.push(item.runtime);
  metaParts.push(activeProviderLabel);

  const currentProgressEntry = progressMap?.[`${item.type}:${item.id}`];

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label="Lecteur vidéo"
      className={`theater-overlay fixed inset-0 z-[9999] flex h-[100dvh] w-full flex-col overflow-hidden bg-black ${
        isFullscreen ? "is-fullscreen" : ""
      } ${isCinejoy ? "is-native-video" : ""}`}
    >
      {/* Top bar — sleek single-row app bar on mobile, spacious bar on desktop */}
      <div className="theater-top flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] bg-[#09090d] px-2.5 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:gap-3 sm:px-4 sm:py-2.5">
        <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-2.5">
          <button
            type="button"
            onClick={handleClose}
            aria-label="Retour"
            className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/12 bg-white/[0.06] text-white transition-colors hover:border-white/30 hover:bg-white/12 sm:h-9 sm:w-auto sm:gap-1.5 sm:rounded-lg sm:px-3"
          >
            <ArrowLeft className="h-[18px] w-[18px] sm:h-4 sm:w-4" />
            <span className="hidden text-[0.8rem] font-semibold sm:inline">Retour</span>
          </button>
          <div className="min-w-0 flex-1">
            <div className="font-display truncate text-[0.9rem] font-bold tracking-[-0.02em] text-white sm:text-[1rem]">
              {item.title}
            </div>
            <div className="truncate text-[0.68rem] text-zinc-400 tabular-nums sm:text-[0.72rem]">
              <span className="sm:hidden">
                {isTv ? `S${season} · E${episode} · ` : `${item.year} · `}
                {activeMobileLabel}
              </span>
              <span className="hidden sm:inline">{metaParts.join(" · ")}</span>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {/* Luxury Red "Episodes" Pill Button replacing Season/Episode dropdowns */}
          {isTv && (
            <button
              type="button"
              onClick={() => setEpisodesOpen((prev) => !prev)}
              aria-expanded={episodesOpen}
              aria-label="Ouvrir la liste des épisodes"
              className="inline-flex min-h-[38px] shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-[#ff4d57]/60 bg-gradient-to-b from-[#f01925] to-[#b5060f] px-3 py-1.5 text-[0.78rem] font-bold tracking-[-0.01em] text-white shadow-[0_6px_22px_rgba(229,9,20,0.42),inset_0_1px_0_rgba(255,255,255,0.28)] transition-all duration-150 hover:from-[#ff2532] hover:to-[#c90812] active:scale-[0.97] sm:gap-2 sm:px-5 sm:text-[0.86rem]"
            >
              <ListVideo className="h-4 w-4 shrink-0 stroke-[2.2]" />
              <span>Episodes</span>
            </button>
          )}

          {!isCinejoy && (
            <button
              type="button"
              onClick={handleNextServer}
              title="Passer rapidement au serveur suivant si celui-ci ne charge pas"
              className="hidden min-h-[36px] cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-[7px] border border-[#30303b] bg-[#17171d] px-2.5 py-1 text-[0.78rem] font-semibold text-white transition-colors hover:border-[#e50914] sm:inline-flex"
            >
              <SkipForward className="h-3.5 w-3.5 shrink-0" />
              <span>Serveur suivant</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleDownloadClick}
            aria-label="Télécharger"
            title="Liens de téléchargement (Direct / Magnet sans pub)"
            className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-white/12 bg-white/[0.06] text-white transition-colors hover:border-[#e50914] hover:bg-[#e50914] sm:h-9 sm:w-auto sm:gap-1.5 sm:rounded-[7px] sm:border-[#30303b] sm:bg-[#17171d] sm:px-2.5 sm:text-[0.78rem] sm:font-semibold"
          >
            <Download className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">Télécharger</span>
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? "Quitter le plein écran" : "Plein écran"}
            className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-white/12 bg-white/[0.06] text-white transition-colors hover:border-zinc-500 sm:h-9 sm:w-auto sm:gap-1.5 sm:rounded-[7px] sm:border-[#30303b] sm:bg-[#17171d] sm:px-2.5 sm:text-[0.78rem] sm:font-semibold"
          >
            {isFullscreen ? (
              <Minimize2 className="h-4 w-4 shrink-0" />
            ) : (
              <Maximize2 className="h-4 w-4 shrink-0" />
            )}
            <span className="hidden sm:inline">{isFullscreen ? "Quitter" : "Plein écran"}</span>
          </button>
        </div>
      </div>

      {/* Video stage + fixed transparent TV-BADR watermark + Episodes drawer */}
      <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden bg-black">
        {/* Fixed high-visibility 4K transparent vector TV-BADR watermark — adapts cleanly to every aspect ratio */}
        <div className="theater-watermark pointer-events-none absolute z-[60] select-none">
          <BrandLogo watermark />
        </div>

        {/* Fixed transparent 4K vector TB monogram watermark (bottom-right corner, both window & fullscreen) */}
        <div className="theater-watermark-corner pointer-events-none absolute z-[60] select-none">
          <TbWatermark />
        </div>

        {/* Compact exit-fullscreen button centered at top — auto-hides after 2s, watermarks stay visible */}
        {isFullscreen && (
          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label="Quitter le plein écran"
            className={`absolute left-1/2 top-3 z-[60] -translate-x-1/2 rounded-full border border-white/25 bg-black/55 px-3.5 py-1.5 text-[0.76rem] font-semibold text-white/90 shadow-lg backdrop-blur-md transition-opacity duration-300 hover:border-[#e50914] hover:bg-[#e50914] hover:text-white ${
              fsExitVisible
                ? "cursor-pointer opacity-85 hover:opacity-100"
                : "pointer-events-none opacity-0"
            }`}
          >
            Quitter plein écran
          </button>
        )}

        {isCinejoy ? (
          <>
            <video
              ref={videoRef}
              controls
              controlsList="nofullscreen"
              autoPlay
              playsInline
              preload="auto"
              poster={item.posterUrl || undefined}
              onDoubleClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                toggleFullscreen();
              }}
              onTimeUpdate={(e) => {
                if (!onProgressUpdate) return;
                const v = e.currentTarget;
                if (v.duration > 0 && v.currentTime >= 0) {
                  const ratio = Math.max(0.06, Math.min(1, v.currentTime / v.duration));
                  receivedRealProgressRef.current = true;
                  if (Math.abs(ratio - lastReportedRef.current) >= 0.02) {
                    lastReportedRef.current = ratio;
                    onProgressUpdate(item, ratio, season, episode);
                  }
                }
              }}
              className={
                cjError !== null
                  ? "hidden"
                  : "absolute inset-0 z-10 block h-full w-full bg-black object-contain outline-none"
              }
            />
            {cjError !== null && (
              <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3.5 overflow-y-auto bg-[#070709] px-5 py-6 text-center">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/45 bg-emerald-500/10 px-3 py-1 text-[0.7rem] font-bold uppercase tracking-[0.08em] text-emerald-300">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  <span>Source 1</span>
                </div>
                <div className="font-display max-w-[640px] text-[clamp(1.15rem,4.4vw,1.65rem)] font-extrabold leading-tight text-white">
                  {item.title}
                  {isTv ? ` — S${pad2(season)} E${pad2(episode)}` : ""}
                </div>
                <p className="m-0 max-w-[470px] text-[0.82rem] leading-relaxed text-zinc-400">
                  Le flux intégré de la Source 1 n&apos;est pas disponible pour{" "}
                  {isTv ? "cet épisode" : "ce film"}
                  {cjError ? ` (${cjError})` : ""}. Ouvre la page officielle dans un nouvel
                  onglet, ou passe à la Source 2 / Source 3.
                </p>
                <a
                  href={cjWatchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-emerald-600 px-6 py-2.5 text-[0.88rem] font-bold text-white no-underline shadow-[0_10px_28px_rgba(16,185,129,0.28)] transition-colors hover:bg-emerald-500"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>Ouvrir la page officielle</span>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                </a>
                <p className="m-0 max-w-[440px] text-[0.72rem] text-zinc-500">
                  Les Sources 2 et 3 restent lisibles directement dans l&apos;application.
                </p>
              </div>
            )}
            {cjLoading && cjError === null && (
              <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-black/80 text-zinc-300">
                <div className="h-7 w-7 animate-spin rounded-full border-2 border-zinc-700 border-t-emerald-500" />
                <span className="text-[0.8rem]">Chargement du flux…</span>
              </div>
            )}
          </>
        ) : (
          <>
            {!frameLoaded && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black text-zinc-400">
                <div className="h-7 w-7 animate-spin rounded-full border-2 border-zinc-700 border-t-[#e50914]" />
                <span className="text-[0.8rem]">
                  Chargement {activeProviderLabel}…
                </span>
              </div>
            )}

            <iframe
              ref={iframeRef}
              key={iframeKey}
              src={playerUrl}
              title={item.title}
              loading="eager"
              onLoad={() => setFrameLoaded(true)}
              onError={() => {
                if (activeProvider === "p2" && autoFailover && !failoverExhausted) {
                  requestSwitchPermission("error");
                }
              }}
              className="absolute inset-0 z-10 block h-full w-full border-0 bg-black"
              allow="autoplay; encrypted-media; picture-in-picture; screen-wake-lock"
              referrerPolicy="no-referrer"
              {...(useSandbox ? { sandbox: SANDBOX_FLAGS } : {})}
            />
          </>
        )}

        {/* Permission prompt after 20s or server error — never skips without user click */}
        {pendingNextServer && activeProvider === "p2" && !episodesOpen && (
          <div
            role="alert"
            className="absolute bottom-3 left-1/2 z-30 flex w-[min(94%,540px)] -translate-x-1/2 flex-wrap items-center justify-between gap-2.5 rounded-xl border border-white/20 bg-[#101016]/95 px-4 py-2.5 shadow-2xl shadow-black/85 backdrop-blur-md sm:flex-nowrap"
          >
            <div className="min-w-0 flex-1 text-[0.78rem] leading-snug text-zinc-100">
              <strong className="font-bold text-white">
                {pendingNextServer.reason === "error"
                  ? "Erreur détectée sur ce serveur."
                  : "Aucun signal de lecture après 20s."}
              </strong>{" "}
              <span className="text-zinc-300">
                Passer à <strong className="text-white">{pendingNextServer.label}</strong> ?
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => switchToNextFlowServer(false)}
                className="cursor-pointer whitespace-nowrap rounded-lg border-0 bg-[#e50914] px-3 py-1.5 text-[0.76rem] font-bold text-white transition-colors hover:bg-[#c90812]"
              >
                Passer à {pendingNextServer.label}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPendingNextServer(null);
                  setWatchdogStopped(true);
                }}
                className="cursor-pointer whitespace-nowrap rounded-lg border border-white/20 bg-white/10 px-2.5 py-1.5 text-[0.75rem] font-semibold text-zinc-200 transition-colors hover:border-white/40 hover:text-white"
              >
                Rester ici
              </button>
            </div>
          </div>
        )}

        {/* Luxury Slide-Over Episodes Drawer (TV Series) */}
        {isTv && episodesOpen && (
          <div className="absolute inset-0 z-30 flex justify-end">
            <button
              type="button"
              aria-label="Fermer la liste des épisodes"
              onClick={() => setEpisodesOpen(false)}
              className="flex-1 cursor-pointer border-0 bg-black/60 backdrop-blur-[2px]"
            />
            <aside
              role="region"
              aria-label="Sélecteur de saisons et épisodes"
              className="flex h-full w-[min(370px,88vw)] flex-col border-l border-white/15 bg-[#0d0d12]/96 shadow-[-16px_0_48px_rgba(0,0,0,0.85)] backdrop-blur-xl"
            >
              {/* Drawer Header */}
              <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
                <div className="min-w-0">
                  <div className="font-display flex items-center gap-2 text-[0.98rem] font-extrabold text-white">
                    <ListVideo className="h-4 w-4 shrink-0 text-[#e50914]" />
                    <span className="truncate">Episodes</span>
                  </div>
                  <div className="truncate text-[0.72rem] text-zinc-400">
                    {item.title} · Saison {season} Épisode {episode}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEpisodesOpen(false)}
                  aria-label="Fermer"
                  className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-white/5 text-zinc-200 transition-colors hover:border-[#e50914] hover:bg-[#e50914] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Season Tabs */}
              <div className="no-scrollbar flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-white/10 px-4 py-2.5">
                {counts.map((epCount, idx) => {
                  const sNum = idx + 1;
                  const active = sNum === safeDrawerSeason;
                  return (
                    <button
                      key={sNum}
                      type="button"
                      onClick={() => setDrawerSeason(sNum)}
                      className={`min-h-[32px] shrink-0 cursor-pointer whitespace-nowrap rounded-full border px-3 text-[0.76rem] font-bold transition-colors ${
                        active
                          ? "border-[#ff4d57]/60 bg-gradient-to-b from-[#f01925] to-[#b5060f] text-white shadow-[0_3px_12px_rgba(229,9,20,0.4)]"
                          : "border-white/12 bg-[#16161e] text-zinc-300 hover:border-white/30 hover:text-white"
                      }`}
                    >
                      Saison {sNum} ({epCount})
                    </button>
                  );
                })}
              </div>

              {/* Episode List with watch timeline bars */}
              <div className="flex-1 overflow-y-auto px-3 py-3">
                <div className="space-y-1.5">
                  {Array.from({ length: drawerEpCount }, (_, idx) => idx + 1).map((ep) => {
                    const isPlaying = safeDrawerSeason === season && ep === episode;
                    const epRatio =
                      currentProgressEntry?.episodes?.[`${safeDrawerSeason}:${ep}`] ?? 0;
                    const epPct =
                      epRatio > 0
                        ? Math.max(6, Math.min(100, Math.round(epRatio * 100)))
                        : 0;

                    return (
                      <button
                        key={ep}
                        type="button"
                        onClick={() => {
                          onSeasonChange(safeDrawerSeason);
                          onEpisodeChange(ep);
                          setEpisodesOpen(false);
                        }}
                        className={`relative flex w-full cursor-pointer items-center justify-between gap-2 overflow-hidden rounded-xl border px-3.5 py-2.5 text-left transition-all ${
                          isPlaying
                            ? "border-[#e50914] bg-[#e50914]/16 text-white shadow-[0_4px_16px_rgba(229,9,20,0.2)]"
                            : "border-white/10 bg-[#15151c] text-zinc-200 hover:border-white/30 hover:bg-[#1c1c25]"
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                              isPlaying
                                ? "bg-[#e50914] text-white"
                                : "bg-white/10 text-zinc-200"
                            }`}
                          >
                            <Play className="h-3.5 w-3.5 fill-current" />
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-[0.84rem] font-bold">
                              Épisode {ep}
                            </div>
                            <div className="text-[0.69rem] text-zinc-400 tabular-nums">
                              {isPlaying
                                ? "En cours"
                                : epPct > 0
                                  ? `Vu ${epPct}%`
                                  : `Saison ${safeDrawerSeason}`}
                            </div>
                          </div>
                        </div>

                        {isPlaying && (
                          <span className="shrink-0 rounded-full bg-[#e50914] px-2 py-0.5 text-[0.64rem] font-bold uppercase tracking-[0.04em] text-white">
                            Actif
                          </span>
                        )}

                        {epPct > 0 && (
                          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] bg-white/15">
                            <div
                              className="h-full bg-[#e50914]"
                              style={{ width: `${epPct}%` }}
                            />
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </aside>
          </div>
        )}
      </div>

      {/* Bottom controls — sleek single horizontal deck on mobile, spacious multi-row on desktop */}
      <div className="theater-bottom flex shrink-0 flex-col gap-2 border-t border-white/[0.08] bg-[#09090d] px-3 pb-[max(0.6rem,env(safe-area-inset-bottom))] pt-2 sm:px-4">
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto sm:flex-wrap">
          <span className="mr-0.5 hidden text-[0.7rem] font-semibold uppercase tracking-[0.06em] text-zinc-400 sm:mr-1 sm:inline sm:text-[0.72rem]">
            Lecteur
          </span>
          <button
            type="button"
            onClick={() => onProviderChange("p3")}
            title="Source 1 — lecteur intégré (sans publicité)"
            className={`inline-flex min-h-[34px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1 text-[0.74rem] font-semibold transition-colors sm:px-3 sm:text-[0.76rem] ${
              activeProvider === "p3"
                ? "border-emerald-500 bg-emerald-600 text-white shadow-[0_4px_14px_rgba(16,185,129,0.35)]"
                : "border-white/12 bg-white/[0.05] text-zinc-200 hover:border-emerald-500/45"
            }`}
          >
            <ShieldCheck
              className={`h-3.5 w-3.5 shrink-0 ${
                activeProvider === "p3" ? "text-white" : "text-emerald-400"
              }`}
            />
            <span>Source 1</span>
            <span
              className={`rounded px-1 py-px text-[0.62rem] font-bold uppercase tracking-[0.04em] ${
                activeProvider === "p3"
                  ? "bg-black/25 text-white"
                  : "bg-emerald-500/15 text-emerald-300"
              }`}
            >
              Aucune ads
            </span>
          </button>
          <button
            type="button"
            onClick={() => onProviderChange("p1")}
            title="Source 2 (sans publicité)"
            className={`inline-flex min-h-[34px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1 text-[0.74rem] font-semibold transition-colors sm:px-3 sm:text-[0.76rem] ${
              activeProvider === "p1"
                ? "border-emerald-500 bg-emerald-600 text-white shadow-[0_4px_14px_rgba(16,185,129,0.35)]"
                : "border-white/12 bg-white/[0.05] text-zinc-200 hover:border-emerald-500/45"
            }`}
          >
            <ShieldCheck
              className={`h-3.5 w-3.5 shrink-0 ${
                activeProvider === "p1" ? "text-white" : "text-emerald-400"
              }`}
            />
            <span>Source 2</span>
            <span
              className={`rounded px-1 py-px text-[0.62rem] font-bold uppercase tracking-[0.04em] ${
                activeProvider === "p1"
                  ? "bg-black/25 text-white"
                  : "bg-emerald-500/15 text-emerald-300"
              }`}
            >
              Aucune ads
            </span>
          </button>
          <button
            type="button"
            onClick={() => onProviderChange("p2")}
            title="Source 3 (avec pubs possibles)"
            className={`inline-flex min-h-[34px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1 text-[0.74rem] font-semibold transition-colors sm:px-3 sm:text-[0.76rem] ${
              activeProvider === "p2"
                ? "border-[#e50914] bg-[#e50914] text-white shadow-[0_4px_14px_rgba(229,9,20,0.35)]"
                : "border-white/12 bg-white/[0.05] text-zinc-200 hover:border-white/30"
            }`}
          >
            <AlertCircle
              className={`h-3.5 w-3.5 shrink-0 ${
                activeProvider === "p2" ? "text-white" : "text-amber-400"
              }`}
            />
            <span>Source 3</span>
            <span
              className={`rounded px-1 py-px text-[0.62rem] font-bold uppercase tracking-[0.04em] ${
                activeProvider === "p2"
                  ? "bg-black/25 text-white"
                  : "bg-amber-500/15 text-amber-300"
              }`}
            >
              Ads
            </span>
          </button>

          {!isCinejoy && (
            <button
              type="button"
              onClick={handleNextServer}
              title="Passer rapidement au serveur suivant"
              className="inline-flex min-h-[34px] shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-white/12 bg-white/[0.05] px-2.5 py-1 text-[0.74rem] font-semibold text-zinc-100 active:bg-white/15 sm:hidden"
            >
              <SkipForward className="h-3.5 w-3.5 shrink-0" />
              <span>Suivant</span>
            </button>
          )}

          <span
            title="Anti-pub ON · Strict actif en permanence"
            className="inline-flex min-h-[34px] shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-emerald-500/45 bg-emerald-950/50 px-2.5 py-1 text-[0.72rem] font-semibold text-emerald-300 sm:gap-1.5 sm:text-[0.76rem]"
          >
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <span className="sm:hidden">Anti-pub</span>
            <span className="hidden sm:inline">Anti-pub ON · Strict</span>
            {blockedCount > 0 && (
              <span className="rounded bg-black/45 px-1.5 py-0.5 text-[0.66rem] tabular-nums text-emerald-200">
                {blockedCount}
              </span>
            )}
          </span>

          {activeProvider === "p2" && (
            <WatchdogButton
              active={Boolean(item) && activeProvider === "p2"}
              autoFailover={autoFailover}
              watchdogStopped={watchdogStopped}
              failoverExhausted={failoverExhausted}
              hasPendingPrompt={Boolean(pendingNextServer)}
              episodesOpen={episodesOpen}
              resetToken={`${iframeKey}|${watchdogResetTick}`}
              onTimeout={() => requestSwitchPermission("slow")}
              onToggle={() => {
                setAutoFailover((prev) => {
                  const next = !prev;
                  if (next) {
                    setWatchdogStopped(false);
                    setFailoverExhausted(false);
                    setPendingNextServer(null);
                    setWatchdogResetTick((n) => n + 1);
                  } else {
                    setPendingNextServer(null);
                  }
                  return next;
                });
              }}
            />
          )}
        </div>

        {/* Restored Server / Subtitles Selector Row */}
        {isCinejoy ? (
          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5 sm:flex-wrap">
            <span className="mr-0.5 inline-flex shrink-0 items-center gap-1 text-[0.7rem] font-semibold uppercase tracking-[0.06em] text-zinc-400 sm:mr-1 sm:text-[0.72rem]">
              <Subtitles className="h-3.5 w-3.5 text-zinc-500" />
              <span>Sous-titres</span>
            </span>
            <span
              title="Sous-titres arabes activés automatiquement sur Source 1"
              className="inline-flex min-h-[32px] shrink-0 items-center rounded-[7px] border border-emerald-500/45 bg-emerald-950/45 px-2.5 py-1 text-[0.74rem] font-semibold text-emerald-200"
            >
              العربية · AR
            </span>
            {cjSubOptions.length > 1 && (
              <select
                value={cjSubIdx}
                onChange={(e) => handleSelectSubOption(Number(e.target.value))}
                aria-label="Choix de sous-titres"
                title={`Choisir parmi les ${cjSubOptions.length} sous-titres ${cjSubLangResolved.toUpperCase()} disponibles`}
                className="min-h-[32px] max-w-[230px] shrink-0 cursor-pointer rounded-[7px] border border-emerald-500/40 bg-[#17171d] px-2.5 py-1 text-[0.74rem] font-semibold text-emerald-100 outline-none transition-colors hover:border-emerald-400 focus:border-emerald-400"
              >
                {cjSubOptions.map((opt, idx) => (
                  <option key={opt.url} value={idx}>
                    {formatSubOptionLabel(opt, idx, cjSubLangResolved)}
                  </option>
                ))}
              </select>
            )}
            {cjSubStatus && (
              <span className="whitespace-nowrap text-[0.72rem] font-semibold text-emerald-300">
                {cjSubStatus}
              </span>
            )}
          </div>
        ) : activeProvider === "p2" ? (
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap">
            <span className="mr-0.5 inline-flex shrink-0 items-center gap-1 text-[0.7rem] font-semibold uppercase tracking-[0.06em] text-zinc-400 sm:mr-1 sm:text-[0.72rem]">
              <Server className="h-3.5 w-3.5 text-zinc-500" />
              <span>Serveur</span>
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
                    setWatchdogResetTick((n) => n + 1);
                    onProviderChange("p2");
                    onFlowServerChange(srv.id);
                  }}
                  title={`Source 3 — ${srv.label}`}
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
            <span className="mr-0.5 inline-flex shrink-0 items-center gap-1 text-[0.7rem] font-semibold uppercase tracking-[0.06em] text-zinc-400 sm:mr-1 sm:text-[0.72rem]">
              <Server className="h-3.5 w-3.5 text-zinc-500" />
              <span>Serveur</span>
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
                  title={`Source 2 — ${srv.label}`}
                  className={`min-h-[32px] shrink-0 cursor-pointer whitespace-nowrap rounded-[7px] border px-2.5 py-1 text-[0.74rem] font-semibold transition-colors ${
                    isActive
                      ? "border-emerald-500 bg-emerald-600 text-white"
                      : "border-[#30303b] bg-[#17171d] text-zinc-200 hover:border-emerald-500/45 hover:text-white"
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
