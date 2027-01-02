import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Hls from "hls.js";
import {
  ArrowLeft,
  ListVideo,
  Maximize2,
  Minimize2,
  Play,
  RectangleHorizontal,
  SlidersHorizontal,
  Subtitles,
  X,
} from "lucide-react";
import { type CatalogItem } from "../data/catalog";
import {
  COBALT_SANDBOX_FLAGS,
  shouldSandboxIframe,
  type ShieldMode,
} from "../utils/adShield";
import {
  buildVedgeUrl,
  CJ_SUB_LABELS,
  formatShortDuration,
  formatSubOptionLabel,
  getCachedBestArabic,
  getCinejoySubOptions,
  loadCinejoySubtitleWithStats,
  resolveItemImdbId,
  scoreTimingAgainstDuration,
  type CinejoySubCandidate,
  type SubtitleTimingStats,
} from "../utils/cinejoy";
import {
  buildPlayerUrl,
  buildSource4ContentUrl,
  pad2,
  tvEpisodeCounts,
  type PlayerProvider,
} from "../utils/stream";
import {
  fetchSource4ArabicCues,
  getSource4CaptionText,
  S4_EMBED_ORIGIN,
  S4_EMBED_SANDBOX_FLAGS,
  s4DirectAllowed,
  type S4Cue,
  type S4Server,
  type S4SubState,
} from "../utils/source4";
import {
  parseRuntimeMinutes,
  type WatchProgressMap,
} from "../utils/watchProgress";
import { BrandLogo, TbWatermark } from "./BrandLogo";
import { translateGenre, UI_COPY, type AppLang } from "../utils/i18n";

