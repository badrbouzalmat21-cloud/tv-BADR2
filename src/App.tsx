import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Film,
  Home,
  Info,
  Search,
  Share2,
  ShieldCheck,
  Tv,
  User,
  X,
} from "lucide-react";
import { AdBlockSheet } from "./components/AdBlockSheet";
import { BrandLogo } from "./components/BrandLogo";
import { ContentRow } from "./components/ContentRow";
import { DetailsPage } from "./components/DetailsPage";
import { DownloadSheet } from "./components/DownloadSheet";
import { GuideSheet } from "./components/GuideSheet";
import { HeroCarousel } from "./components/HeroCarousel";
import { HoverPreviewCard, type HoverPreviewState } from "./components/HoverPreviewCard";
import { IntroSplash } from "./components/IntroSplash";
import { LandscapeCard } from "./components/LandscapeCard";
import { ProfileView } from "./components/ProfileView";
import {
  matchesPlatform,
  PlatformHeaderBar,
  PlatformMobileBar,
  PLATFORMS,
  type PlatformKey,
} from "./components/PlatformBar";
import { TheaterPlayer } from "./components/TheaterPlayer";
import { prefetchCinejoyArabic } from "./utils/cinejoy";
import {
  CATALOG,
  GENRES,
  HERO_KEYS,
  SUB_LANG_KEY,
  TOP_KEYS,
  WATCHLIST_KEY,
  type CatalogItem,
} from "./data/catalog";
import {
  installPopupGuard,
  SHIELD_MODE_KEY,
  type ShieldMode,
} from "./utils/adShield";
import {
  copyToClipboard,
  getSavedArray,
  itemMatchesQuery,
  setSavedArray,
  setSavedString,
  type PlayerProvider,
} from "./utils/stream";
import {
  clearAllWatchProgress,
  loadUserProfile,
  loadWatchProgress,
  removeWatchProgressEntry,
  saveUserProfile,
  upsertWatchProgress,
  type UserProfilePrefs,
  type WatchProgressMap,
} from "./utils/watchProgress";
import {
  loadCatalogI18n,
  loadExtraCatalog,
  MAX_CATALOG_YEAR,
} from "./utils/liveCatalog";
import {
  detectInitialLang,
  getLocaleCode,
  isRtlLang,
  LANG_OPTIONS,
  saveAppLang,
  translateGenre,
  UI_COPY,
  type AppLang,
} from "./utils/i18n";

type NavKey = "all" | "movie" | "tv" | "saved" | "profile";
const GRID_PAGE_SIZE = 40;
const ROW_MAX_ITEMS = 18;
const SHARE_URL = "https://tv-badr2.vercel.app/";
const SHOW_DOWNLOADS = false;
const HERO_SEEN_KEY = "tv_badr_hero_seen_v1";
const HERO_SLIDE_COUNT = 8;

function pickRotatingHeroKeys(pool: string[], count: number): string[] {
  if (pool.length <= count) return pool;
  let seen: string[] = [];
  try {
    const raw = window.localStorage.getItem(HERO_SEEN_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    if (Array.isArray(parsed)) {
      seen = parsed.filter((x): x is string => typeof x === "string");
    }
  } catch {
    seen = [];
  }
  const seenSet = new Set(seen);
  let unseen = pool.filter((k) => !seenSet.has(k));
  if (unseen.length < count) {
    // Pool exhausted — keep the very last batch out so refresh never repeats immediately
    const lastBatch = new Set(seen.slice(-count));
    unseen = pool.filter((k) => !lastBatch.has(k));
    seen = [];
    if (unseen.length < count) unseen = [...pool];
  }
  // Fisher-Yates shuffle on unseen pool
  const shuffled = [...unseen];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = shuffled[i];
    shuffled[i] = shuffled[j];
    shuffled[j] = tmp;
  }
  const picked = shuffled.slice(0, count);
  const nextSeen = [...seen, ...picked].slice(-Math.max(pool.length - 2, count * 2));
  try {
    window.localStorage.setItem(HERO_SEEN_KEY, JSON.stringify(nextSeen));
  } catch {
    // ignore storage errors
  }
  return picked;
}

function getPageNumbers(current: number, total: number): (number | "...")[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: (number | "...")[] = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) pages.push("...");
  for (let p = start; p <= end; p++) pages.push(p);
  if (end < total - 1) pages.push("...");
  pages.push(total);
  return pages;
}

const NAV_ITEMS: { key: NavKey }[] = [
  { key: "all" },
  { key: "movie" },
  { key: "tv" },
  { key: "saved" },
  { key: "profile" },
];

const ROW_GENRE_ORDER = ["Action", "Sci-Fi", "Thriller", "Crime", "Drame", "Animation"];

function rankCatalogScore(item: CatalogItem, isTop10: boolean, isHero: boolean): number {
  const rawRating = parseFloat(item.rating) || 0;
  // Cap uncurated brand-new 2026 ratings to reduce single-vote outlier distortion
  const rating = item.year >= 2026 && !isTop10 && !isHero ? Math.min(rawRating, 8.6) : rawRating;
  // Prioritize proven, top-rated 2026 trending movies & series alongside classics
  const clampedYear = Math.min(item.year, MAX_CATALOG_YEAR);
  const yearBonus =
    clampedYear >= 2026
      ? 3.8
      : clampedYear === 2025
        ? 2.6
        : clampedYear >= 2020
          ? 2.2
          : clampedYear >= 2015
            ? 2.0
            : clampedYear >= 2005
              ? 1.7
              : clampedYear >= 1990
                ? 1.4
                : 0.8;
  return rating * 2.0 + yearBonus + (isTop10 ? 2.5 : 0) + (isHero ? 3.0 : 0);
}