interface TheaterPlayerProps {
  item: CatalogItem | null;
  season: number;
  episode: number;
  activeProvider: PlayerProvider;
  activeServer: string;
  activeSubLang: string;
  shieldMode: ShieldMode;
  lang?: AppLang;
  progressMap?: WatchProgressMap;
  onSeasonChange: (season: number) => void;
  onEpisodeChange: (episode: number) => void;
  onProviderChange: (provider: PlayerProvider) => void;
  onServerChange: (server: string) => void;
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
  return origin.toLowerCase().includes("cinesrc.");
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

export function TheaterPlayer({
  item,
  season,
  episode,
  activeProvider,
  activeServer,
  activeSubLang,
  shieldMode,
  lang = "fr",
  progressMap,
  onSeasonChange,
  onEpisodeChange,
  onProviderChange,
  onServerChange,
  onSubLangChange,
  onShieldModeCycle,
  onProgressUpdate,
  onOpenDownload,
  onClose,
}: TheaterPlayerProps) {
  void onServerChange;
  void onShieldModeCycle;
  void onOpenDownload;
  const t = UI_COPY[lang];

  const overlayRef = useRef<HTMLDivElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const cjLoadTimerRef = useRef<number | null>(null);
  const cjSubTrackRef = useRef<HTMLTrackElement | null>(null);
  const cjSubUrlRef = useRef<string>("");
  const cjSubTokenRef = useRef<number>(0);
  const userPickedSubRef = useRef<boolean>(false);
  const cjLoadedByIdxRef = useRef<Map<number, { vtt: string; stats: SubtitleTimingStats }>>(new Map());
  const cjCurrentStatsRef = useRef<SubtitleTimingStats | null>(null);
  const cjOptionsRef = useRef<CinejoySubCandidate[]>([]);
  const cjSubIdxRef = useRef<number>(0);
  const s4VideoRef = useRef<HTMLVideoElement | null>(null);
  const s4HlsRef = useRef<Hls | null>(null);
  const s4LoadTimerRef = useRef<number | null>(null);
  const s4NoticeTimerRef = useRef<number | null>(null);
  const s4TokenRef = useRef<number>(0);
  const s4CuesRef = useRef<S4Cue[]>([]);
  const s4CapsShownRef = useRef<string>("");
  const fsExitTimerRef = useRef<number | null>(null);
  const receivedRealProgressRef = useRef(false);
  const openTimestampRef = useRef<number>(Date.now());
  const lastReportedRef = useRef<number>(0);
  const lastProgressReportAtRef = useRef<number>(0);
  const itemRef = useRef<CatalogItem | null>(item);
  itemRef.current = item;

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fsExitVisible, setFsExitVisible] = useState(false);
  const [isVideoPaused, setIsVideoPaused] = useState(false);
  const [isLandscape, setIsLandscape] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia?.("(orientation: landscape)").matches ?? true
      : true
  );
  const [videoFitMode, setVideoFitMode] = useState<"cover" | "fill" | "contain">("cover");
  const [videoFitCustom, setVideoFitCustom] = useState(false);
  const [frameLoaded, setFrameLoaded] = useState(false);
  const [episodesOpen, setEpisodesOpen] = useState(false);
  const [drawerSeason, setDrawerSeason] = useState(season);
  const [cjImdbId, setCjImdbId] = useState<string>("");
  const [cjImdbResolved, setCjImdbResolved] = useState<boolean>(false);
  const [cjLoading, setCjLoading] = useState<boolean>(false);
  const [cjError, setCjError] = useState<string | null>(null);
  const [cjSubStatus, setCjSubStatus] = useState<string>("");
  const [cjSubOptions, setCjSubOptions] = useState<CinejoySubCandidate[]>([]);
  const [cjSubLangResolved, setCjSubLangResolved] = useState<string>("ar");
  const [cjSubIdx, setCjSubIdx] = useState<number>(0);
  const [cjQualityLevels, setCjQualityLevels] = useState<{ index: number; height: number; label: string }[]>([]);
  const [cjSelectedQuality, setCjSelectedQuality] = useState<number>(() => {
    try {
      const saved = window.localStorage.getItem("tv_badr_quality_v1");
      if (saved === null) return -1;
      const n = Number(saved);
      return Number.isFinite(n) && n >= -1 ? n : -1;
    } catch {
      return -1;
    }
  });
  const cjSelectedQualityRef = useRef<number>(cjSelectedQuality);
  cjSelectedQualityRef.current = cjSelectedQuality;
  const [preferredQuality, setPreferredQuality] = useState<string>(() => {
    try {
      const saved = window.localStorage.getItem("tv_badr_quality_pref_v1");
      return saved || "auto";
    } catch {
      return "auto";
    }
  });
  const [s4Server, setS4Server] = useState<S4Server>("c");
  const [s4SubState, setS4SubState] = useState<S4SubState>("loading");
  const [s4Notice, setS4Notice] = useState<string>("");
  const [s4CapsText, setS4CapsText] = useState<string>("");
  const [s4Loading, setS4Loading] = useState<boolean>(false);

  const counts = useMemo(() => (item ? tvEpisodeCounts(item) : []), [item]);
  const isTv = item?.type === "tv";
  const safeDrawerSeason = Math.max(1, Math.min(drawerSeason, counts.length || 1));
  const drawerEpCount = isTv ? counts[safeDrawerSeason - 1] || 1 : 0;

  const isCinejoy = activeProvider === "p3";
  const isSource4 = activeProvider === "p4";
  const hasForcedArabicOverlay = activeProvider === "p2" || activeProvider === "p4";
  const isSource4Direct = isSource4 && s4Server === "v" && s4DirectAllowed();
  const cjStreamUrl =
    item && cjImdbId
      ? buildVedgeUrl(cjImdbId, isTv ? "tv" : "movie", isTv ? season : "", isTv ? episode : "")
      : "";

  // Always request Arabic subtitles automatically where supported
  const playerUrl =
    item && !isCinejoy && !isSource4Direct
      ? buildPlayerUrl(
          item.id,
          isTv ? season : "",
          isTv ? episode : "",
          activeProvider,
          activeServer,
          "ar",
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

  // Reset progress tracking whenever the selected title/episode changes
  const titleKey = item ? `${item.type}:${item.id}:${season}:${episode}` : "";
  const prevTitleKeyRef = useRef<string>("");
  useEffect(() => {
    receivedRealProgressRef.current = false;
    openTimestampRef.current = Date.now();
    lastReportedRef.current = 0;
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

  // Elapsed-time fallback progress update every 30s only for iframe embeds (Source 1 reports real timeupdate)
  useEffect(() => {
    if (!item || !onProgressUpdate || isCinejoy) return;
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
      if (estimate - lastReportedRef.current >= 0.02) {
        lastReportedRef.current = estimate;
        onProgressUpdate(item, estimate, season, episode);
      }
    }, 30000);

    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [titleKey, isCinejoy]);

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
        userPickedSubRef.current = false;
        cjLoadedByIdxRef.current.clear();
        cjCurrentStatsRef.current = null;
        cjOptionsRef.current = [];
        cjSubIdxRef.current = 0;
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

  const currentItemId = item?.id ?? "";
  const currentItemType = item?.type ?? "";

  // Mount / destroy Source 1 (Cinejoy/vedge) HLS player — tuned for instant start & zero fullscreen stalls
  useEffect(() => {
    if (!currentItemId || !isCinejoy) {
      destroyCinejoyPlayer(true);
      setCjError(null);
      setCjLoading(false);
      setIsVideoPaused(false);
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
    setIsVideoPaused(false);

    let failed = false;
    let disposed = false;
    let networkRetries = 0;
    let mediaRecoverCount = 0;
    let stallTimer: number | null = null;
    let lastStallTime = -1;
    let stallRecoveries = 0;

    setCjQualityLevels([]);

    const clearStallTimer = () => {
      if (stallTimer !== null) {
        window.clearTimeout(stallTimer);
        stallTimer = null;
      }
    };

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
      clearStallTimer();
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
      clearStallTimer();
      ensureActiveSubShowing();
    };
    const onPlaying = () => {
      clearLoading();
      clearStallTimer();
      stallRecoveries = 0;
      setIsVideoPaused(false);
      ensureActiveSubShowing();
    };
    const onCanPlay = () => {
      clearLoading();
      clearStallTimer();
    };
    const onWaiting = () => {
      if (disposed || failed || video.paused || video.ended) return;
      lastStallTime = video.currentTime;
      clearStallTimer();
      stallTimer = window.setTimeout(() => {
        if (disposed || failed || video.paused || video.ended) return;
        if (Math.abs(video.currentTime - lastStallTime) > 0.25) return;
        stallRecoveries += 1;
        const hls = hlsRef.current;
        if (hls) {
          // Drop one quality level automatically in Auto mode when buffering stalls
          if (cjSelectedQualityRef.current === -1 && hls.currentLevel > 0) {
            const lower = Math.max(0, hls.currentLevel - 1);
            hls.nextLevel = lower;
            hls.autoLevelCapping = lower;
          }
          try {
            hls.startLoad(Math.max(0, video.currentTime));
          } catch {
            // ignore
          }
        }
        try {
          if (stallRecoveries <= 2 && video.readyState >= 1) {
            video.currentTime = video.currentTime + 0.15;
          }
        } catch {
          // ignore
        }
        tryPlay();
      }, 4500);
    };
    const onPause = () => {
      clearStallTimer();
      setIsVideoPaused(true);
    };
    const onEnded = () => {
      clearStallTimer();
      setIsVideoPaused(true);
    };
    const onVideoError = () => fail("erreur vidéo");
    const onNativeMetadata = () => {
      clearLoading();
      ensureActiveSubShowing();
    };

    video.addEventListener("loadeddata", onLoadedData);
    video.addEventListener("canplay", onCanPlay);
    video.addEventListener("playing", onPlaying);
    video.addEventListener("waiting", onWaiting);
    video.addEventListener("pause", onPause);
    video.addEventListener("ended", onEnded);
    video.addEventListener("error", onVideoError);

    if (Hls.isSupported()) {
      try {
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          startLevel: 0,
          abrEwmaDefaultEstimate: 900_000,
          abrBandWidthFactor: 0.75,
          abrBandWidthUpFactor: 0.5,
          capLevelToPlayerSize: false,
          startFragPrefetch: true,
          progressive: true,
          maxBufferLength: 18,
          maxMaxBufferLength: 32,
          maxBufferSize: 32 * 1000 * 1000,
          maxBufferHole: 0.6,
          highBufferWatchdogPeriod: 1.5,
          nudgeOffset: 0.2,
          nudgeMaxRetry: 10,
          backBufferLength: 12,
          manifestLoadingTimeOut: 6000,
          manifestLoadingMaxRetry: 3,
          manifestLoadingRetryDelay: 200,
          levelLoadingTimeOut: 6000,
          levelLoadingMaxRetry: 3,
          levelLoadingRetryDelay: 200,
          fragLoadingTimeOut: 10000,
          fragLoadingMaxRetry: 5,
          fragLoadingRetryDelay: 250,
          fragLoadingMaxRetryTimeout: 4000,
        });
        hlsRef.current = hls;
        hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
          const parsedLevels = (data?.levels ?? [])
            .map((lvl, index) => {
              const h = lvl.height || 0;
              const label =
                h >= 900 ? "1080p" : h >= 650 ? "720p" : h >= 420 ? "480p" : h > 0 ? "360p" : `${index + 1}`;
              return { index, height: h, label };
            })
            .sort((a, b) => a.height - b.height);
          setCjQualityLevels(parsedLevels);

          // Apply saved quality cap (default: auto capped to <= 720p on mobile portrait/small screens to prevent stops)
          const savedQ = cjSelectedQualityRef.current;
          if (savedQ >= 0 && savedQ < (data?.levels?.length ?? 0)) {
            hls.currentLevel = savedQ;
            hls.nextLevel = savedQ;
            hls.autoLevelCapping = savedQ;
          } else {
            const isSmallScreen = Math.min(window.innerWidth, window.innerHeight) < 768;
            if (isSmallScreen && parsedLevels.length > 1) {
              const cap720 = parsedLevels.find((l) => l.height >= 480 && l.height <= 800);
              hls.autoLevelCapping = cap720 ? cap720.index : Math.min(1, parsedLevels.length - 1);
            } else {
              hls.autoLevelCapping = -1;
            }
          }

          clearLoading();
          tryPlay();
          window.setTimeout(ensureActiveSubShowing, 150);
        });
        hls.on(Hls.Events.ERROR, (_evt, data) => {
          if (!data || !data.fatal) return;
          const code = data.response?.code;
          if (code === 404) {
            fail("indisponible");
            return;
          }
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR && networkRetries < 3) {
            networkRetries += 1;
            try {
              hls.startLoad(Math.max(0, video.currentTime));
              return;
            } catch {
              // fall through
            }
          }
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            try {
              if (mediaRecoverCount === 0) {
                mediaRecoverCount += 1;
                hls.recoverMediaError();
                return;
              }
              if (mediaRecoverCount === 1) {
                mediaRecoverCount += 1;
                hls.swapAudioCodec();
                hls.recoverMediaError();
                return;
              }
            } catch {
              // fall through to fail
            }
          }
          fail(data.details === "manifestLoadError" ? "indisponible" : "erreur de lecture");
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
    }, 14000);

    return () => {
      disposed = true;
      clearStallTimer();
      video.removeEventListener("loadeddata", onLoadedData);
      video.removeEventListener("canplay", onCanPlay);
      video.removeEventListener("playing", onPlaying);
      video.removeEventListener("waiting", onWaiting);
      video.removeEventListener("pause", onPause);
      video.removeEventListener("ended", onEnded);
      video.removeEventListener("error", onVideoError);
      video.removeEventListener("loadedmetadata", onNativeMetadata);
      destroyCinejoyPlayer(false);
    };
  }, [
    currentItemId,
    currentItemType,
    isCinejoy,
    cjImdbResolved,
    cjStreamUrl,
    season,
    episode,
    destroyCinejoyPlayer,
    ensureActiveSubShowing,
  ]);

  // Attach a VTT subtitle string cleanly onto Source 1 <video> with forced cue redraw
  const attachCinejoyTrack = useCallback(
    (vtt: string, lang: string, choiceIdx = 0, forceRefresh = false): boolean => {
      const video = videoRef.current;
      if (!video) return false;

      const prevUrl = cjSubUrlRef.current;
      const prevTrack = cjSubTrackRef.current;

      // Disable and remove every previous <track> so stale cues never linger on switch
      if (prevTrack) {
        try {
          prevTrack.track.mode = "disabled";
        } catch {
          // ignore
        }
        try {
          prevTrack.parentNode?.removeChild(prevTrack);
        } catch {
          // ignore
        }
        cjSubTrackRef.current = null;
      }
      video.querySelectorAll("track").forEach((t) => {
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

      let blobUrl = "";
      try {
        blobUrl = URL.createObjectURL(
          new Blob([vtt], { type: "text/vtt;charset=utf-8" })
        );
      } catch {
        return false;
      }
      cjSubUrlRef.current = blobUrl;

      const baseLabel = CJ_SUB_LABELS[lang] || lang.toUpperCase();
      const track = document.createElement("track");
      track.kind = "subtitles";
      // Unique label per choice forces browsers to treat it as a fresh track instead of reusing cache
      track.label = `${baseLabel} #${choiceIdx + 1}`;
      track.srclang = lang;
      track.src = blobUrl;
      track.default = true;
      video.appendChild(track);
      cjSubTrackRef.current = track;

      const activateFresh = () => {
        if (cjSubTrackRef.current !== track || !track.parentNode) return;
        try {
          for (let i = 0; i < video.textTracks.length; i++) {
            const tt = video.textTracks[i];
            if (tt !== track.track) tt.mode = "disabled";
          }
          if (forceRefresh) {
            track.track.mode = "hidden";
          }
          track.track.mode = "showing";
        } catch {
          // ignore
        }
      };

      track.addEventListener("load", activateFresh);
      activateFresh();
      window.setTimeout(activateFresh, 60);
      window.setTimeout(activateFresh, 260);

      // Revoke the previous blob URL after the browser finishes attaching the new track
      if (prevUrl && prevUrl !== blobUrl) {
        window.setTimeout(() => {
          try {
            URL.revokeObjectURL(prevUrl);
          } catch {
            // ignore
          }
        }, 400);
      }
      return true;
    },
    []
  );

  // Pick the best loaded Arabic track using video duration when available
  const pickBestLoadedSub = useCallback(
    (
      loadedMap: Map<number, { vtt: string; stats: SubtitleTimingStats }>,
      durationSec: number
    ): { idx: number; entry: { vtt: string; stats: SubtitleTimingStats }; score: number } | null => {
      let best: { idx: number; entry: { vtt: string; stats: SubtitleTimingStats }; score: number } | null = null;
      const entries = [...loadedMap.entries()].sort((a, b) => a[0] - b[0]);
      for (const [idx, entry] of entries) {
        if (entry.stats.arabicChars < 20 || entry.stats.cueCount < 5) continue;
        const baseOrderBonus = Math.max(0, 6 - idx * 0.5);
        const timingScore = scoreTimingAgainstDuration(entry.stats, durationSec) + baseOrderBonus;
        if (!best || timingScore > best.score) {
          best = { idx, entry, score: timingScore };
        }
      }
      return best;
    },
    []
  );

  const alignSubWithVideoDuration = useCallback(() => {
    if (userPickedSubRef.current) return;
    const video = videoRef.current;
    if (!video || !Number.isFinite(video.duration) || video.duration < 60) return;
    const loadedMap = cjLoadedByIdxRef.current;
    if (loadedMap.size < 2) return;
    const total = cjOptionsRef.current.length;
    if (total === 0) return;

    const currentStats = cjCurrentStatsRef.current;
    const currentScore = currentStats
      ? scoreTimingAgainstDuration(currentStats, video.duration)
      : -1000;

    const best = pickBestLoadedSub(loadedMap, video.duration);
    if (!best || best.idx === cjSubIdxRef.current) return;

    const bestRawScore = scoreTimingAgainstDuration(best.entry.stats, video.duration);
    // Swap automatically only when the current track clearly mismatches duration (or is far worse)
    if (currentScore < 0 && bestRawScore > currentScore + 15) {
      if (attachCinejoyTrack(best.entry.vtt, "ar", best.idx, true)) {
        cjSubIdxRef.current = best.idx;
        cjCurrentStatsRef.current = best.entry.stats;
        setCjSubIdx(best.idx);
        const durTag = formatShortDuration(best.entry.stats.dialogueLastSec);
        setCjSubStatus(`AR ${best.idx + 1}/${total}${durTag ? ` · ${durTag}` : ""} ✓`);
      }
    }
  }, [attachCinejoyTrack, pickBestLoadedSub]);

  // Re-check subtitle timing once HLS reports the real episode duration (zero delay to stream start)
  useEffect(() => {
    if (!isCinejoy || !isTv) return;
    const video = videoRef.current;
    if (!video) return;
    const onDurationReady = () => alignSubWithVideoDuration();
    video.addEventListener("loadedmetadata", onDurationReady);
    video.addEventListener("durationchange", onDurationReady);
    return () => {
      video.removeEventListener("loadedmetadata", onDurationReady);
      video.removeEventListener("durationchange", onDurationReady);
    };
  }, [isCinejoy, isTv, alignSubWithVideoDuration]);

  // Load distinct Arabic subtitle choices from Source 1 (strictly keyed on media identity — never parent re-renders!)
  const itemId = item?.id ?? "";
  const itemType = item?.type ?? "movie";
  useEffect(() => {
    if (!item || !isCinejoy || cjError) {
      return;
    }
    const token = ++cjSubTokenRef.current;
    userPickedSubRef.current = false;
    cjLoadedByIdxRef.current.clear();
    cjCurrentStatsRef.current = null;
    cjOptionsRef.current = [];
    cjSubIdxRef.current = 0;

    const cachedReady = getCachedBestArabic(item, season, episode);
    let preAttached = false;
    if (cachedReady) {
      const totalCached = cachedReady.options.length;
      cjOptionsRef.current = cachedReady.options;
      cjLoadedByIdxRef.current.set(cachedReady.idx, {
        vtt: cachedReady.vtt,
        stats: cachedReady.stats,
      });
      setCjSubOptions(cachedReady.options);
      setCjSubLangResolved("ar");
      if (attachCinejoyTrack(cachedReady.vtt, "ar", cachedReady.idx, false)) {
        preAttached = true;
        cjSubIdxRef.current = cachedReady.idx;
        cjCurrentStatsRef.current = cachedReady.stats;
        setCjSubIdx(cachedReady.idx);
        const durTag = formatShortDuration(cachedReady.stats.dialogueLastSec);
        setCjSubStatus(`AR ${cachedReady.idx + 1}/${totalCached}${durTag ? ` · ${durTag}` : ""} ✓`);
      }
    }

    if (!preAttached) {
      setCjSubStatus(t.player.subsLoading);
      setCjSubOptions([]);
      setCjSubIdx(0);
    }
    let disposed = false;

    const isCancelled = () => disposed || token !== cjSubTokenRef.current;

    // If a cached track already attached instantly on a movie, no extra network wait needed
    if (preAttached && item.type === "movie") {
      return () => {
        disposed = true;
      };
    }

    // Delay uncached subtitle probing slightly so the HLS first segment gets 100% network priority
    const subStartTimer = window.setTimeout(() => {
      if (isCancelled()) return;
      getCinejoySubOptions(item, season, episode, "ar")
        .then(async (group) => {
          if (isCancelled()) return;
          if (!group || group.options.length === 0) {
            if (!preAttached) {
              clearCinejoyTrack();
              setCjSubStatus(t.player.subsUnavailable);
            }
            return;
          }
          const total = group.options.length;
          cjOptionsRef.current = group.options;
          setCjSubOptions(group.options);
          setCjSubLangResolved("ar");

          const loadedMap = cjLoadedByIdxRef.current;
          let attachedAny = preAttached;

          // Probe only top 2 candidates in parallel so subtitles never choke video bandwidth or CPU
          const batchSize = Math.min(2, total);
          const batchPromises = group.options.slice(0, batchSize).map((cand, idx) =>
            loadCinejoySubtitleWithStats(cand, isCancelled).then((res) => {
              if (isCancelled() || !res) return null;
              if (res.stats.arabicChars < 20) return null;
              loadedMap.set(idx, res);

              // Attach the very first valid Arabic track immediately for instant subtitle display
              if (!attachedAny && !userPickedSubRef.current && res.stats.cueCount >= 5) {
                const videoDur = videoRef.current?.duration ?? 0;
                const quickScore = scoreTimingAgainstDuration(res.stats, videoDur);
                if (quickScore >= -25 || idx === 0) {
                  if (attachCinejoyTrack(res.vtt, "ar", idx, false)) {
                    attachedAny = true;
                    cjSubIdxRef.current = idx;
                    cjCurrentStatsRef.current = res.stats;
                    setCjSubIdx(idx);
                    const durTag = formatShortDuration(res.stats.dialogueLastSec);
                    setCjSubStatus(`AR ${idx + 1}/${total}${durTag ? ` · ${durTag}` : ""} ✓`);
                  }
                }
              }
              return { idx, res };
            })
          );

        await Promise.allSettled(batchPromises);
        if (isCancelled() || userPickedSubRef.current) return;

        // If we got valid Arabic tracks and know the real video duration, lock onto the best duration-matched one
        const videoDur = videoRef.current?.duration ?? 0;
        const best = pickBestLoadedSub(loadedMap, videoDur);
        if (best) {
          const currentStats = cjCurrentStatsRef.current;
          const currentScore = currentStats
            ? scoreTimingAgainstDuration(currentStats, videoDur)
            : -1000;
          const bestScore = scoreTimingAgainstDuration(best.entry.stats, videoDur);
          if (!attachedAny || (videoDur >= 60 && best.idx !== cjSubIdxRef.current && bestScore > currentScore + 10)) {
            if (attachCinejoyTrack(best.entry.vtt, "ar", best.idx, attachedAny)) {
              attachedAny = true;
              cjSubIdxRef.current = best.idx;
              cjCurrentStatsRef.current = best.entry.stats;
              setCjSubIdx(best.idx);
              const durTag = formatShortDuration(best.entry.stats.dialogueLastSec);
              setCjSubStatus(`AR ${best.idx + 1}/${total}${durTag ? ` · ${durTag}` : ""} ✓`);
            }
          }
          if (attachedAny) return;
        }

        // Fallback: sequentially scan any remaining candidates beyond the initial parallel batch
        let fallbackIdx = -1;
        let fallbackEntry: { vtt: string; stats: SubtitleTimingStats } | null = null;
        for (const [idx, entry] of loadedMap.entries()) {
          if (entry.stats.arabicChars >= 20 && entry.stats.cueCount > 0) {
            fallbackIdx = idx;
            fallbackEntry = entry;
            break;
          }
        }
        if (!attachedAny) {
          for (let i = batchSize; i < total; i++) {
            if (isCancelled() || userPickedSubRef.current) return;
            const res = await loadCinejoySubtitleWithStats(group.options[i], isCancelled);
            if (isCancelled() || !res || res.stats.arabicChars < 20) continue;
            loadedMap.set(i, res);
            if (res.stats.cueCount >= 5) {
              if (attachCinejoyTrack(res.vtt, "ar", i, false)) {
                cjSubIdxRef.current = i;
                cjCurrentStatsRef.current = res.stats;
                setCjSubIdx(i);
                const durTag = formatShortDuration(res.stats.dialogueLastSec);
                setCjSubStatus(`AR ${i + 1}/${total}${durTag ? ` · ${durTag}` : ""} ✓`);
                return;
              }
            } else if (!fallbackEntry) {
              fallbackIdx = i;
              fallbackEntry = res;
            }
          }
        }
        if (fallbackEntry && fallbackIdx !== -1 && attachCinejoyTrack(fallbackEntry.vtt, "ar", fallbackIdx, false)) {
          cjSubIdxRef.current = fallbackIdx;
          cjCurrentStatsRef.current = fallbackEntry.stats;
          setCjSubIdx(fallbackIdx);
          setCjSubStatus(`AR ${fallbackIdx + 1}/${total} ✓`);
          return;
        }
        clearCinejoyTrack();
        setCjSubStatus(t.player.subsUnavailable);
      })
      .catch(() => {
        if (isCancelled() || userPickedSubRef.current) return;
        setCjSubStatus(t.player.subsUnavailable);
      });
    }, 350);

    return () => {
      disposed = true;
      window.clearTimeout(subStartTimer);
    };
    // Intentionally depend on stable media primitives so App progress ticks never reset user subtitle choice
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemId, itemType, isCinejoy, cjError, season, episode, clearCinejoyTrack, attachCinejoyTrack, pickBestLoadedSub]);

  // Switch between provider subtitle choices (AR 1, AR 2, AR 3...) instantaneously and lock the user's pick
  const handleSelectSubOption = useCallback(
    async (nextIdx: number) => {
      const cand = cjSubOptions[nextIdx];
      if (!cand) return;
      userPickedSubRef.current = true;
      const token = ++cjSubTokenRef.current;
      const lang = cjSubLangResolved;
      const total = cjSubOptions.length;
      cjSubIdxRef.current = nextIdx;
      setCjSubIdx(nextIdx);

      // Instant zero-latency swap if already in session map
      const preloaded = cjLoadedByIdxRef.current.get(nextIdx);
      if (preloaded && attachCinejoyTrack(preloaded.vtt, lang, nextIdx, true)) {
        cjCurrentStatsRef.current = preloaded.stats;
        const durTag = formatShortDuration(preloaded.stats.dialogueLastSec);
        setCjSubStatus(`${lang.toUpperCase()} ${nextIdx + 1}/${total}${durTag ? ` · ${durTag}` : ""} ✓`);
        return;
      }

      setCjSubStatus(`${t.player.subsChoiceLoading} ${lang.toUpperCase()} ${nextIdx + 1}/${total}…`);
      const isCancelled = () => token !== cjSubTokenRef.current;
      const loaded = await loadCinejoySubtitleWithStats(cand, isCancelled);
      if (isCancelled()) return;
      if (loaded && attachCinejoyTrack(loaded.vtt, lang, nextIdx, true)) {
        cjLoadedByIdxRef.current.set(nextIdx, loaded);
        cjCurrentStatsRef.current = loaded.stats;
        const durTag = formatShortDuration(loaded.stats.dialogueLastSec);
        setCjSubStatus(`${lang.toUpperCase()} ${nextIdx + 1}/${total}${durTag ? ` · ${durTag}` : ""} ✓`);
      } else {
        setCjSubStatus(`${lang.toUpperCase()} ${nextIdx + 1} ${t.player.subsChoiceUnavailable}`);
      }
    },
    [cjSubOptions, cjSubLangResolved, attachCinejoyTrack, t.player.subsChoiceLoading, t.player.subsChoiceUnavailable]
  );

  const showS4Notice = useCallback((txt: string, ms = 4500) => {
    if (s4NoticeTimerRef.current !== null) {
      window.clearTimeout(s4NoticeTimerRef.current);
      s4NoticeTimerRef.current = null;
    }
    setS4Notice(txt);
    if (txt) {
      s4NoticeTimerRef.current = window.setTimeout(() => {
        s4NoticeTimerRef.current = null;
        setS4Notice("");
      }, ms);
    }
  }, []);

  const destroySource4Player = useCallback((clearNotice = true) => {
    s4TokenRef.current += 1;
    if (s4LoadTimerRef.current !== null) {
      window.clearTimeout(s4LoadTimerRef.current);
      s4LoadTimerRef.current = null;
    }
    if (clearNotice) {
      if (s4NoticeTimerRef.current !== null) {
        window.clearTimeout(s4NoticeTimerRef.current);
        s4NoticeTimerRef.current = null;
      }
      setS4Notice("");
    }
    if (s4HlsRef.current) {
      try {
        s4HlsRef.current.destroy();
      } catch {
        // ignore
      }
      s4HlsRef.current = null;
    }
    const v = s4VideoRef.current;
    if (v) {
      try {
        v.pause();
        v.removeAttribute("src");
        v.load();
      } catch {
        // ignore
      }
    }
    s4CuesRef.current = [];
    s4CapsShownRef.current = "";
    setS4CapsText((prev) => (prev ? "" : prev));
    setS4Loading((prev) => (prev ? false : prev));
    setS4SubState("loading");
  }, []);

  // Keep spinner off fast so embeds paint immediately with zero visual or GPU delay
  useEffect(() => {
    if (isCinejoy || isSource4Direct || !iframeKey) return;
    setFrameLoaded(false);
    const spinnerTimer = window.setTimeout(() => setFrameLoaded(true), 120);
    return () => window.clearTimeout(spinnerTimer);
  }, [isCinejoy, isSource4Direct, iframeKey]);

  // Mount forced Arabic RTL overlay for Source 2 (p2) and Source 3 (p4), plus Lecteur 1 direct HLS on localhost
  useEffect(() => {
    if (!hasForcedArabicOverlay || !item) {
      destroySource4Player(true);
      return;
    }

    const useEmbed = !isSource4 || s4Server === "c" || !s4DirectAllowed();
    if (isSource4 && useEmbed && s4Server !== "c") {
      setS4Server("c");
      return;
    }

    destroySource4Player(false);
    const token = s4TokenRef.current;
    setS4SubState("loading");

    const updateCapsAt = (time: number) => {
      const nextText = getSource4CaptionText(s4CuesRef.current, time);
      if (nextText !== s4CapsShownRef.current) {
        s4CapsShownRef.current = nextText;
        setS4CapsText(nextText);
      }
    };

    // Fetch forced Arabic subtitles in parallel for BOTH Lecteur 1 and Lecteur 2
    fetchSource4ArabicCues(item, season, episode)
      .then((cues) => {
        if (token !== s4TokenRef.current) return;
        s4CuesRef.current = cues;
        if (s4VideoRef.current) updateCapsAt(s4VideoRef.current.currentTime);
        setS4SubState("ok");
      })
      .catch(() => {
        if (token !== s4TokenRef.current) return;
        s4CuesRef.current = [];
        s4CapsShownRef.current = "";
        setS4CapsText("");
        setS4SubState("none");
      });

    if (useEmbed) {
      const onS4Message = (ev: MessageEvent) => {
        if (ev.origin !== S4_EMBED_ORIGIN || !ev.data) return;
        let d: unknown = ev.data;
        if (typeof d === "string") {
          try {
            d = JSON.parse(d);
          } catch {
            return;
          }
        }
        if (!d || typeof d !== "object") return;
        const msg = d as { type?: unknown; currentTime?: unknown };
        if (msg.type !== "cinesrc:timeupdate") return;
        if (token !== s4TokenRef.current) return;
        updateCapsAt(Number(msg.currentTime));
      };
      window.addEventListener("message", onS4Message);
      return () => {
        window.removeEventListener("message", onS4Message);
        destroySource4Player(false);
      };
    }

    // Lecteur 1 (localhost only): resolve HLS stream fast and play in local <video> + hls.js
    const abortCtrl = new AbortController();
    const resolveTimer = window.setTimeout(() => abortCtrl.abort(), 3000);
    let stallTimer: number | null = null;
    let activeVideo: HTMLVideoElement | null = null;
    let activeOnWaiting: (() => void) | null = null;
    let activeOnProgressClear: (() => void) | null = null;
    let failed = false;
    setS4Loading(true);

    const fallbackToEmbed = () => {
      if (failed || token !== s4TokenRef.current) return;
      failed = true;
      window.clearTimeout(resolveTimer);
      if (stallTimer !== null) {
        window.clearTimeout(stallTimer);
        stallTimer = null;
      }
      if (s4LoadTimerRef.current !== null) {
        window.clearTimeout(s4LoadTimerRef.current);
        s4LoadTimerRef.current = null;
      }
      setS4Loading(false);
      setS4Server("c");
      showS4Notice("Lecteur 1 indisponible — Lecteur 2 activé", 4500);
    };

    const contentUrl = buildSource4ContentUrl(
      item.id,
      item.type === "tv" ? season : "",
      item.type === "tv" ? episode : ""
    );

    fetch(contentUrl, { cache: "default", signal: abortCtrl.signal })
      .then((r) => {
        window.clearTimeout(resolveTimer);
        if (!r.ok) throw new Error(`resolve ${r.status}`);
        return r.json() as Promise<{ url?: string }>;
      })
      .then((j) => {
        if (token !== s4TokenRef.current || failed) return;
        const streamUrl = j?.url;
        if (!streamUrl) throw new Error("no stream");
        const video = s4VideoRef.current;
        if (!video) throw new Error("no video");

        const clearLoading = () => {
          if (s4LoadTimerRef.current !== null) {
            window.clearTimeout(s4LoadTimerRef.current);
            s4LoadTimerRef.current = null;
          }
          if (token === s4TokenRef.current) setS4Loading(false);
        };
        const tryPlay = () => {
          try {
            const p = video.play();
            if (p && typeof p.catch === "function") p.catch(() => {});
          } catch {
            // ignore autoplay block
          }
        };

        const onWaiting = () => {
          if (stallTimer !== null) window.clearTimeout(stallTimer);
          stallTimer = window.setTimeout(() => {
            if (token !== s4TokenRef.current || failed || video.paused) return;
            const hls = s4HlsRef.current;
            if (hls) {
              if (hls.currentLevel > 0) hls.currentLevel = hls.currentLevel - 1;
              try {
                hls.startLoad(video.currentTime);
              } catch {
                // ignore
              }
            }
            try {
              if (Number.isFinite(video.currentTime)) video.currentTime += 0.15;
            } catch {
              // ignore
            }
            tryPlay();
          }, 4000);
        };
        const onProgressClear = () => {
          if (stallTimer !== null) {
            window.clearTimeout(stallTimer);
            stallTimer = null;
          }
        };

        activeVideo = video;
        activeOnWaiting = onWaiting;
        activeOnProgressClear = onProgressClear;
        video.addEventListener("loadeddata", clearLoading, { once: true });
        video.addEventListener("playing", clearLoading, { once: true });
        video.addEventListener("playing", onProgressClear);
        video.addEventListener("waiting", onWaiting);
        video.addEventListener("error", fallbackToEmbed, { once: true });

        if (Hls.isSupported()) {
          const isSmallScreen =
            Math.min(window.innerWidth || 1280, window.innerHeight || 720) < 768;
          const hls = new Hls({
            enableWorker: true,
            startLevel: 0,
            startFragPrefetch: true,
            abrEwmaDefaultEstimate: 900_000,
            abrBandWidthFactor: 0.75,
            abrBandWidthUpFactor: 0.5,
            capLevelToPlayerSize: false,
            maxBufferLength: 10,
            maxMaxBufferLength: 20,
            maxBufferSize: 20 * 1000 * 1000,
            backBufferLength: 10,
            maxBufferHole: 0.6,
            nudgeOffset: 0.2,
            nudgeMaxRetry: 8,
            manifestLoadingTimeOut: 4500,
            levelLoadingTimeOut: 4500,
            fragLoadingTimeOut: 6000,
          });
          s4HlsRef.current = hls;
          hls.on(Hls.Events.MANIFEST_PARSED, () => {
            if (isSmallScreen && hls.levels.length > 1) {
              let capIdx = -1;
              for (let i = 0; i < hls.levels.length; i++) {
                if ((hls.levels[i].height || 0) <= 720) capIdx = i;
              }
              if (capIdx >= 0) hls.autoLevelCapping = capIdx;
            }
            clearLoading();
            tryPlay();
          });
          hls.on(Hls.Events.ERROR, (_evt, data) => {
            if (!data || !data.fatal) return;
            if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !data.response) {
              try {
                hls.recoverMediaError();
                return;
              } catch {
                // fall through
              }
            }
            fallbackToEmbed();
          });
          hls.loadSource(streamUrl);
          hls.attachMedia(video);
        } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
          video.src = streamUrl;
          video.addEventListener("loadedmetadata", clearLoading, { once: true });
          tryPlay();
        } else {
          fallbackToEmbed();
          return;
        }

        s4LoadTimerRef.current = window.setTimeout(() => {
          if (token !== s4TokenRef.current || failed) return;
          if (video.readyState < 2) fallbackToEmbed();
        }, 5500);
      })
      .catch(() => {
        window.clearTimeout(resolveTimer);
        if (abortCtrl.signal.aborted && failed) return;
        fallbackToEmbed();
      });

    return () => {
      window.clearTimeout(resolveTimer);
      if (stallTimer !== null) window.clearTimeout(stallTimer);
      if (activeVideo) {
        if (activeOnProgressClear) {
          activeVideo.removeEventListener("playing", activeOnProgressClear);
        }
        if (activeOnWaiting) {
          activeVideo.removeEventListener("waiting", activeOnWaiting);
        }
      }
      abortCtrl.abort();
      destroySource4Player(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasForcedArabicOverlay, isSource4, item?.id, item?.type, season, episode, s4Server]);

  // Listen for iframe playback confirmation and throttled watch progress postMessages
  useEffect(() => {
    if (!item) return;

    const onMessage = (ev: MessageEvent) => {
      if (!isHostAllowedForMessage(ev.origin)) return;
      const raw = ev.data;
      if (!raw || (typeof raw !== "object" && typeof raw !== "string")) return;

      // Avoid heavy JSON parsing/progress writes on every 250ms timeupdate tick
      const now = Date.now();
      const shouldCheckProgress =
        !receivedRealProgressRef.current || now - lastProgressReportAtRef.current >= 8000;

      if (shouldCheckProgress && onProgressUpdate) {
        const ratio = extractProgressRatio(raw);
        if (ratio !== null) {
          receivedRealProgressRef.current = true;
          setFrameLoaded(true);
          if (Math.abs(ratio - lastReportedRef.current) >= 0.02) {
            lastReportedRef.current = ratio;
            lastProgressReportAtRef.current = now;
            onProgressUpdate(item, ratio, season, episode);
          }
          return;
        }
      }

      if (!frameLoaded) {
        const text = extractMessageEventText(raw);
        if (
          text.includes('"event":"play"') ||
          text.includes('"event":"playing"') ||
          text.includes('"event":"timeupdate"') ||
          text.includes('"event":"loadeddata"') ||
          text.includes('"event":"canplay"') ||
          text.includes('"event":"durationchange"')
        ) {
          setFrameLoaded(true);
        }
      }
    };

    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("message", onMessage);
    };
  }, [item, season, episode, onProgressUpdate, frameLoaded]);

  useEffect(() => {
    let lastRedirectAt = 0;
    const onFsChange = () => {
      const fsEl = getFsElement();
      // If fullscreen targets the bare <video> element (native button, shortcut, or extension),
      // sibling watermarks are hidden behind the Top Layer. Immediately swap fullscreen to the overlay.
      const nativeVid = videoRef.current ?? s4VideoRef.current;
      if (fsEl && nativeVid && fsEl === nativeVid && overlayRef.current) {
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

  // Keep orientation synced for smart fullscreen fit (landscape=cover, portrait=contain)
  useEffect(() => {
    const mq = window.matchMedia?.("(orientation: landscape)");
    if (!mq) return;
    const onChange = (e: MediaQueryListEvent) => setIsLandscape(e.matches);
    setIsLandscape(mq.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);

  // Show exit/format controls reliably on pause, mouse move, touch, tap, or key press (capture phase so native <video> controls can't swallow events)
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
      if (isVideoPaused) return;
      fsExitTimerRef.current = window.setTimeout(() => {
        setFsExitVisible(false);
        fsExitTimerRef.current = null;
      }, 4000);
    };

    scheduleHide();

    const onActivity = () => scheduleHide();
    const events: (keyof DocumentEventMap)[] = [
      "mousemove",
      "pointermove",
      "pointerdown",
      "mousedown",
      "touchstart",
      "touchmove",
      "click",
      "keydown",
    ];
    events.forEach((evt) =>
      document.addEventListener(evt, onActivity, { capture: true, passive: true })
    );

    return () => {
      clearHideTimer();
      events.forEach((evt) =>
        document.removeEventListener(evt, onActivity, { capture: true })
      );
    };
  }, [isFullscreen, isVideoPaused]);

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
    destroySource4Player(true);
    setEpisodesOpen(false);
    onClose();
  };

  const effectiveVideoFit: "cover" | "fill" | "contain" = videoFitCustom
    ? videoFitMode
    : isFullscreen && isLandscape
      ? "cover"
      : "contain";

  const showFsControls =
    isFullscreen && (isVideoPaused || fsExitVisible || cjLoading || Boolean(cjError));

  const videoFitClass =
    effectiveVideoFit === "cover"
      ? "object-cover object-center"
      : effectiveVideoFit === "fill"
        ? "object-fill"
        : "object-contain";

  const videoFitLabel =
    effectiveVideoFit === "cover"
      ? t.player.fitCover
      : effectiveVideoFit === "fill"
        ? t.player.fitFill
        : t.player.fitContain;

  const cycleVideoFit = () => {
    const order: ("cover" | "fill" | "contain")[] = ["cover", "fill", "contain"];
    const next = order[(order.indexOf(effectiveVideoFit) + 1) % order.length];
    setVideoFitCustom(true);
    setVideoFitMode(next);
  };

  const activeProviderLabel =
    activeProvider === "p3"
      ? "360/720+ HD AR"
      : activeProvider === "p4"
        ? "720/1080 HD AR"
        : "1080/4K HDR AR";

  const activeMobileLabel = activeProviderLabel;

  const metaParts = [isTv ? t.seriesSingular : t.movieSingular, item.year, translateGenre(item.genre, lang), `★ ${item.rating}`];
  if (isTv) metaParts.push(`S${season} · E${episode}`);
  if (item.runtime) metaParts.push(item.runtime);
  metaParts.push(activeProviderLabel);

  const currentProgressEntry = progressMap?.[`${item.type}:${item.id}`];

  return (
    <div
      ref={overlayRef}
      dir="ltr"
      role="dialog"
      aria-modal="true"
      aria-label={t.player.aria}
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
            aria-label={t.backShort}
            className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/12 bg-white/[0.06] text-white transition-colors hover:border-white/30 hover:bg-white/12 sm:h-9 sm:w-auto sm:gap-1.5 sm:rounded-lg sm:px-3"
          >
            <ArrowLeft className="h-[18px] w-[18px] sm:h-4 sm:w-4" />
            <span className="hidden text-[0.8rem] font-semibold sm:inline">{t.backShort}</span>
          </button>
          <div className="min-w-0 flex-1">
            <div
              dir="auto"
              className="font-display truncate text-[0.9rem] font-bold tracking-[-0.02em] text-white sm:text-[1rem]"
            >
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

        <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
          {/* Luxury Red "Episodes" Pill Button replacing Season/Episode dropdowns */}
          {isTv && (
            <button
              type="button"
              onClick={() => setEpisodesOpen((prev) => !prev)}
              aria-expanded={episodesOpen}
              aria-label={t.details.episodes}
              className="inline-flex min-h-[42px] shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-[#ff4d57]/60 bg-gradient-to-b from-[#f01925] to-[#b5060f] px-3.5 py-2 text-[0.8rem] font-bold tracking-[-0.01em] text-white shadow-[0_6px_22px_rgba(229,9,20,0.42),inset_0_1px_0_rgba(255,255,255,0.28)] transition-transform duration-150 hover:from-[#ff2532] hover:to-[#c90812] active:scale-[0.97] sm:min-h-[44px] sm:gap-2 sm:px-5 sm:text-[0.88rem]"
            >
              <ListVideo className="h-[18px] w-[18px] shrink-0 stroke-[2.2]" />
              <span>{t.details.episodes}</span>
            </button>
          )}

          {/* Large prominent Fullscreen / Zoom In–Out button */}
          <button
            type="button"
            disabled={isCinejoy && Boolean(cjError)}
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? t.player.exitFullscreen : t.player.fullscreen}
            title={isFullscreen ? t.player.exitFullscreen : t.player.fullscreen}
            className={`inline-flex min-h-[42px] shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full border px-4 py-2 text-[0.82rem] font-extrabold tracking-[-0.01em] text-white transition-transform duration-150 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-45 sm:min-h-[44px] sm:px-6 sm:text-[0.9rem] ${
              isFullscreen
                ? "border-[#ff5a63]/80 bg-gradient-to-b from-[#e50914] to-[#9e060e] shadow-[0_6px_22px_rgba(229,9,20,0.45),inset_0_1px_0_rgba(255,255,255,0.28)]"
                : "border-white/35 bg-gradient-to-b from-[#2b2b36] to-[#14141b] shadow-[0_6px_20px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.22)] hover:border-white/70 hover:from-[#363644] hover:to-[#1b1b24]"
            }`}
          >
            {isFullscreen ? (
              <Minimize2 className="h-[18px] w-[18px] shrink-0 stroke-[2.5] sm:h-[20px] sm:w-[20px]" />
            ) : (
              <Maximize2 className="h-[18px] w-[18px] shrink-0 stroke-[2.5] sm:h-[20px] sm:w-[20px]" />
            )}
            <span>{isFullscreen ? t.player.exitShort : t.player.fullscreen}</span>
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

        {/* Exit-fullscreen + Format controls — fixed above native video compositor, always shown when paused */}
        {isFullscreen && (
          <div
            className={`theater-fs-controls flex items-center gap-2 transition-opacity duration-200 ${
              showFsControls
                ? "pointer-events-auto opacity-100"
                : "pointer-events-none opacity-0"
            }`}
          >
            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={t.player.exitFullscreen}
              className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-white/35 bg-black/85 px-4 py-2 text-[0.82rem] font-bold text-white shadow-xl hover:border-[#e50914] hover:bg-[#e50914]"
            >
              <Minimize2 className="h-4 w-4 shrink-0" />
              <span>{t.player.exitFullscreen}</span>
            </button>
            {isCinejoy && !cjError && (
              <button
                type="button"
                onClick={cycleVideoFit}
                aria-label={`${t.player.fitLabel}: ${videoFitLabel}`}
                title={`${t.player.fitLabel}: ${videoFitLabel}`}
                className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-white/35 bg-black/85 px-3.5 py-2 text-[0.82rem] font-bold text-white shadow-xl hover:border-emerald-400 hover:bg-emerald-600"
              >
                <RectangleHorizontal className="h-4 w-4 shrink-0 text-emerald-400" />
                <span>{videoFitLabel}</span>
              </button>
            )}
          </div>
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
              onClick={() => {
                if (isFullscreen) setFsExitVisible(true);
              }}
              onPause={() => {
                setIsVideoPaused(true);
                if (isFullscreen) setFsExitVisible(true);
              }}
              onPlay={() => {
                setIsVideoPaused(false);
                if (isFullscreen) setFsExitVisible(true);
              }}
              onDoubleClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                toggleFullscreen();
              }}
              onTimeUpdate={(e) => {
                if (!onProgressUpdate) return;
                const now = Date.now();
                if (now - lastProgressReportAtRef.current < 8000) return;
                const v = e.currentTarget;
                if (v.duration > 0 && v.currentTime >= 0) {
                  const ratio = Math.max(0.06, Math.min(1, v.currentTime / v.duration));
                  receivedRealProgressRef.current = true;
                  if (Math.abs(ratio - lastReportedRef.current) >= 0.04) {
                    lastReportedRef.current = ratio;
                    lastProgressReportAtRef.current = now;
                    onProgressUpdate(itemRef.current ?? item, ratio, season, episode);
                  }
                }
              }}
              className={
                cjError !== null
                  ? "hidden"
                  : `absolute inset-0 z-10 block h-full w-full bg-black ${videoFitClass} outline-none`
              }
            />
            {cjError !== null && (
              <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3.5 overflow-y-auto bg-[#070709] px-5 py-6 text-center">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-[#e50914]/45 bg-[#e50914]/10 px-3 py-1 text-[0.7rem] font-bold uppercase tracking-[0.08em] text-[#ff4d57]">
                  <span>{t.player.unavailable}</span>
                </div>
                <div
                  dir="auto"
                  className="font-display max-w-[640px] text-[clamp(1.15rem,4.4vw,1.65rem)] font-extrabold leading-tight text-white"
                >
                  {item.title}
                  {isTv ? ` — S${pad2(season)} E${pad2(episode)}` : ""}
                </div>
                <p className="m-0 max-w-[460px] text-[0.84rem] leading-relaxed text-zinc-400">
                  {isTv ? t.player.unavailableTv : t.player.unavailableMovie}{" "}
                  {t.player.unavailableHint}
                </p>
                <div className="mt-1 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => onProviderChange("p4")}
                    className="inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-2 rounded-full border border-emerald-500/50 bg-emerald-600/20 px-5 text-[0.84rem] font-bold text-emerald-200 transition-colors hover:bg-emerald-600/35"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>{t.player.trySource2}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onProviderChange("p2")}
                    className="inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-2 rounded-full border border-white/20 bg-white/[0.08] px-5 text-[0.84rem] font-bold text-white transition-colors hover:bg-white/[0.16]"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>{t.player.trySource3}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-1.5 rounded-full border border-white/15 bg-transparent px-5 text-[0.84rem] font-semibold text-zinc-300 transition-colors hover:border-white/35 hover:text-white"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>{t.backShort}</span>
                  </button>
                </div>
              </div>
            )}
            {cjLoading && cjError === null && (
              <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-black/80 text-zinc-300">
                <div className="h-7 w-7 animate-spin rounded-full border-2 border-zinc-700 border-t-emerald-500" />
                <span className="text-[0.8rem]">{t.player.loadingStream}</span>
              </div>
            )}
          </>
        ) : isSource4 ? (
          <>
            {isSource4Direct ? (
              <>
                <video
                  ref={s4VideoRef}
                  id="s4Video"
                  controls
                  controlsList="nofullscreen"
                  autoPlay
                  playsInline
                  preload="auto"
                  poster={item.posterUrl || undefined}
                  onClick={() => {
                    if (isFullscreen) setFsExitVisible(true);
                  }}
                  onPause={() => {
                    setIsVideoPaused(true);
                    if (isFullscreen) setFsExitVisible(true);
                  }}
                  onPlay={() => {
                    setIsVideoPaused(false);
                    if (isFullscreen) setFsExitVisible(true);
                  }}
                  onTimeUpdate={(e) => {
                    const nextText = getSource4CaptionText(
                      s4CuesRef.current,
                      e.currentTarget.currentTime
                    );
                    if (nextText !== s4CapsShownRef.current) {
                      s4CapsShownRef.current = nextText;
                      setS4CapsText(nextText);
                    }
                  }}
                  className="absolute inset-0 z-10 block h-full w-full bg-black object-contain outline-none"
                />
                {s4Loading && (
                  <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-black/80 text-zinc-300">
                    <div className="h-7 w-7 animate-spin rounded-full border-2 border-zinc-700 border-t-emerald-500" />
                    <span className="text-[0.8rem]">{t.player.loadingStream}</span>
                  </div>
                )}
              </>
            ) : (
              <>
                {!frameLoaded && (
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black text-zinc-400">
                    <div className="h-7 w-7 animate-spin rounded-full border-2 border-zinc-700 border-t-[#e50914]" />
                    <span className="text-[0.8rem]">
                      {t.player.loading} {activeProviderLabel}…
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
                  className="absolute inset-0 z-10 block h-full w-full border-0 bg-black"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                  allowFullScreen
                  referrerPolicy="origin"
                  sandbox={S4_EMBED_SANDBOX_FLAGS}
                />
              </>
            )}

            {/* Forced Arabic RTL caption overlay for Source 2 (both Lecteur 1 and Lecteur 2) */}
            {s4CapsText && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-[12%] z-[45] flex justify-center px-[5%] text-center [contain:layout_style]"
              >
                <span
                  dir="rtl"
                  className="inline-block max-w-[94%] whitespace-pre-line rounded-[6px] bg-black/75 px-3 py-[3px] text-[clamp(15px,2.3vw,27px)] font-semibold leading-[1.5] text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.85)] [unicode-bidi:plaintext]"
                >
                  {s4CapsText}
                </span>
              </div>
            )}
          </>
        ) : (
          <>
            {!frameLoaded && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black text-zinc-400">
                <div className="h-7 w-7 animate-spin rounded-full border-2 border-zinc-700 border-t-[#e50914]" />
                <span className="text-[0.8rem]">
                  {t.player.loading} {activeProviderLabel}…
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
              className="absolute inset-0 z-10 block h-full w-full border-0 bg-black"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
              allowFullScreen
              referrerPolicy="origin"
              {...(useSandbox ? { sandbox: COBALT_SANDBOX_FLAGS } : {})}
            />
            {/* Forced Arabic RTL caption overlay for Source 3 */}
            {s4CapsText && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-[12%] z-[45] flex justify-center px-[5%] text-center [contain:layout_style]"
              >
                <span
                  dir="rtl"
                  className="inline-block max-w-[94%] whitespace-pre-line rounded-[6px] bg-black/75 px-3 py-[3px] text-[clamp(15px,2.3vw,27px)] font-semibold leading-[1.5] text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.85)] [unicode-bidi:plaintext]"
                >
                  {s4CapsText}
                </span>
              </div>
            )}
          </>
        )}

        {/* Luxury Slide-Over Episodes Drawer (TV Series) */}
        {isTv && episodesOpen && (
          <div className="absolute inset-0 z-30 flex justify-end">
            <button
              type="button"
              aria-label={t.player.episodesDrawerClose}
              onClick={() => setEpisodesOpen(false)}
              className="flex-1 cursor-pointer border-0 bg-black/75"
            />
            <aside
              dir={lang === "ar" ? "rtl" : "ltr"}
              role="region"
              aria-label={t.player.episodesDrawerAria}
              className="flex h-full w-[min(370px,90vw)] flex-col border-l border-white/15 bg-[#0d0d12]/95 shadow-[-16px_0_48px_rgba(0,0,0,0.85)] backdrop-blur-xl"
            >
              {/* Drawer Header */}
              <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
                <div className="min-w-0">
                  <div className="font-display flex items-center gap-2 text-[0.98rem] font-extrabold text-white">
                    <ListVideo className="h-4 w-4 shrink-0 text-[#e50914]" />
                    <span className="truncate">{t.details.episodes}</span>
                  </div>
                  <div dir="auto" className="truncate text-[0.72rem] text-zinc-400">
                    {item.title} · {t.details.season} {season} {t.details.episode} {episode}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEpisodesOpen(false)}
                  aria-label={t.player.close}
                  className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-zinc-200 backdrop-blur-md transition-colors hover:border-[#e50914] hover:bg-[#e50914] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Season Selector — wraps cleanly on PC & mobile so all seasons (>3) stay visible */}
              <div className="shrink-0 space-y-2 border-b border-white/10 px-4 py-2.5">
                {counts.length > 6 && (
                  <select
                    value={safeDrawerSeason}
                    onChange={(e) => setDrawerSeason(Number(e.target.value))}
                    aria-label={t.details.season}
                    className="min-h-[34px] w-full cursor-pointer rounded-lg border border-white/20 bg-white/[0.07] px-3 py-1 text-[0.78rem] font-semibold text-white backdrop-blur-xl outline-none transition-colors hover:border-white/35 focus:border-white/45"
                  >
                    {counts.map((epCount, idx) => {
                      const sNum = idx + 1;
                      return (
                        <option key={sNum} value={sNum} className="bg-[#121218] text-white">
                          {t.details.season} {sNum} ({epCount})
                        </option>
                      );
                    })}
                  </select>
                )}
                <div className="flex max-h-[144px] flex-wrap items-center gap-1.5 overflow-y-auto pe-1">
                  {counts.map((epCount, idx) => {
                    const sNum = idx + 1;
                    const active = sNum === safeDrawerSeason;
                    return (
                      <button
                        key={sNum}
                        type="button"
                        onClick={() => setDrawerSeason(sNum)}
                        className={`min-h-[32px] shrink-0 cursor-pointer whitespace-nowrap rounded-lg border px-2.5 text-[0.75rem] font-bold backdrop-blur-md transition-all ${
                          active
                            ? "border-[#ff4d57]/65 bg-gradient-to-b from-[#f01925]/90 to-[#b5060f]/90 text-white shadow-[0_3px_12px_rgba(229,9,20,0.4),inset_0_1px_0_rgba(255,255,255,0.28)]"
                            : "border-white/15 bg-white/[0.06] text-zinc-200 hover:border-white/30 hover:bg-white/[0.12] hover:text-white"
                        }`}
                      >
                        {t.details.season} {sNum} ({epCount})
                      </button>
                    );
                  })}
                </div>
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
                        className={`relative flex w-full cursor-pointer items-center justify-between gap-2 overflow-hidden rounded-xl border px-3.5 py-2.5 text-start transition-all ${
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
                              {t.details.episode} {ep}
                            </div>
                            <div className="text-[0.69rem] text-zinc-400 tabular-nums">
                              {isPlaying
                                ? t.player.playing
                                : epPct > 0
                                  ? `${t.player.watched} ${epPct}%`
                                  : `${t.details.season} ${safeDrawerSeason}`}
                            </div>
                          </div>
                        </div>

                        {isPlaying && (
                          <span className="shrink-0 rounded-full bg-[#e50914] px-2 py-0.5 text-[0.64rem] font-bold uppercase tracking-[0.04em] text-white">
                            {t.player.active}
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
      <div className="theater-bottom flex shrink-0 flex-col gap-2 border-t border-white/[0.08] bg-[#09090d]/95 px-3 pb-[max(0.6rem,env(safe-area-inset-bottom))] pt-2 backdrop-blur-xl sm:px-4">
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto sm:flex-wrap sm:gap-2">
          <span className="mr-0.5 hidden text-[0.7rem] font-semibold uppercase tracking-[0.06em] text-zinc-400 sm:mr-1 sm:inline sm:text-[0.72rem]">
            {t.player.playerLabel}
          </span>
          {(
            [
              { id: "p3" as const, label: "360/720+ HD AR" },
              { id: "p4" as const, label: "720/1080 HD AR" },
              { id: "p2" as const, label: "1080/4K HDR AR" },
            ] as const
          ).map((src) => {
            const isActive = activeProvider === src.id;
            return (
              <button
                key={src.id}
                type="button"
                data-provider={src.id}
                title={src.label}
                onClick={() => onProviderChange(src.id)}
                className={`inline-flex min-h-[34px] shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl border px-3 py-1.5 text-[0.73rem] font-semibold tracking-[0.01em] backdrop-blur-xl transition-all duration-200 sm:px-3.5 sm:text-[0.76rem] ${
                  isActive
                    ? "border-white/35 bg-gradient-to-b from-white/[0.22] via-white/[0.12] to-white/[0.06] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.38),0_6px_20px_rgba(0,0,0,0.45),0_0_16px_rgba(255,255,255,0.08)]"
                    : "border-white/15 bg-white/[0.05] text-zinc-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_4px_14px_rgba(0,0,0,0.28)] hover:border-white/30 hover:bg-white/[0.11] hover:text-white"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 shrink-0 rounded-full transition-colors ${
                    isActive
                      ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.95)]"
                      : "bg-white/30"
                  }`}
                />
                <span>{src.label}</span>
              </button>
            );
          })}

          {/* Unified transparent glass Quality Switcher (replaces hidden AdBlock button across all sources) */}
          <div className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-2.5 py-1 text-zinc-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_4px_14px_rgba(0,0,0,0.3)] backdrop-blur-xl transition-colors hover:border-white/30 hover:bg-white/[0.1]">
            <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-white/75" />
            {isCinejoy && cjQualityLevels.length > 1 ? (
              <select
                value={cjSelectedQuality}
                onChange={(e) => {
                  const nextLevel = Number(e.target.value);
                  setCjSelectedQuality(nextLevel);
                  const chosen = cjQualityLevels.find((l) => l.index === nextLevel);
                  const prefVal = nextLevel === -1 ? "auto" : (chosen?.label || "auto");
                  setPreferredQuality(prefVal);
                  try {
                    window.localStorage.setItem("tv_badr_quality_v1", String(nextLevel));
                    window.localStorage.setItem("tv_badr_quality_pref_v1", prefVal);
                  } catch {
                    // ignore
                  }
                  const hls = hlsRef.current;
                  if (hls) {
                    if (nextLevel === -1) {
                      hls.autoLevelCapping = -1;
                      hls.nextLevel = -1;
                    } else {
                      hls.autoLevelCapping = nextLevel;
                      hls.currentLevel = nextLevel;
                      hls.nextLevel = nextLevel;
                    }
                  }
                }}
                aria-label={t.player.qualityLabel}
                title={t.player.qualityLabel}
                className="cursor-pointer bg-transparent pr-1 text-[0.74rem] font-semibold text-white outline-none"
              >
                <option value={-1} className="bg-[#121218] text-white">
                  {t.player.qualityAuto}
                </option>
                {cjQualityLevels.map((lvl) => (
                  <option key={lvl.index} value={lvl.index} className="bg-[#121218] text-white">
                    {lvl.label}
                  </option>
                ))}
              </select>
            ) : (
              <select
                value={preferredQuality}
                onChange={(e) => {
                  const val = e.target.value;
                  setPreferredQuality(val);
                  try {
                    window.localStorage.setItem("tv_badr_quality_pref_v1", val);
                  } catch {
                    // ignore
                  }
                  if (iframeRef.current?.contentWindow) {
                    try {
                      iframeRef.current.contentWindow.postMessage(
                        { type: "setQuality", quality: val },
                        "*"
                      );
                    } catch {
                      // ignore cross-origin restrictions
                    }
                  }
                }}
                aria-label={t.player.qualityLabel}
                title={t.player.qualityLabel}
                className="cursor-pointer bg-transparent pr-1 text-[0.74rem] font-semibold text-white outline-none"
              >
                <option value="auto" className="bg-[#121218] text-white">
                  {t.player.qualityAuto}
                </option>
                <option value="360p" className="bg-[#121218] text-white">
                  360p
                </option>
                <option value="720p" className="bg-[#121218] text-white">
                  720p HD
                </option>
                <option value="1080p" className="bg-[#121218] text-white">
                  1080p FHD
                </option>
                <option value="4k" className="bg-[#121218] text-white">
                  4K HDR
                </option>
              </select>
            )}
          </div>
        </div>

        {/* Subtitles / Secondary Controls Row */}
        {isCinejoy ? (
          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5 sm:flex-wrap">
            <span className="mr-0.5 inline-flex shrink-0 items-center gap-1 text-[0.7rem] font-semibold uppercase tracking-[0.06em] text-zinc-400 sm:mr-1 sm:text-[0.72rem]">
              <Subtitles className="h-3.5 w-3.5 text-zinc-500" />
              <span>{t.player.subtitles}</span>
            </span>
            <span className="inline-flex min-h-[32px] shrink-0 items-center rounded-xl border border-emerald-400/35 bg-emerald-500/[0.1] px-2.5 py-1 text-[0.74rem] font-semibold text-emerald-200 backdrop-blur-md">
              العربية · AR
            </span>
            {cjSubOptions.length > 1 && (
              <select
                value={cjSubIdx}
                onChange={(e) => handleSelectSubOption(Number(e.target.value))}
                aria-label={t.player.subtitles}
                className="min-h-[32px] max-w-[230px] shrink-0 cursor-pointer rounded-xl border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[0.74rem] font-semibold text-zinc-100 backdrop-blur-xl outline-none transition-colors hover:border-white/30 focus:border-white/45"
              >
                {cjSubOptions.map((opt, idx) => (
                  <option key={opt.url} value={idx} className="bg-[#121218] text-white">
                    {formatSubOptionLabel(opt, idx, cjSubLangResolved, isTv ? item.title : undefined)}
                  </option>
                ))}
              </select>
            )}
            {cjSubStatus && (
              <span className="whitespace-nowrap text-[0.72rem] font-semibold text-emerald-300">
                {cjSubStatus}
              </span>
            )}
            <div className="ml-auto flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={cycleVideoFit}
                aria-label={`${t.player.fitLabel}: ${videoFitLabel}`}
                title={`${t.player.fitLabel}: ${videoFitLabel}`}
                className="inline-flex min-h-[32px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[0.74rem] font-semibold text-zinc-100 backdrop-blur-xl transition-colors hover:border-white/30 hover:bg-white/[0.12] hover:text-white"
              >
                <RectangleHorizontal className="h-3.5 w-3.5 shrink-0 text-white/75" />
                <span>{videoFitLabel}</span>
              </button>
            </div>
          </div>
        ) : isSource4 ? (
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap">
            <span className="mr-0.5 inline-flex shrink-0 items-center gap-1 text-[0.7rem] font-semibold uppercase tracking-[0.06em] text-zinc-400 sm:mr-1 sm:text-[0.72rem]">
              <span>{t.player.playerLabel}</span>
            </span>
            <button
              type="button"
              data-s4="v"
              title="720/1080 HD AR — Lecteur 1"
              onClick={() => {
                if (!s4DirectAllowed()) {
                  showS4Notice("Lecteur 1 indisponible en local — Lecteur 2 activé", 4500);
                  return;
                }
                setS4Server("v");
              }}
              className={`min-h-[32px] shrink-0 cursor-pointer whitespace-nowrap rounded-xl border px-3 py-1 text-[0.74rem] font-semibold backdrop-blur-xl transition-all ${
                s4Server === "v" && s4DirectAllowed()
                  ? "border-white/35 bg-gradient-to-b from-white/[0.2] to-white/[0.08] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3)]"
                  : "border-white/15 bg-white/[0.06] text-zinc-200 hover:border-white/30 hover:bg-white/[0.12] hover:text-white"
              }`}
            >
              Lecteur 1
            </button>
            <button
              type="button"
              data-s4="c"
              title="720/1080 HD AR — Lecteur 2"
              onClick={() => setS4Server("c")}
              className={`min-h-[32px] shrink-0 cursor-pointer whitespace-nowrap rounded-xl border px-3 py-1 text-[0.74rem] font-semibold backdrop-blur-xl transition-all ${
                s4Server === "c" || !s4DirectAllowed()
                  ? "border-white/35 bg-gradient-to-b from-white/[0.2] to-white/[0.08] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3)]"
                  : "border-white/15 bg-white/[0.06] text-zinc-200 hover:border-white/30 hover:bg-white/[0.12] hover:text-white"
              }`}
            >
              Lecteur 2
            </button>
            <span
              title="Sous-titres arabes activés automatiquement"
              className="ml-1 inline-flex min-h-[32px] shrink-0 items-center gap-1.5 whitespace-nowrap text-[0.72rem] font-semibold text-emerald-300"
            >
              <Subtitles className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span>
                {s4Notice
                  ? s4Notice
                  : s4SubState === "ok"
                    ? "Sous-titres : AR forcé ✓"
                    : s4SubState === "none"
                      ? "Sous-titres : AR indisponibles"
                      : "Sous-titres : AR forcé (chargement…)"}
              </span>
            </span>
          </div>
        ) : (
          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5 sm:flex-wrap">
            <span
              title="Sous-titres arabes activés automatiquement"
              className="inline-flex min-h-[32px] shrink-0 items-center gap-1.5 whitespace-nowrap text-[0.72rem] font-semibold text-emerald-300"
            >
              <Subtitles className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span>
                {s4SubState === "ok"
                  ? "Sous-titres : AR forcé ✓"
                  : s4SubState === "none"
                    ? "Sous-titres : AR indisponibles"
                    : "Sous-titres : AR forcé (chargement…)"}
              </span>
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