export default function App() {
  const [lang, setLang] = useState<AppLang>(() => detectInitialLang());
  const t = UI_COPY[lang];
  const [activeNav, setActiveNav] = useState<NavKey>("all");
  const [navStack, setNavStack] = useState<NavKey[]>([]);
  const [activeGenre, setActiveGenre] = useState<string>("Tout");
  const [activePlatform, setActivePlatform] = useState<PlatformKey>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const deferredSearch = useDeferredValue(searchQuery);
  const [searchOpen, setSearchOpen] = useState<boolean>(false);

  const [watchlist, setWatchlist] = useState<string[]>(() =>
    getSavedArray(WATCHLIST_KEY)
  );
  const [extraCatalog, setExtraCatalog] = useState<CatalogItem[]>([]);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [adBlockOpen, setAdBlockOpen] = useState<boolean>(false);
  const [guideOpen, setGuideOpen] = useState<boolean>(false);

  const [watchProgress, setWatchProgress] = useState<WatchProgressMap>(() =>
    loadWatchProgress()
  );
  const [userProfile, setUserProfile] = useState<UserProfilePrefs>(() =>
    loadUserProfile()
  );
  const [activeSubLang, setActiveSubLang] = useState<string>("ar");
  const [shieldMode] = useState<ShieldMode>("strict");

  const [activeProvider, setActiveProvider] = useState<PlayerProvider>("p3");
  const [activeServer, setActiveServer] = useState<string>("");

  const [showIntro, setShowIntro] = useState<boolean>(true);
  const [detailsItem, setDetailsItem] = useState<CatalogItem | null>(null);

  const [playingItem, setPlayingItem] = useState<CatalogItem | null>(null);
  const [playSeason, setPlaySeason] = useState<number>(1);
  const [playEpisode, setPlayEpisode] = useState<number>(1);

  const [downloadState, setDownloadState] = useState<{
    item: CatalogItem;
    season: number;
    episode: number;
  } | null>(null);

  const [hoverPreview, setHoverPreview] = useState<HoverPreviewState | null>(null);
  const hoverEnterTimerRef = useRef<number | null>(null);
  const hoverLeaveTimerRef = useRef<number | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const shareTimerRef = useRef<number | null>(null);
  const [shareCopied, setShareCopied] = useState<boolean>(false);

  const clearHoverTimers = useCallback(() => {
    if (hoverEnterTimerRef.current !== null) {
      window.clearTimeout(hoverEnterTimerRef.current);
      hoverEnterTimerRef.current = null;
    }
    if (hoverLeaveTimerRef.current !== null) {
      window.clearTimeout(hoverLeaveTimerRef.current);
      hoverLeaveTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      if (shareTimerRef.current !== null) window.clearTimeout(shareTimerRef.current);
      clearHoverTimers();
    };
  }, [clearHoverTimers]);

  // Sync document language, RTL direction, and persist user preference
  useEffect(() => {
    saveAppLang(lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = isRtlLang(lang) ? "rtl" : "ltr";
  }, [lang]);

  // Close floating hover zoom card on scroll/resize so it never detaches from its cover
  useEffect(() => {
    if (!hoverPreview) return;
    const hide = () => {
      clearHoverTimers();
      setHoverPreview(null);
    };
    window.addEventListener("scroll", hide, { passive: true });
    window.addEventListener("resize", hide, { passive: true });
    return () => {
      window.removeEventListener("scroll", hide);
      window.removeEventListener("resize", hide);
    };
  }, [hoverPreview, clearHoverTimers]);

  // Global parent window.open anti-popup shield
  useEffect(() => {
    return installPopupGuard();
  }, []);

  // Load curated catalog + pre-translated FR/EN/AR synopses
  useEffect(() => {
    let cancelled = false;
    loadCatalogI18n();
    loadExtraCatalog().then((items) => {
      if (!cancelled && items.length > 0) {
        setExtraCatalog(items);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Reset grid pagination when switching filters/nav/search
  useEffect(() => {
    setCurrentPage(1);
  }, [activeNav, activeGenre, activePlatform, searchQuery]);

  const allCatalogItems = useMemo(() => {
    const map = new Map<string, CatalogItem>();
    for (const it of CATALOG) {
      if (it.year <= MAX_CATALOG_YEAR) map.set(`${it.type}:${it.id}`, it);
    }
    for (const it of extraCatalog) {
      if (it.year > MAX_CATALOG_YEAR) continue;
      const k = `${it.type}:${it.id}`;
      if (!map.has(k)) map.set(k, it);
    }
    return Array.from(map.values());
  }, [extraCatalog]);

  const byKey = useMemo(() => {
    const map = new Map<string, CatalogItem>();
    for (const it of allCatalogItems) {
      map.set(`${it.type}:${it.id}`, it);
    }
    return map;
  }, [allCatalogItems]);

  const top10Set = useMemo(() => new Set(TOP_KEYS), []);
  const heroSet = useMemo(() => new Set(HERO_KEYS), []);

  const top10RankMap = useMemo(() => {
    const map = new Map<string, number>();
    TOP_KEYS.forEach((k, i) => map.set(k, i + 1));
    return map;
  }, []);

  const heroPickedRef = useRef<string[] | null>(null);
  const heroSlides = useMemo(() => {
    if (!heroPickedRef.current) {
      const candidateSet = new Set<string>([...HERO_KEYS, ...TOP_KEYS]);
      const rated = CATALOG.filter(
        (it) =>
          it.year <= MAX_CATALOG_YEAR &&
          (parseFloat(it.rating) || 0) >= 7.8 &&
          Boolean(it.backdropUrl || (it.imdbId && /^tt\d+$/.test(it.imdbId)) || it.posterUrl)
      )
        .sort((a, b) => (parseFloat(b.rating) || 0) - (parseFloat(a.rating) || 0))
        .slice(0, 64);
      for (const it of rated) candidateSet.add(`${it.type}:${it.id}`);
      const pool = Array.from(candidateSet).filter((k) => byKey.has(k));
      heroPickedRef.current = pickRotatingHeroKeys(pool, HERO_SLIDE_COUNT);
    }
    const picked = heroPickedRef.current
      .map((k) => byKey.get(k))
      .filter((v): v is CatalogItem => Boolean(v));
    return picked.length > 0
      ? picked
      : HERO_KEYS.map((k) => byKey.get(k)).filter((v): v is CatalogItem => Boolean(v));
  }, [byKey]);

  const top10Items = useMemo(
    () =>
      TOP_KEYS.map((k) => byKey.get(k)).filter((v): v is CatalogItem => Boolean(v)),
    [byKey]
  );

  const savedItems = useMemo(
    () => allCatalogItems.filter((item) => watchlist.includes(item.id)),
    [allCatalogItems, watchlist]
  );

  const continueWatchingItems = useMemo(() => {
    return Object.entries(watchProgress)
      .sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0))
      .map(([key]) => byKey.get(key))
      .filter((v): v is CatalogItem => Boolean(v))
      .slice(0, ROW_MAX_ITEMS);
  }, [watchProgress, byKey]);

  // Scoped catalog for rows / grids
  const scopedItems = useMemo(() => {
    return allCatalogItems.filter((item) => {
      if (activeNav === "movie" && item.type !== "movie") return false;
      if (activeNav === "tv" && item.type !== "tv") return false;
      if (activeNav === "saved" && !watchlist.includes(item.id)) return false;
      return true;
    });
  }, [allCatalogItems, activeNav, watchlist]);

  // Single pre-sorted pass over scoped catalog (eliminates 9 redundant sorts!)
  const rankedScopedItems = useMemo(() => {
    return [...scopedItems].sort((a, b) => {
      const aKey = `${a.type}:${a.id}`;
      const bKey = `${b.type}:${b.id}`;
      const diff =
        rankCatalogScore(b, top10Set.has(bKey), heroSet.has(bKey)) -
        rankCatalogScore(a, top10Set.has(aKey), heroSet.has(aKey));
      return diff !== 0 ? diff : b.year - a.year;
    });
  }, [scopedItems, top10Set, heroSet]);

  // Top-rated trending mix prioritizing 2025-2026 hits (instant O(k) slice)
  const trendingItems = useMemo(() => {
    const recent2026 = rankedScopedItems.filter(
      (it) => it.year >= 2025 && (parseFloat(it.rating) || 0) >= 6.8
    );
    if (activeNav === "all") {
      const movies = recent2026.filter((it) => it.type === "movie");
      const series = recent2026.filter((it) => it.type === "tv");
      const blended: CatalogItem[] = [];
      const maxLen = Math.max(movies.length, series.length);
      for (let i = 0; i < maxLen && blended.length < ROW_MAX_ITEMS; i++) {
        if (i < movies.length) blended.push(movies[i]);
        if (blended.length < ROW_MAX_ITEMS && i < series.length) blended.push(series[i]);
      }
      if (blended.length >= 10) return blended;
    } else if (recent2026.length >= 8) {
      return recent2026.slice(0, ROW_MAX_ITEMS);
    }
    return rankedScopedItems.slice(0, ROW_MAX_ITEMS);
  }, [rankedScopedItems, activeNav]);

  // Real 2026 releases (balanced movies & series + Arabic 2026 hits, all with full IDs for AR subs)
  const releases2026Items = useMemo(() => {
    const score2026 = (it: CatalogItem) => {
      const r = parseFloat(it.rating) || 0;
      const isAr = /[\u0600-\u06FF]/.test(it.title) ? 1.2 : 0;
      const hasDesc = it.synopsis && it.synopsis.length > 25 ? 0.6 : 0;
      return r + isAr + hasDesc;
    };
    const pool = scopedItems
      .filter((it) => it.year === 2026 && it.synopsis && it.synopsis.length > 10)
      .sort((a, b) => score2026(b) - score2026(a));
    if (activeNav === "all") {
      const movs = pool.filter((it) => it.type === "movie");
      const tvs = pool.filter((it) => it.type === "tv");
      const mixed: CatalogItem[] = [];
      const maxLen = Math.max(movs.length, tvs.length);
      for (let i = 0; i < maxLen && mixed.length < ROW_MAX_ITEMS; i++) {
        if (i < movs.length) mixed.push(movs[i]);
        if (mixed.length < ROW_MAX_ITEMS && i < tvs.length) mixed.push(tvs[i]);
      }
      return mixed;
    }
    return pool.slice(0, ROW_MAX_ITEMS);
  }, [scopedItems, activeNav]);

  // Arabic & MENA spotlight (pure Arabic titles first, newest 2026 series/movies on top)
  const arabicRowItems = useMemo(() => {
    return scopedItems
      .filter((it) => matchesPlatform(it, "shahid") && /[\u0600-\u06FF]/.test(it.title))
      .sort((a, b) => {
        if (b.year !== a.year) return b.year - a.year;
        return (parseFloat(b.rating) || 0) - (parseFloat(a.rating) || 0);
      })
      .slice(0, ROW_MAX_ITEMS);
  }, [scopedItems]);

  // Strictly newest releases first, breaking ties by IMDb rating
  const newestItems = useMemo(() => {
    return [...scopedItems]
      .sort((a, b) => {
        if (b.year !== a.year) return b.year - a.year;
        return (parseFloat(b.rating) || 0) - (parseFloat(a.rating) || 0);
      })
      .slice(0, ROW_MAX_ITEMS);
  }, [scopedItems]);

  // Each genre row simply scans pre-sorted rankedScopedItems (zero extra sorting!)
  const genreRows = useMemo(() => {
    const buckets: Record<string, CatalogItem[]> = {};
    for (const g of ROW_GENRE_ORDER) buckets[g] = [];
    let filled = 0;
    for (const it of rankedScopedItems) {
      const bucket = buckets[it.genre];
      if (bucket && bucket.length < ROW_MAX_ITEMS) {
        bucket.push(it);
        if (bucket.length === ROW_MAX_ITEMS) filled++;
        if (filled === ROW_GENRE_ORDER.length) break;
      }
    }
    const suffix =
      activeNav === "movie"
        ? t.rows.movieSuffix
        : activeNav === "tv"
          ? t.rows.tvSuffix
          : "";
    return ROW_GENRE_ORDER.map((genre) => ({
      genre,
      title: `${t.rows.genres[genre] ?? genre}${suffix}`,
      items: buckets[genre],
    })).filter((row) => row.items.length > 0);
  }, [rankedScopedItems, activeNav, t]);

  const seriesRowItems = useMemo(() => {
    if (activeNav !== "all") return [];
    const out: CatalogItem[] = [];
    for (const it of rankedScopedItems) {
      if (it.type === "tv") {
        out.push(it);
        if (out.length >= ROW_MAX_ITEMS) break;
      }
    }
    return out;
  }, [rankedScopedItems, activeNav]);

  const filteredGridItems = useMemo(() => {
    const q = deferredSearch.trim();
    return rankedScopedItems.filter((item) => {
      if (activePlatform !== "all" && !matchesPlatform(item, activePlatform)) {
        return false;
      }
      if (activeGenre !== "Tout" && item.genre !== activeGenre) return false;
      if (!itemMatchesQuery(item, q)) return false;
      return true;
    });
  }, [rankedScopedItems, activePlatform, activeGenre, deferredSearch]);

  const totalPages = Math.max(1, Math.ceil(filteredGridItems.length / GRID_PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const visibleGridItems = useMemo(() => {
    const start = (safePage - 1) * GRID_PAGE_SIZE;
    return filteredGridItems.slice(start, start + GRID_PAGE_SIZE);
  }, [filteredGridItems, safePage]);

  const goToPage = useCallback((page: number) => {
    setCurrentPage(page);
    window.scrollTo({ top: 0 });
  }, []);

  const catalogCounts = useMemo(() => {
    let movies = 0;
    let tvs = 0;
    for (const it of allCatalogItems) {
      if (it.type === "tv") tvs++;
      else movies++;
    }
    return { movies, tvs, total: movies + tvs };
  }, [allCatalogItems]);

  const isSearching = Boolean(searchQuery.trim());
  const isPlatformFiltered = activePlatform !== "all";
  const isProfileView = activeNav === "profile" && !isSearching && !isPlatformFiltered;
  const activePlatformLabel = useMemo(
    () =>
      activePlatform === "all"
        ? t.allPlatforms
        : PLATFORMS.find((p) => p.key === activePlatform)?.fullLabel ?? "",
    [activePlatform, t.allPlatforms]
  );
  const showStackedRows =
    !isSearching &&
    !isPlatformFiltered &&
    !isProfileView &&
    activeGenre === "Tout" &&
    activeNav !== "saved";
  const showHero =
    activeNav === "all" &&
    !isSearching &&
    !isPlatformFiltered &&
    activeGenre === "Tout";
  const showBackButton =
    activeNav !== "all" ||
    activeGenre !== "Tout" ||
    isPlatformFiltered ||
    isSearching;

  // Persist user preferences
  useEffect(() => {
    setSavedArray(WATCHLIST_KEY, watchlist);
  }, [watchlist]);

  useEffect(() => {
    setSavedString(SUB_LANG_KEY, activeSubLang);
  }, [activeSubLang]);

  useEffect(() => {
    setSavedString(SHIELD_MODE_KEY, shieldMode);
  }, [shieldMode]);

  // Body scroll lock while overlay is open
  useEffect(() => {
    const locked = Boolean(
      playingItem || downloadState || detailsItem || showIntro || adBlockOpen || guideOpen
    );
    document.body.style.overflow = locked ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [playingItem, downloadState, detailsItem, showIntro, adBlockOpen, guideOpen]);

  // Escape key closes overlays cleanly
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (hoverPreview) {
        clearHoverTimers();
        setHoverPreview(null);
      } else if (guideOpen) {
        setGuideOpen(false);
      } else if (adBlockOpen) {
        setAdBlockOpen(false);
      } else if (downloadState) {
        setDownloadState(null);
      } else if (playingItem) {
        if (document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {});
        } else {
          setPlayingItem(null);
        }
      } else if (detailsItem) {
        setDetailsItem(null);
      } else if (searchOpen) {
        setSearchOpen(false);
        setSearchQuery("");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [hoverPreview, clearHoverTimers, guideOpen, adBlockOpen, downloadState, playingItem, detailsItem, searchOpen]);

  const navigate = useCallback(
    (next: NavKey) => {
      if (next === activeNav) {
        setActiveGenre("Tout");
        setActivePlatform("all");
        setSearchQuery("");
        window.scrollTo({ top: 0 });
        return;
      }
      setNavStack((prev) => [...prev, activeNav]);
      setActiveNav(next);
      setActiveGenre("Tout");
      setActivePlatform("all");
      window.scrollTo({ top: 0 });
    },
    [activeNav]
  );

  const handleBack = useCallback(() => {
    if (isSearching) {
      setSearchQuery("");
      setSearchOpen(false);
      return;
    }
    if (activeGenre !== "Tout") {
      setActiveGenre("Tout");
      return;
    }
    if (isPlatformFiltered) {
      setActivePlatform("all");
      return;
    }
    if (navStack.length > 0) {
      const prev = navStack[navStack.length - 1];
      setNavStack((s) => s.slice(0, -1));
      setActiveNav(prev);
      setActiveGenre("Tout");
      setActivePlatform("all");
      window.scrollTo({ top: 0 });
      return;
    }
    setActiveNav("all");
    setActiveGenre("Tout");
    setActivePlatform("all");
    window.scrollTo({ top: 0 });
  }, [isSearching, activeGenre, isPlatformFiltered, navStack]);

  const handleToggleSave = useCallback((id: string) => {
    setWatchlist((prev) =>
      prev.includes(id) ? prev.filter((itemId) => itemId !== id) : [...prev, id]
    );
  }, []);

  const handleProgressUpdate = useCallback(
    (item: CatalogItem, progress: number, season = 1, episode = 1) => {
      setWatchProgress((prev) =>
        upsertWatchProgress(prev, item.type, item.id, progress, season, episode)
      );
    },
    []
  );

  const handlePlay = useCallback((item: CatalogItem, season = 1, episode = 1) => {
    clearHoverTimers();
    setHoverPreview(null);
    prefetchCinejoyArabic(item, season, episode);
    setActiveProvider("p3");
    setActiveSubLang("ar");
    setPlaySeason(season);
    setPlayEpisode(episode);
    setPlayingItem(item);
    setWatchProgress((prev) =>
      upsertWatchProgress(prev, item.type, item.id, 0.06, season, episode)
    );
  }, [clearHoverTimers]);

  const handleOpenInfo = useCallback((item: CatalogItem) => {
    clearHoverTimers();
    setHoverPreview(null);
    const entry = watchProgress[`${item.type}:${item.id}`];
    prefetchCinejoyArabic(item, entry?.season ?? 1, entry?.episode ?? 1);
    setDetailsItem(item);
  }, [watchProgress, clearHoverTimers]);

  const handleOpenDownload = useCallback(
    (item: CatalogItem, season = 1, episode = 1) => {
      if (!SHOW_DOWNLOADS) return;
      clearHoverTimers();
      setHoverPreview(null);
      setDownloadState({ item, season, episode });
    },
    [clearHoverTimers]
  );

  const handleProfileChange = useCallback((next: UserProfilePrefs) => {
    saveUserProfile(next);
    setUserProfile(next);
  }, []);

  const handleRemoveHistory = useCallback((type: "movie" | "tv", id: string) => {
    setWatchProgress((prev) => removeWatchProgressEntry(prev, type, id));
  }, []);

  const handleClearHistory = useCallback(() => {
    setWatchProgress(clearAllWatchProgress());
  }, []);

  const handleCardHoverEnter = useCallback(
    (item: CatalogItem, rect: DOMRect) => {
      if (typeof window === "undefined") return;
      if (!window.matchMedia?.("(hover: hover) and (pointer: fine)").matches) return;
      if (playingItem || detailsItem || downloadState || guideOpen || adBlockOpen) return;
      if (hoverLeaveTimerRef.current !== null) {
        window.clearTimeout(hoverLeaveTimerRef.current);
        hoverLeaveTimerRef.current = null;
      }
      if (hoverEnterTimerRef.current !== null) {
        window.clearTimeout(hoverEnterTimerRef.current);
      }
      hoverEnterTimerRef.current = window.setTimeout(() => {
        hoverEnterTimerRef.current = null;
        setHoverPreview({
          item,
          rect: {
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height,
          },
        });
      }, 180);
    },
    [playingItem, detailsItem, downloadState, guideOpen, adBlockOpen]
  );

  const handleCardHoverLeave = useCallback(() => {
    if (hoverEnterTimerRef.current !== null) {
      window.clearTimeout(hoverEnterTimerRef.current);
      hoverEnterTimerRef.current = null;
    }
    if (hoverLeaveTimerRef.current !== null) {
      window.clearTimeout(hoverLeaveTimerRef.current);
    }
    hoverLeaveTimerRef.current = window.setTimeout(() => {
      hoverLeaveTimerRef.current = null;
      setHoverPreview(null);
    }, 120);
  }, []);

  const handlePreviewMouseEnter = useCallback(() => {
    if (hoverLeaveTimerRef.current !== null) {
      window.clearTimeout(hoverLeaveTimerRef.current);
      hoverLeaveTimerRef.current = null;
    }
  }, []);

  const cycleShieldMode = useCallback(() => {
    // Anti-pub ON · Strict stays permanently enabled for all users
  }, []);

  const handleSharePlatform = useCallback(async () => {
    const shareData = {
      title: "TV-BADR — Film & Streaming",
      text: t.footer.shareText,
      url: SHARE_URL,
    };
    const markCopied = () => {
      setShareCopied(true);
      if (shareTimerRef.current !== null) window.clearTimeout(shareTimerRef.current);
      shareTimerRef.current = window.setTimeout(() => setShareCopied(false), 2200);
    };

    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share(shareData);
        return;
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;
      }
    }
    const ok = await copyToClipboard(SHARE_URL);
    if (ok) markCopied();
  }, [t.footer.shareText]);

  const handleSubLangChange = useCallback(() => {
    setActiveSubLang("ar");
  }, []);

  const toggleSearch = () => {
    if (searchOpen) {
      setSearchOpen(false);
      setSearchQuery("");
    } else {
      setSearchOpen(true);
      window.setTimeout(() => searchInputRef.current?.focus(), 60);
    }
  };

  return (
    <div className="min-h-screen bg-[#0b0b0e] text-[#f4f4f5]">
      <div className={playingItem ? "invisible pointer-events-none" : ""}>
      {/* Sticky Header — solid crisp glass without expensive blur-xl on Smart TVs */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#0b0b0e]">
        <div className="mx-auto flex h-14 w-[min(1440px,96%)] items-center justify-between gap-2.5 md:h-16 lg:gap-3.5 xl:gap-4">
          {/* Left zone: Brand + Desktop inline nav */}
          <div className="flex min-w-0 shrink-0 items-center gap-4 xl:gap-5">
            <BrandLogo onClick={() => window.location.reload()} />

            {/* Desktop nav (inline) */}
            <nav
              className="hidden items-center gap-1 md:flex xl:gap-1.5"
              aria-label={t.navAria}
            >
              {NAV_ITEMS.map((nav) => {
                const active = activeNav === nav.key;
                return (
                  <button
                    key={nav.key}
                    type="button"
                    onClick={() => navigate(nav.key)}
                    className={`min-h-[34px] shrink-0 cursor-pointer whitespace-nowrap rounded-md border-0 px-2.5 py-1 text-[0.83rem] font-semibold transition-colors xl:px-3 xl:text-[0.85rem] ${
                      active
                        ? "bg-[#e50914] text-white"
                        : "bg-transparent text-zinc-300 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    {t.nav[nav.key]}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Mobile right actions: FR | EN | AR switcher + search button */}
          <div className="flex shrink-0 items-center gap-1.5 md:hidden">
            <div
              role="group"
              aria-label={t.langAria}
              dir="ltr"
              className="flex h-8 shrink-0 items-center overflow-hidden rounded-full border border-white/15 bg-[#15151c] p-0.5"
            >
              {LANG_OPTIONS.map((opt) => {
                const active = lang === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    aria-pressed={active}
                    title={opt.title}
                    onClick={() => setLang(opt.key)}
                    className={`h-full cursor-pointer rounded-full border-0 px-2 text-[0.65rem] font-extrabold uppercase tracking-[0.04em] transition-colors ${
                      active
                        ? "bg-[#e50914] text-white"
                        : "bg-transparent text-zinc-400 hover:text-white"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={toggleSearch}
              aria-label={searchOpen ? t.searchClose : t.searchOpen}
              className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/12 bg-white/[0.06] text-zinc-100 transition-colors hover:bg-white/15"
            >
              {searchOpen ? <X className="h-[17px] w-[17px]" /> : <Search className="h-[17px] w-[17px]" />}
            </button>
          </div>

          {/* Search Bar + FR | EN | AR Selector (Desktop) */}
          <div className="relative hidden min-w-[180px] max-w-[390px] flex-1 md:flex md:items-center md:gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400 ltr:left-3 rtl:right-3" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.searchPlaceholder}
                aria-label={t.searchAria}
                className="min-h-[38px] w-full rounded-lg border border-white/15 bg-[#16161c] text-[0.84rem] text-white placeholder-zinc-500 outline-none transition-colors focus:border-[#e50914] ltr:pl-9 ltr:pr-8 rtl:pl-8 rtl:pr-9"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label={t.searchClear}
                  className="absolute top-1/2 -translate-y-1/2 cursor-pointer border-0 bg-transparent p-0.5 text-zinc-400 hover:text-white ltr:right-2.5 rtl:left-2.5"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <div
              role="group"
              aria-label={t.langAria}
              dir="ltr"
              className="flex h-[38px] shrink-0 items-center overflow-hidden rounded-lg border border-white/15 bg-[#16161c] p-0.5"
            >
              {LANG_OPTIONS.map((opt) => {
                const active = lang === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    aria-pressed={active}
                    title={opt.title}
                    onClick={() => setLang(opt.key)}
                    className={`h-full cursor-pointer rounded-[6px] border-0 px-2 text-[0.69rem] font-extrabold uppercase tracking-[0.04em] transition-colors ${
                      active
                        ? "bg-[#e50914] text-white"
                        : "bg-transparent text-zinc-400 hover:text-white"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right zone: Desktop 3D glassmorphic streaming platform badges */}
          <PlatformHeaderBar
            activePlatform={activePlatform}
            lang={lang}
            onSelect={(platform) => {
              setActivePlatform(platform);
              window.scrollTo({ top: 0 });
            }}
          />
        </div>

        {/* Expandable Search Bar (Mobile) */}
        {searchOpen && (
          <div className="border-t border-white/[0.06] bg-[#0e0e12] py-2.5 md:hidden">
            <div className="mx-auto w-[min(1440px,96%)]">
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.searchPlaceholderMobile}
                aria-label={t.searchAria}
                className="min-h-[40px] w-full rounded-lg border border-white/15 bg-[#16161c] px-3.5 text-[0.88rem] text-white placeholder-zinc-500 outline-none transition-colors focus:border-[#e50914]"
              />
            </div>
          </div>
        )}
      </header>

      <main className="pb-16 md:pb-14">
        {/* Mobile/tablet platform slider — scrolls away cleanly instead of blocking covers while scrolling */}
        {!isProfileView && (
          <div
            className={`relative z-20 lg:hidden ${
              showHero
                ? "-mb-[88px] pt-1.5 sm:-mb-[94px]"
                : "bg-[#0b0b0e] pb-1 pt-1.5"
            }`}
          >
            <PlatformMobileBar
              activePlatform={activePlatform}
              lang={lang}
              onSelect={(platform) => {
                setActivePlatform(platform);
                window.scrollTo({ top: 0 });
              }}
            />
          </div>
        )}

        {/* Hero Banner on Home */}
        {showHero && (
          <HeroCarousel
            slides={heroSlides}
            watchlist={watchlist}
            paused={Boolean(playingItem || downloadState || detailsItem || showIntro)}
            hasTopBar
            lang={lang}
            onPlay={handlePlay}
            onInfo={handleOpenInfo}
            onDownload={(it) => handleOpenDownload(it)}
            onToggleSave={handleToggleSave}
          />
        )}

        {/* Genre filter bar matching clean dark aesthetic */}
        {!isProfileView && (
        <div className="mx-auto w-[min(1440px,96%)] pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="no-scrollbar row-scroller flex items-center gap-1.5 overflow-x-auto pb-1">
              {showBackButton && (
                <button
                  type="button"
                  onClick={handleBack}
                  className="mr-1 min-h-[32px] shrink-0 cursor-pointer whitespace-nowrap rounded-md border border-white/15 bg-[#17171d] px-2.5 text-[0.78rem] font-semibold text-white transition-colors hover:border-white/35"
                >
                  {t.back}
                </button>
              )}
              {GENRES.map((genre) => {
                const active = activeGenre === genre;
                return (
                  <button
                    key={genre}
                    type="button"
                    onClick={() => setActiveGenre(genre)}
                    className={`min-h-[32px] shrink-0 cursor-pointer whitespace-nowrap rounded-md border px-3 text-[0.78rem] font-semibold transition-colors ${
                      active
                        ? "border-[#e50914] bg-[#e50914] text-white"
                        : "border-white/10 bg-[#15151a] text-zinc-300 hover:border-white/30 hover:text-white"
                    }`}
                  >
                    {translateGenre(genre, lang)}
                  </button>
                );
              })}
            </div>
            <div className="flex w-full flex-wrap items-center justify-between gap-2 sm:w-auto sm:justify-end">
              <button
                type="button"
                onClick={() => setGuideOpen(true)}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-[#e50914]/45 bg-[#e50914]/14 px-2.5 py-1.5 text-[0.7rem] font-semibold text-zinc-100 shadow-[0_6px_18px_rgba(0,0,0,0.28)] transition-colors hover:border-[#e50914]/75 hover:bg-[#e50914]/25 hover:text-white sm:px-3 sm:text-[0.72rem]"
              >
                <Info className="h-[13px] w-[13px] shrink-0 text-[#ff4d57]" aria-hidden="true" />
                <span>{t.guideBtn}</span>
              </button>

              <div
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/[0.11] bg-[linear-gradient(180deg,rgba(255,255,255,0.07)_0%,rgba(14,14,18,0.94)_100%)] px-2.5 py-1.5 text-[0.7rem] tabular-nums tracking-[0.03em] text-[#b4b8c2] shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_8px_24px_rgba(0,0,0,0.35)] sm:gap-2 sm:px-3 sm:text-[0.75rem] sm:tracking-[0.04em]"
                aria-label={t.statsAria}
              >
                <span className="inline-flex items-center gap-1 whitespace-nowrap sm:gap-1.5">
                  <Film className="h-[13px] w-[13px] text-[#e50914]/90" aria-hidden="true" />
                  <strong className="font-bold text-[#f8fafc]">
                    {catalogCounts.movies.toLocaleString(getLocaleCode(lang))}
                  </strong>
                  <span className="text-[0.62rem] uppercase tracking-[0.08em] text-[#8f95a3] sm:text-[0.68rem]">
                    {t.movies}
                  </span>
                </span>

                <span
                  className="h-3 w-px bg-gradient-to-b from-transparent via-white/25 to-transparent"
                  aria-hidden="true"
                />

                <span className="inline-flex items-center gap-1 whitespace-nowrap sm:gap-1.5">
                  <Tv className="h-[13px] w-[13px] text-[#e50914]/90" aria-hidden="true" />
                  <strong className="font-bold text-[#f8fafc]">
                    {catalogCounts.tvs.toLocaleString(getLocaleCode(lang))}
                  </strong>
                  <span className="text-[0.62rem] uppercase tracking-[0.08em] text-[#8f95a3] sm:text-[0.68rem]">
                    {t.series}
                  </span>
                </span>

                <span className="hidden items-center gap-1.5 whitespace-nowrap border-[#e50914]/30 text-[0.68rem] font-semibold text-zinc-300 ltr:border-l ltr:pl-2 rtl:border-r rtl:pr-2 md:inline-flex">
                  {catalogCounts.total.toLocaleString(getLocaleCode(lang))} {t.titles}
                </span>
              </div>
            </div>
          </div>
        </div>
        )}

        {/* User Profile & Watch History Timeline View */}
        {isProfileView ? (
          <ProfileView
            lang={lang}
            profile={userProfile}
            allItemsByKey={byKey}
            progressMap={watchProgress}
            watchlist={watchlist}
            top10Keys={top10Set}
            onProfileChange={handleProfileChange}
            onPlay={handlePlay}
            onInfo={handleOpenInfo}
            onToggleSave={handleToggleSave}
            onDownload={(it) => handleOpenDownload(it)}
            onRemoveHistory={handleRemoveHistory}
            onClearHistory={handleClearHistory}
            onBrowseHome={() => navigate("all")}
          />
        ) : showStackedRows ? (
          <div>
            {activeNav === "all" && continueWatchingItems.length > 0 && (
              <ContentRow
                title={t.rows.continueWatching}
                items={continueWatchingItems}
                watchlist={watchlist}
                top10Keys={top10Set}
                lang={lang}
                progressMap={watchProgress}
                priority
                onPlay={handlePlay}
                onInfo={handleOpenInfo}
                onToggleSave={handleToggleSave}
                onDownload={(it) => handleOpenDownload(it)}
                onSeeAll={() => navigate("profile")}
                onHoverEnter={handleCardHoverEnter}
                onHoverLeave={handleCardHoverLeave}
              />
            )}

            {releases2026Items.length > 0 && (
              <ContentRow
                title={t.rows.releases2026}
                items={releases2026Items}
                watchlist={watchlist}
                top10Keys={top10Set}
                lang={lang}
                progressMap={watchProgress}
                rankMap={top10RankMap}
                priority={continueWatchingItems.length === 0}
                onPlay={handlePlay}
                onInfo={handleOpenInfo}
                onToggleSave={handleToggleSave}
                onDownload={(it) => handleOpenDownload(it)}
                onHoverEnter={handleCardHoverEnter}
                onHoverLeave={handleCardHoverLeave}
              />
            )}

            {activeNav === "all" && (
              <ContentRow
                title={t.rows.top10}
                items={top10Items}
                watchlist={watchlist}
                top10Keys={top10Set}
                lang={lang}
                progressMap={watchProgress}
                rankMap={top10RankMap}
                priority={releases2026Items.length === 0}
                onPlay={handlePlay}
                onInfo={handleOpenInfo}
                onToggleSave={handleToggleSave}
                onDownload={(it) => handleOpenDownload(it)}
                onHoverEnter={handleCardHoverEnter}
                onHoverLeave={handleCardHoverLeave}
              />
            )}

            <ContentRow
              title={
                activeNav === "movie"
                  ? t.rows.trendingMovie
                  : activeNav === "tv"
                    ? t.rows.trendingTv
                    : t.rows.trendingAll
              }
              items={trendingItems}
              watchlist={watchlist}
              top10Keys={top10Set}
              lang={lang}
              progressMap={watchProgress}
              rankMap={top10RankMap}
              onPlay={handlePlay}
              onInfo={handleOpenInfo}
              onToggleSave={handleToggleSave}
              onDownload={(it) => handleOpenDownload(it)}
              onHoverEnter={handleCardHoverEnter}
              onHoverLeave={handleCardHoverLeave}
            />

            {arabicRowItems.length > 0 && (
              <ContentRow
                title={t.rows.arabicRow}
                items={arabicRowItems}
                watchlist={watchlist}
                top10Keys={top10Set}
                lang={lang}
                progressMap={watchProgress}
                onPlay={handlePlay}
                onInfo={handleOpenInfo}
                onToggleSave={handleToggleSave}
                onDownload={(it) => handleOpenDownload(it)}
                onSeeAll={() => setActivePlatform("shahid")}
                onHoverEnter={handleCardHoverEnter}
                onHoverLeave={handleCardHoverLeave}
              />
            )}

            {activeNav === "all" && savedItems.length > 0 && (
              <ContentRow
                title={t.rows.myList}
                items={savedItems}
                watchlist={watchlist}
                top10Keys={top10Set}
                lang={lang}
                progressMap={watchProgress}
                onPlay={handlePlay}
                onInfo={handleOpenInfo}
                onToggleSave={handleToggleSave}
                onDownload={(it) => handleOpenDownload(it)}
                onSeeAll={() => navigate("saved")}
                onHoverEnter={handleCardHoverEnter}
                onHoverLeave={handleCardHoverLeave}
              />
            )}

            {activeNav === "all" && seriesRowItems.length > 0 && (
              <ContentRow
                title={t.rows.seriesRow}
                items={seriesRowItems}
                watchlist={watchlist}
                top10Keys={top10Set}
                lang={lang}
                progressMap={watchProgress}
                onPlay={handlePlay}
                onInfo={handleOpenInfo}
                onToggleSave={handleToggleSave}
                onDownload={(it) => handleOpenDownload(it)}
                onSeeAll={() => navigate("tv")}
                onHoverEnter={handleCardHoverEnter}
                onHoverLeave={handleCardHoverLeave}
              />
            )}

            {releases2026Items.length === 0 && (
              <ContentRow
                title={
                  activeNav === "movie"
                    ? t.rows.newestMovie
                    : activeNav === "tv"
                      ? t.rows.newestTv
                      : t.rows.newestAll
                }
                items={newestItems}
                watchlist={watchlist}
                top10Keys={top10Set}
                lang={lang}
                progressMap={watchProgress}
                rankMap={top10RankMap}
                onPlay={handlePlay}
                onInfo={handleOpenInfo}
                onToggleSave={handleToggleSave}
                onDownload={(it) => handleOpenDownload(it)}
                onHoverEnter={handleCardHoverEnter}
                onHoverLeave={handleCardHoverLeave}
              />
            )}

            {genreRows.map((row) => (
              <ContentRow
                key={row.genre}
                title={row.title}
                items={row.items}
                watchlist={watchlist}
                top10Keys={top10Set}
                lang={lang}
                progressMap={watchProgress}
                rankMap={top10RankMap}
                onPlay={handlePlay}
                onInfo={handleOpenInfo}
                onToggleSave={handleToggleSave}
                onDownload={(it) => handleOpenDownload(it)}
                onSeeAll={() => setActiveGenre(row.genre)}
                onHoverEnter={handleCardHoverEnter}
                onHoverLeave={handleCardHoverLeave}
              />
            ))}
          </div>
        ) : (
          /* Filtered widescreen 16:9 grid (Search, Genre filter, or Ma liste) */
          <section className="mx-auto w-[min(1440px,96%)] pt-5">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="m-0 text-[1.25rem] font-extrabold tracking-[-0.02em] text-white sm:text-[1.45rem]">
                {isSearching
                  ? isPlatformFiltered
                    ? `${activePlatformLabel} · « ${searchQuery.trim()} »`
                    : `${t.resultsFor} « ${searchQuery.trim()} »`
                  : activeNav === "saved"
                    ? t.nav.saved
                    : isPlatformFiltered && activeGenre !== "Tout"
                      ? `${activePlatformLabel} · ${t.rows.genres[activeGenre] ?? translateGenre(activeGenre, lang)}`
                      : isPlatformFiltered
                        ? activePlatformLabel
                        : t.rows.genres[activeGenre] ?? translateGenre(activeGenre, lang)}
              </h2>
              <span className="text-[0.8rem] tabular-nums text-zinc-400">
                {filteredGridItems.length.toLocaleString(getLocaleCode(lang))}{" "}
                {filteredGridItems.length > 1 ? t.titles : t.titleSingular}
                {totalPages > 1 ? ` · Page ${safePage}/${totalPages}` : ""}
              </span>
            </div>

            {filteredGridItems.length === 0 ? (
              <p className="py-12 text-center text-[0.9rem] text-zinc-400">
                {activeNav === "saved" ? t.emptySaved : t.emptySearch}
              </p>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                  {visibleGridItems.map((item) => {
                    const key = `${item.type}:${item.id}`;
                    const rankNumber = top10RankMap.get(key);
                    const isTop10 =
                      Boolean(rankNumber) ||
                      top10Set.has(key) ||
                      parseFloat(item.rating) >= 8.6;
                    const isRecent = item.year >= 2022;
                    return (
                      <LandscapeCard
                        key={key}
                        item={item}
                        isTop10={isTop10}
                        isRecent={isRecent}
                        isSaved={watchlist.includes(item.id)}
                        lang={lang}
                        progressEntry={watchProgress[key]}
                        rankNumber={rankNumber}
                        onPlay={handlePlay}
                        onInfo={handleOpenInfo}
                        onToggleSave={handleToggleSave}
                        onDownload={(it) => handleOpenDownload(it)}
                        onHoverEnter={handleCardHoverEnter}
                        onHoverLeave={handleCardHoverLeave}
                      />
                    );
                  })}
                </div>

                {/* Numbered Pages Pagination */}
                {totalPages > 1 && (
                  <nav
                    aria-label="Pagination"
                    className="mt-8 flex flex-wrap items-center justify-center gap-1.5"
                  >
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => goToPage(safePage - 1)}
                      aria-label={t.prevPageAria}
                      className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-md border border-white/15 bg-[#16161d] px-2.5 text-[0.8rem] font-semibold text-zinc-200 transition-colors hover:border-white/40 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ChevronLeft className="h-4 w-4" />
                      <span className="hidden sm:inline">{t.prev}</span>
                    </button>

                    {getPageNumbers(safePage, totalPages).map((entry, idx) =>
                      entry === "..." ? (
                        <span
                          key={`dots-${idx}`}
                          className="px-1.5 text-[0.82rem] text-zinc-500"
                        >
                          …
                        </span>
                      ) : (
                        <button
                          key={entry}
                          type="button"
                          onClick={() => goToPage(entry)}
                          aria-current={entry === safePage ? "page" : undefined}
                          className={`h-9 min-w-[36px] cursor-pointer rounded-md border px-2 text-[0.8rem] font-bold tabular-nums transition-colors ${
                            entry === safePage
                              ? "border-[#e50914] bg-[#e50914] text-white"
                              : "border-white/12 bg-[#14141b] text-zinc-300 hover:border-white/35 hover:text-white"
                          }`}
                        >
                          {entry}
                        </button>
                      )
                    )}

                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() => goToPage(safePage + 1)}
                      aria-label={t.nextPageAria}
                      className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-md border border-white/15 bg-[#16161d] px-2.5 text-[0.8rem] font-semibold text-zinc-200 transition-colors hover:border-white/40 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <span className="hidden sm:inline">{t.next}</span>
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </nav>
                )}
              </>
            )}
          </section>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-white/[0.08] bg-[#07070a] pb-24 pt-8 text-[0.78rem] text-zinc-400 md:py-8">
        <div className="mx-auto w-[min(1440px,96%)] space-y-5">
          {/* Brand home/refresh button + Developer credit */}
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={() => {
                window.scrollTo({ top: 0 });
                if (
                  window.location.pathname === "/" &&
                  !window.location.search &&
                  !window.location.hash
                ) {
                  window.location.reload();
                } else {
                  window.location.assign("/");
                }
              }}
              aria-label={t.footer.homeAria}
              title={t.footer.homeTitle}
              className="inline-flex cursor-pointer items-center gap-2.5 rounded-lg border border-transparent bg-transparent p-1 text-left transition-opacity hover:opacity-85 focus-visible:border-white/25 focus-visible:outline-none"
            >
              <img
                src="/icon-64.png"
                alt="TV-BADR"
                width={32}
                height={32}
                decoding="async"
                className="h-8 w-8 shrink-0 rounded-[7px] border border-[#24242c]"
              />
              <BrandLogo compact />
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSharePlatform}
                title={`${t.footer.shareTitle} ${SHARE_URL}`}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-[#14141b] px-3 py-2 text-[0.76rem] font-semibold text-zinc-100 transition-colors hover:border-[#e50914]/60 hover:bg-[#e50914]/15 hover:text-white"
              >
                {shareCopied ? (
                  <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                ) : (
                  <Share2 className="h-3.5 w-3.5 shrink-0 text-[#e50914]" />
                )}
                <span>{shareCopied ? t.footer.copied : t.footer.share}</span>
              </button>
              <button
                type="button"
                onClick={() => setAdBlockOpen(true)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[0.76rem] font-semibold text-emerald-300 transition-colors hover:border-emerald-400/60 hover:bg-emerald-500/20"
              >
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                <span>{t.footer.adBlock}</span>
              </button>
              <a
                href="https://www.instagram.com/BouzalmatBadr/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-white/10 bg-[#101015] px-3.5 py-2 text-[0.78rem] text-zinc-300 no-underline transition-colors hover:border-[#e50914]/60 hover:text-white"
              >
                <span className="font-medium text-zinc-400">{t.footer.developer}</span>
                <span className="font-bold text-[#e50914] hover:underline">
                  @BouzalmatBadr
                </span>
              </a>
            </div>
          </div>

          {/* Concise copyright notice */}
          <div className="border-t border-white/[0.06] pt-4 text-[0.73rem] leading-relaxed text-zinc-500">
            <p className="m-0 font-semibold text-zinc-300">{t.footer.copyright}</p>
            <p className="mt-1.5 max-w-[95ch]">{t.footer.legal}</p>
          </div>
        </div>
      </footer>

      {/* Pro App-Grade Fixed Bottom Navigation Bar (Mobile only — 5 tabs including Profile) */}
      <nav
        aria-label={t.mobileNavAria}
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-white/10 bg-[#09090d] pb-[max(0.45rem,env(safe-area-inset-bottom))] pt-1.5 md:hidden"
      >
        {NAV_ITEMS.map((nav) => {
          const active = activeNav === nav.key;
          const Icon =
            nav.key === "all"
              ? Home
              : nav.key === "movie"
                ? Film
                : nav.key === "tv"
                  ? Tv
                  : nav.key === "saved"
                    ? Bookmark
                    : User;
          return (
            <button
              key={nav.key}
              type="button"
              onClick={() => navigate(nav.key)}
              aria-current={active ? "page" : undefined}
              className={`relative flex min-h-[46px] cursor-pointer flex-col items-center justify-center gap-0.5 border-0 bg-transparent px-1 transition-colors ${
                active ? "text-[#e50914]" : "text-zinc-400 active:text-white"
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute -top-1.5 h-[2px] w-8 rounded-full bg-[#e50914]"
                />
              )}
              <Icon className="h-[20px] w-[20px]" strokeWidth={active ? 2.4 : 1.9} />
              <span className={`text-[10px] tracking-tight ${active ? "font-bold" : "font-medium"}`}>
                {t.nav[nav.key]}
              </span>
            </button>
          );
        })}
      </nav>
      </div>

      {/* Full-Screen Theater Overlay */}
      <TheaterPlayer
        item={playingItem}
        season={playSeason}
        episode={playEpisode}
        activeProvider={activeProvider}
        activeServer={activeServer}
        activeSubLang={activeSubLang}
        shieldMode={shieldMode}
        lang={lang}
        progressMap={watchProgress}
        onSeasonChange={setPlaySeason}
        onEpisodeChange={setPlayEpisode}
        onProviderChange={(provider) => {
          setActiveProvider(provider);
          if (provider === "p3") setActiveSubLang("ar");
        }}
        onServerChange={setActiveServer}
        onSubLangChange={handleSubLangChange}
        onShieldModeCycle={cycleShieldMode}
        onProgressUpdate={handleProgressUpdate}
        onOpenDownload={handleOpenDownload}
        onClose={() => setPlayingItem(null)}
      />

      {/* Download Sheet (hidden while SHOW_DOWNLOADS is false) */}
      {SHOW_DOWNLOADS && (
        <DownloadSheet
          item={downloadState?.item ?? null}
          initialSeason={downloadState?.season ?? 1}
          initialEpisode={downloadState?.episode ?? 1}
          lang={lang}
          onClose={() => setDownloadState(null)}
        />
      )}

      {/* Full Info Page (all films & series) */}
      <div className={playingItem ? "invisible pointer-events-none" : ""}>
        <DetailsPage
          item={detailsItem}
          allItems={allCatalogItems}
          watchlist={watchlist}
          top10Keys={top10Set}
          lang={lang}
          progressMap={watchProgress}
          onClose={() => setDetailsItem(null)}
          onPlay={handlePlay}
          onSelectItem={handleOpenInfo}
          onToggleSave={handleToggleSave}
          onDownload={handleOpenDownload}
          onSearchActor={(actor) => {
            setDetailsItem(null);
            setActiveNav("all");
            setActiveGenre("Tout");
            setSearchQuery(actor);
            setSearchOpen(true);
            window.scrollTo({ top: 0 });
          }}
        />
      </div>

      {/* Single Shared Floating Hover Zoom Preview Card (Desktop Fine Pointer Only) */}
      <HoverPreviewCard
        preview={hoverPreview}
        lang={lang}
        isSaved={hoverPreview ? watchlist.includes(hoverPreview.item.id) : false}
        progressEntry={
          hoverPreview
            ? watchProgress[`${hoverPreview.item.type}:${hoverPreview.item.id}`]
            : undefined
        }
        onMouseEnter={handlePreviewMouseEnter}
        onMouseLeave={handleCardHoverLeave}
        onPlay={handlePlay}
        onInfo={handleOpenInfo}
        onToggleSave={handleToggleSave}
        onDownload={(it) => handleOpenDownload(it)}
      />

      {/* Quick Usage Guide Modal */}
      <GuideSheet open={guideOpen} lang={lang} onClose={() => setGuideOpen(false)} />

      {/* Free Ad-Blocker Extension Modal */}
      <AdBlockSheet open={adBlockOpen} lang={lang} onClose={() => setAdBlockOpen(false)} />

      {/* Ultra-fast WebP Intro Splash */}
      {showIntro && <IntroSplash lang={lang} onDone={() => setShowIntro(false)} />}
    </div>
  );
}
