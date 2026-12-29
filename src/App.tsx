import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Download, Search, ShieldCheck, X } from "lucide-react";
import { AdBlockSheet } from "./components/AdBlockSheet";
import { BrandLogo } from "./components/BrandLogo";
import { ContentRow } from "./components/ContentRow";
import { DetailsPage } from "./components/DetailsPage";
import { DownloadSheet } from "./components/DownloadSheet";
import { HeroCarousel } from "./components/HeroCarousel";
import { IntroSplash } from "./components/IntroSplash";
import { LandscapeCard } from "./components/LandscapeCard";
import { TheaterPlayer } from "./components/TheaterPlayer";
import {
  CATALOG,
  FLOW_PROVIDERS,
  FLOW_SERVER_KEY,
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
  useBlockedCount,
  type ShieldMode,
} from "./utils/adShield";
import {
  getSavedArray,
  getSavedString,
  itemMatchesQuery,
  setSavedArray,
  setSavedString,
} from "./utils/stream";
import {
  loadWatchProgress,
  upsertWatchProgress,
  type WatchProgressMap,
} from "./utils/watchProgress";
import {
  fetchMoreFromFlow,
  loadExtraCatalog,
  loadSavedExtraItems,
  persistSavedExtraItems,
  searchLiveFlow,
} from "./utils/liveCatalog";

type NavKey = "all" | "movie" | "tv" | "saved";
const GRID_PAGE_SIZE = 50;
const ROW_MAX_ITEMS = 28;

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

const NAV_ITEMS: { key: NavKey; label: string }[] = [
  { key: "all", label: "Accueil" },
  { key: "movie", label: "Films" },
  { key: "tv", label: "Séries" },
  { key: "saved", label: "Ma liste" },
];

const GENRE_ROW_LABELS: Record<string, string> = {
  Action: "Action & Aventure",
  "Sci-Fi": "Sci-Fi & Futur",
  Thriller: "Thriller & Suspense",
  Crime: "Crime & Mafia",
  Drame: "Drame & Émotion",
  Animation: "Animation",
};

const ROW_GENRE_ORDER = ["Action", "Sci-Fi", "Thriller", "Crime", "Drame", "Animation"];

function rank2027Score(item: CatalogItem, isTop10: boolean, isHero: boolean): number {
  const rating = parseFloat(item.rating) || 0;
  const yearBonus =
    item.year >= 2024
      ? 6.0
      : item.year >= 2022
        ? 4.6
        : item.year >= 2019
          ? 3.0
          : item.year >= 2014
            ? 1.8
            : item.year >= 2008
              ? 1.0
              : 0;
  return yearBonus + rating * 1.15 + (isTop10 ? 1.8 : 0) + (isHero ? 2.4 : 0);
}


export default function App() {
  const [activeNav, setActiveNav] = useState<NavKey>("all");
  const [navStack, setNavStack] = useState<NavKey[]>([]);
  const [activeGenre, setActiveGenre] = useState<string>("Tout");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [searchOpen, setSearchOpen] = useState<boolean>(false);

  const [watchlist, setWatchlist] = useState<string[]>(() =>
    getSavedArray(WATCHLIST_KEY)
  );
  const [savedExtraMap, setSavedExtraMap] = useState<Record<string, CatalogItem>>(() =>
    loadSavedExtraItems()
  );
  const [extraCatalog, setExtraCatalog] = useState<CatalogItem[]>([]);
  const [liveCatalog, setLiveCatalog] = useState<CatalogItem[]>([]);
  const [liveSkipMovie, setLiveSkipMovie] = useState<number>(2500);
  const [liveSkipTv, setLiveSkipTv] = useState<number>(2500);
  const [liveLoadingMore, setLiveLoadingMore] = useState<boolean>(false);
  const [liveExhausted, setLiveExhausted] = useState<boolean>(false);
  const [liveSearchItems, setLiveSearchItems] = useState<CatalogItem[]>([]);
  const [liveSearchLoading, setLiveSearchLoading] = useState<boolean>(false);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [adBlockOpen, setAdBlockOpen] = useState<boolean>(false);

  const [watchProgress, setWatchProgress] = useState<WatchProgressMap>(() =>
    loadWatchProgress()
  );
  const [activeSubLang, setActiveSubLang] = useState<string>(() => {
    const saved = getSavedString(SUB_LANG_KEY, "ar");
    return ["ar", "fr", "en", "off"].includes(saved) ? saved : "ar";
  });
  const [activeFlowServer, setActiveFlowServer] = useState<string>(() => {
    const saved = getSavedString(FLOW_SERVER_KEY, "MAIN_1");
    return FLOW_PROVIDERS.some((p) => p.id === saved)
      ? saved
      : FLOW_PROVIDERS[0]?.id ?? "MAIN_1";
  });
  const [shieldMode] = useState<ShieldMode>("strict");

  const [activeProvider, setActiveProvider] = useState<"p1" | "p2">("p2");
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

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const blockedCount = useBlockedCount();

  // Global parent window.open anti-popup shield
  useEffect(() => {
    return installPopupGuard();
  }, []);

  // Lazy load full expanded catalog (5,400+ movies & series) after initial render
  useEffect(() => {
    let cancelled = false;
    loadExtraCatalog().then((items) => {
      if (!cancelled && items.length > 0) {
        setExtraCatalog(items);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist saved extra/live items so Ma liste survives page reload
  useEffect(() => {
    persistSavedExtraItems(savedExtraMap);
  }, [savedExtraMap]);

  // Reset grid pagination when switching filters/nav/search
  useEffect(() => {
    setCurrentPage(1);
  }, [activeNav, activeGenre, searchQuery]);

  const allCatalogItems = useMemo(() => {
    const map = new Map<string, CatalogItem>();
    for (const it of CATALOG) map.set(`${it.type}:${it.id}`, it);
    for (const it of extraCatalog) {
      const k = `${it.type}:${it.id}`;
      if (!map.has(k)) map.set(k, it);
    }
    for (const it of liveCatalog) {
      const k = `${it.type}:${it.id}`;
      if (!map.has(k)) map.set(k, it);
    }
    for (const it of Object.values(savedExtraMap)) {
      const k = `${it.type}:${it.id}`;
      if (!map.has(k)) map.set(k, it);
    }
    return Array.from(map.values());
  }, [extraCatalog, liveCatalog, savedExtraMap]);

  const byKey = useMemo(() => {
    const map = new Map<string, CatalogItem>();
    for (const it of allCatalogItems) {
      map.set(`${it.type}:${it.id}`, it);
    }
    return map;
  }, [allCatalogItems]);

  const allKeysSet = useMemo(() => new Set(byKey.keys()), [byKey]);
  const allKeysRef = useRef<Set<string>>(allKeysSet);
  allKeysRef.current = allKeysSet;

  // Live universal 1Flow/Cinemeta search (debounced) so ANY movie or series can be found
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setLiveSearchItems([]);
      setLiveSearchLoading(false);
      return;
    }
    const controller = new AbortController();
    setLiveSearchLoading(true);
    const timer = window.setTimeout(() => {
      searchLiveFlow(q, allKeysRef.current, controller.signal)
        .then((items) => {
          if (!controller.signal.aborted) {
            setLiveSearchItems(items);
            setLiveSearchLoading(false);
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setLiveSearchLoading(false);
          }
        });
    }, 350);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery]);

  const top10Set = useMemo(() => new Set(TOP_KEYS), []);
  const heroSet = useMemo(() => new Set(HERO_KEYS), []);

  const top10RankMap = useMemo(() => {
    const map = new Map<string, number>();
    TOP_KEYS.forEach((k, i) => map.set(k, i + 1));
    return map;
  }, []);

  const heroSlides = useMemo(
    () =>
      HERO_KEYS.map((k) => byKey.get(k)).filter((v): v is CatalogItem => Boolean(v)),
    [byKey]
  );

  const top10Items = useMemo(
    () =>
      TOP_KEYS.map((k) => byKey.get(k)).filter((v): v is CatalogItem => Boolean(v)),
    [byKey]
  );

  const savedItems = useMemo(
    () => allCatalogItems.filter((item) => watchlist.includes(item.id)),
    [allCatalogItems, watchlist]
  );

  // Scoped catalog for rows / grids
  const scopedItems = useMemo(() => {
    return allCatalogItems.filter((item) => {
      if (activeNav === "movie" && item.type !== "movie") return false;
      if (activeNav === "tv" && item.type !== "tv") return false;
      if (activeNav === "saved" && !watchlist.includes(item.id)) return false;
      return true;
    });
  }, [allCatalogItems, activeNav, watchlist]);

  // 2027 flagship trending mix (newest + highest rated across active scope)
  const trending2027Items = useMemo(() => {
    return [...scopedItems]
      .sort((a, b) => {
        const aKey = `${a.type}:${a.id}`;
        const bKey = `${b.type}:${b.id}`;
        const diff =
          rank2027Score(b, top10Set.has(bKey), heroSet.has(bKey)) -
          rank2027Score(a, top10Set.has(aKey), heroSet.has(aKey));
        return diff !== 0 ? diff : b.year - a.year;
      })
      .slice(0, ROW_MAX_ITEMS);
  }, [scopedItems, top10Set, heroSet]);

  // Strictly newest releases first, breaking ties by IMDb rating
  const newestItems = useMemo(() => {
    return [...scopedItems]
      .sort((a, b) => {
        if (b.year !== a.year) return b.year - a.year;
        return (parseFloat(b.rating) || 0) - (parseFloat(a.rating) || 0);
      })
      .slice(0, ROW_MAX_ITEMS);
  }, [scopedItems]);

  // Sort each genre row using 2027 flagship curation score (keep rows fast at 28 cards)
  const genreRows = useMemo(() => {
    return ROW_GENRE_ORDER.map((genre) => {
      const list = scopedItems
        .filter((it) => it.genre === genre)
        .sort((a, b) => {
          const aKey = `${a.type}:${a.id}`;
          const bKey = `${b.type}:${b.id}`;
          const diff =
            rank2027Score(b, top10Set.has(bKey), heroSet.has(bKey)) -
            rank2027Score(a, top10Set.has(aKey), heroSet.has(aKey));
          return diff !== 0 ? diff : b.year - a.year;
        })
        .slice(0, ROW_MAX_ITEMS);
      const suffix =
        activeNav === "movie" ? " · Films" : activeNav === "tv" ? " · Séries" : "";
      return {
        genre,
        title: `${GENRE_ROW_LABELS[genre] ?? genre}${suffix}`,
        items: list,
      };
    }).filter((row) => row.items.length > 0);
  }, [scopedItems, activeNav, top10Set, heroSet]);

  const seriesRowItems = useMemo(() => {
    if (activeNav !== "all") return [];
    return allCatalogItems
      .filter((it) => it.type === "tv")
      .sort((a, b) => {
        const aKey = `${a.type}:${a.id}`;
        const bKey = `${b.type}:${b.id}`;
        const diff =
          rank2027Score(b, top10Set.has(bKey), heroSet.has(bKey)) -
          rank2027Score(a, top10Set.has(aKey), heroSet.has(aKey));
        return diff !== 0 ? diff : b.year - a.year;
      })
      .slice(0, ROW_MAX_ITEMS);
  }, [allCatalogItems, activeNav, top10Set, heroSet]);

  const filteredGridItems = useMemo(() => {
    const q = searchQuery.trim();
    const local = scopedItems
      .filter((item) => {
        if (activeGenre !== "Tout" && item.genre !== activeGenre) return false;
        if (!itemMatchesQuery(item, q)) return false;
        return true;
      })
      .sort((a, b) => {
        const aKey = `${a.type}:${a.id}`;
        const bKey = `${b.type}:${b.id}`;
        const diff =
          rank2027Score(b, top10Set.has(bKey), heroSet.has(bKey)) -
          rank2027Score(a, top10Set.has(aKey), heroSet.has(aKey));
        return diff !== 0 ? diff : b.year - a.year;
      });
    if (!q || liveSearchItems.length === 0) return local;
    const seen = new Set(local.map((it) => `${it.type}:${it.id}`));
    const extraMatches = liveSearchItems.filter((it) => {
      if (activeNav === "movie" && it.type !== "movie") return false;
      if (activeNav === "tv" && it.type !== "tv") return false;
      if (activeGenre !== "Tout" && it.genre !== activeGenre) return false;
      const k = `${it.type}:${it.id}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    return [...local, ...extraMatches];
  }, [scopedItems, activeGenre, searchQuery, top10Set, heroSet, liveSearchItems, activeNav]);

  const totalPages = Math.max(1, Math.ceil(filteredGridItems.length / GRID_PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const visibleGridItems = useMemo(() => {
    const start = (safePage - 1) * GRID_PAGE_SIZE;
    return filteredGridItems.slice(start, start + GRID_PAGE_SIZE);
  }, [filteredGridItems, safePage]);

  const goToPage = useCallback((page: number) => {
    setCurrentPage(page);
    window.scrollTo({ top: 0, behavior: "smooth" });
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
  const showStackedRows =
    !isSearching && activeGenre === "Tout" && activeNav !== "saved";
  const showHero = activeNav === "all" && !isSearching && activeGenre === "Tout";
  const showBackButton =
    activeNav !== "all" || activeGenre !== "Tout" || isSearching;

  // Persist user preferences
  useEffect(() => {
    setSavedArray(WATCHLIST_KEY, watchlist);
  }, [watchlist]);

  useEffect(() => {
    setSavedString(SUB_LANG_KEY, activeSubLang);
  }, [activeSubLang]);

  useEffect(() => {
    setSavedString(FLOW_SERVER_KEY, activeFlowServer);
  }, [activeFlowServer]);

  useEffect(() => {
    setSavedString(SHIELD_MODE_KEY, shieldMode);
  }, [shieldMode]);

  // Body scroll lock while overlay is open
  useEffect(() => {
    const locked = Boolean(
      playingItem || downloadState || detailsItem || showIntro || adBlockOpen
    );
    document.body.style.overflow = locked ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [playingItem, downloadState, detailsItem, showIntro, adBlockOpen]);

  // Escape key closes overlays cleanly
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (adBlockOpen) {
        setAdBlockOpen(false);
      } else if (downloadState) {
        setDownloadState(null);
      } else if (playingItem) {
        setPlayingItem(null);
      } else if (detailsItem) {
        setDetailsItem(null);
      } else if (searchOpen) {
        setSearchOpen(false);
        setSearchQuery("");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [adBlockOpen, downloadState, playingItem, detailsItem, searchOpen]);

  const navigate = useCallback(
    (next: NavKey) => {
      if (next === activeNav) {
        setActiveGenre("Tout");
        setSearchQuery("");
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      setNavStack((prev) => [...prev, activeNav]);
      setActiveNav(next);
      setActiveGenre("Tout");
      window.scrollTo({ top: 0, behavior: "smooth" });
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
    if (navStack.length > 0) {
      const prev = navStack[navStack.length - 1];
      setNavStack((s) => s.slice(0, -1));
      setActiveNav(prev);
      setActiveGenre("Tout");
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    setActiveNav("all");
    setActiveGenre("Tout");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [isSearching, activeGenre, navStack]);

  const handleToggleSave = useCallback(
    (id: string) => {
      const isAdding = !watchlist.includes(id);
      if (isAdding) {
        const found =
          allCatalogItems.find((it) => it.id === id) ??
          liveSearchItems.find((it) => it.id === id);
        if (found && !CATALOG.some((c) => c.id === found.id && c.type === found.type)) {
          setSavedExtraMap((prev) => ({
            ...prev,
            [`${found.type}:${found.id}`]: found,
          }));
        }
      }
      setWatchlist((prev) =>
        prev.includes(id) ? prev.filter((itemId) => itemId !== id) : [...prev, id]
      );
    },
    [watchlist, allCatalogItems, liveSearchItems]
  );

  const handleLoadMoreFromFlow = useCallback(async () => {
    if (liveLoadingMore || liveExhausted) return;
    setLiveLoadingMore(true);
    try {
      const res = await fetchMoreFromFlow(liveSkipMovie, liveSkipTv, allKeysRef.current);
      if (res.items.length > 0) {
        setLiveCatalog((prev) => [...prev, ...res.items]);
      }
      setLiveSkipMovie(res.nextSkipMovie);
      setLiveSkipTv(res.nextSkipTv);
      if (res.exhausted) setLiveExhausted(true);
    } finally {
      setLiveLoadingMore(false);
    }
  }, [liveLoadingMore, liveExhausted, liveSkipMovie, liveSkipTv]);

  const handleProgressUpdate = useCallback(
    (item: CatalogItem, progress: number, season = 1, episode = 1) => {
      setWatchProgress((prev) =>
        upsertWatchProgress(prev, item.type, item.id, progress, season, episode)
      );
    },
    []
  );

  const handlePlay = useCallback((item: CatalogItem, season = 1, episode = 1) => {
    setActiveProvider("p2");
    setActiveFlowServer((prev) =>
      FLOW_PROVIDERS.some((p) => p.id === prev)
        ? prev
        : FLOW_PROVIDERS[0]?.id ?? "MAIN_1"
    );
    setPlaySeason(season);
    setPlayEpisode(episode);
    setPlayingItem(item);
    setWatchProgress((prev) =>
      upsertWatchProgress(prev, item.type, item.id, 0.06, season, episode)
    );
  }, []);

  const handleOpenInfo = useCallback((item: CatalogItem) => {
    setDetailsItem(item);
  }, []);

  const handleOpenDownload = useCallback(
    (item: CatalogItem, season = 1, episode = 1) => {
      setDownloadState({ item, season, episode });
    },
    []
  );

  const cycleShieldMode = useCallback(() => {
    // Anti-pub ON · Strict stays permanently enabled for all users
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
      {/* Top owner / credit bar */}
      <div className="border-b border-[#18181f] bg-[#07070a] text-[0.7rem] text-zinc-400 sm:text-[0.72rem]">
        <div className="mx-auto flex w-[min(1440px,96%)] flex-wrap items-center justify-center gap-x-4 gap-y-1 py-1.5 text-center sm:grid sm:grid-cols-3 sm:text-left">
          <span className="whitespace-nowrap sm:justify-self-start">
            <strong className="font-semibold text-white">© 2026 badr-tv</strong> · Tous
            droits réservés
          </span>
          <a
            href="https://www.instagram.com/BouzalmatBadr/"
            target="_blank"
            rel="noopener noreferrer"
            className="whitespace-nowrap text-zinc-300 no-underline transition-colors hover:text-white sm:justify-self-center"
          >
            Instagram :{" "}
            <span className="font-semibold text-[#e50914] hover:underline">
              @BouzalmatBadr
            </span>
          </a>
          <div className="flex items-center gap-2 sm:justify-self-end">
            <button
              type="button"
              onClick={() => setAdBlockOpen(true)}
              title="Anti-pub ON · Strict actif — cliquez pour installer une extension gratuite"
              className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[0.7rem] font-semibold text-emerald-400 transition-colors hover:border-emerald-400/50 hover:bg-emerald-500/20 sm:text-[0.72rem]"
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span>
                Anti-pub ON · Strict
                {blockedCount > 0 ? ` (${blockedCount})` : ""}
              </span>
              <Download className="ml-0.5 h-3 w-3 shrink-0 opacity-80" />
            </button>
          </div>
        </div>
      </div>

      {/* Sticky Header — 2 clean rows on mobile so every button & label stays fully visible */}
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-[#0b0b0e]/95 backdrop-blur-md">
        <div className="mx-auto flex w-[min(1440px,96%)] flex-col gap-2 py-2 md:h-16 md:flex-row md:items-center md:justify-between md:gap-3 md:py-0 xl:grid xl:grid-cols-[1fr_minmax(280px,420px)_1fr]">
          {/* Row 1 (Mobile) / Left zone (Desktop) */}
          <div className="flex w-full items-center justify-between gap-3 md:w-auto md:justify-start md:gap-5 xl:justify-self-start">
            <BrandLogo onClick={() => window.location.reload()} />

            {/* Desktop nav (inline) */}
            <nav
              className="hidden items-center gap-1.5 md:flex"
              aria-label="Navigation principale"
            >
              {NAV_ITEMS.map((nav) => {
                const active = activeNav === nav.key;
                return (
                  <button
                    key={nav.key}
                    type="button"
                    onClick={() => navigate(nav.key)}
                    className={`min-h-[34px] shrink-0 cursor-pointer whitespace-nowrap rounded-md border-0 px-3 py-1 text-[0.85rem] font-semibold transition-colors ${
                      active
                        ? "bg-[#e50914] text-white"
                        : "bg-transparent text-zinc-300 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    {nav.label}
                  </button>
                );
              })}
            </nav>

            {/* Mobile search toggle */}
            <button
              type="button"
              onClick={toggleSearch}
              aria-label={searchOpen ? "Fermer la recherche" : "Rechercher"}
              className="inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-[#16161b] px-3 text-[0.78rem] font-medium text-zinc-200 transition-colors hover:border-white/35 md:hidden"
            >
              {searchOpen ? (
                <>
                  <X className="h-4 w-4" />
                  <span>Fermer</span>
                </>
              ) : (
                <>
                  <Search className="h-4 w-4" />
                  <span>Rechercher</span>
                </>
              )}
            </button>
          </div>

          {/* Mobile Row 2: 4-column nav grid so all 4 buttons are 100% visible with no clipping */}
          <nav
            className="grid w-full grid-cols-4 gap-1.5 md:hidden"
            aria-label="Navigation mobile"
          >
            {NAV_ITEMS.map((nav) => {
              const active = activeNav === nav.key;
              return (
                <button
                  key={nav.key}
                  type="button"
                  onClick={() => navigate(nav.key)}
                  className={`min-h-[34px] w-full cursor-pointer whitespace-nowrap rounded-md border px-1 py-1 text-center text-[0.76rem] font-semibold transition-colors ${
                    active
                      ? "border-[#e50914] bg-[#e50914] text-white"
                      : "border-white/10 bg-[#15151b] text-zinc-200 active:bg-white/15"
                  }`}
                >
                  {nav.label}
                </button>
              );
            })}
          </nav>

          {/* Centered Search Bar (Desktop) */}
          <div className="relative hidden w-full max-w-[420px] flex-1 md:block xl:mx-auto xl:justify-self-center">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher un titre, réalisateur, année..."
              aria-label="Rechercher dans le catalogue"
              className="min-h-[38px] w-full rounded-lg border border-white/15 bg-[#16161c] pl-9 pr-8 text-[0.84rem] text-white placeholder-zinc-500 outline-none transition-colors focus:border-[#e50914]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Effacer la recherche"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer border-0 bg-transparent p-0.5 text-zinc-400 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Right spacer for balanced xl 3-column grid */}
          <div className="hidden xl:block" aria-hidden="true" />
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
                placeholder="Rechercher un titre, réalisateur, année, genre..."
                aria-label="Rechercher dans le catalogue"
                className="min-h-[40px] w-full rounded-lg border border-white/15 bg-[#16161c] px-3.5 text-[0.88rem] text-white placeholder-zinc-500 outline-none transition-colors focus:border-[#e50914]"
              />
            </div>
          </div>
        )}
      </header>

      <main className="pb-14">
        {/* Hero Banner on Home */}
        {showHero && (
          <HeroCarousel
            slides={heroSlides}
            watchlist={watchlist}
            paused={Boolean(playingItem || downloadState || detailsItem || showIntro)}
            onPlay={handlePlay}
            onInfo={handleOpenInfo}
            onDownload={(it) => handleOpenDownload(it)}
            onToggleSave={handleToggleSave}
          />
        )}

        {/* Genre filter bar matching clean dark aesthetic */}
        <div className="mx-auto w-[min(1440px,96%)] pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1">
              {showBackButton && (
                <button
                  type="button"
                  onClick={handleBack}
                  className="mr-1 min-h-[32px] shrink-0 cursor-pointer whitespace-nowrap rounded-md border border-white/15 bg-[#17171d] px-2.5 text-[0.78rem] font-semibold text-white transition-colors hover:border-white/35"
                >
                  ← Retour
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
                    {genre}
                  </button>
                );
              })}
            </div>
            <span className="hidden whitespace-nowrap text-[0.74rem] tabular-nums text-zinc-500 sm:inline">
              {catalogCounts.movies.toLocaleString("fr-FR")} films ·{" "}
              {catalogCounts.tvs.toLocaleString("fr-FR")} séries
            </span>
          </div>
        </div>

        {/* Stacked Netflix-style widescreen rows (matching user screenshots) */}
        {showStackedRows ? (
          <div>
            {activeNav === "all" && savedItems.length > 0 && (
              <ContentRow
                title="Ma liste"
                items={savedItems}
                watchlist={watchlist}
                top10Keys={top10Set}
                progressMap={watchProgress}
                onPlay={handlePlay}
                onInfo={handleOpenInfo}
                onToggleSave={handleToggleSave}
                onDownload={(it) => handleOpenDownload(it)}
                onSeeAll={() => navigate("saved")}
              />
            )}

            <ContentRow
              title={
                activeNav === "movie"
                  ? "Tendances Films 2027"
                  : activeNav === "tv"
                    ? "Tendances Séries 2027"
                    : "Tendances 2027"
              }
              items={trending2027Items}
              watchlist={watchlist}
              top10Keys={top10Set}
              progressMap={watchProgress}
              rankMap={top10RankMap}
              onPlay={handlePlay}
              onInfo={handleOpenInfo}
              onToggleSave={handleToggleSave}
              onDownload={(it) => handleOpenDownload(it)}
            />

            <ContentRow
              title={
                activeNav === "movie"
                  ? "Nouveautés Films"
                  : activeNav === "tv"
                    ? "Nouveautés Séries"
                    : "Nouveautés & Récents"
              }
              items={newestItems}
              watchlist={watchlist}
              top10Keys={top10Set}
              progressMap={watchProgress}
              rankMap={top10RankMap}
              onPlay={handlePlay}
              onInfo={handleOpenInfo}
              onToggleSave={handleToggleSave}
              onDownload={(it) => handleOpenDownload(it)}
            />

            {activeNav === "all" && (
              <ContentRow
                title="Top 10 Films"
                items={top10Items}
                watchlist={watchlist}
                top10Keys={top10Set}
                progressMap={watchProgress}
                rankMap={top10RankMap}
                onPlay={handlePlay}
                onInfo={handleOpenInfo}
                onToggleSave={handleToggleSave}
                onDownload={(it) => handleOpenDownload(it)}
              />
            )}

            {genreRows.map((row) => (
              <ContentRow
                key={row.genre}
                title={row.title}
                items={row.items}
                watchlist={watchlist}
                top10Keys={top10Set}
                progressMap={watchProgress}
                rankMap={top10RankMap}
                onPlay={handlePlay}
                onInfo={handleOpenInfo}
                onToggleSave={handleToggleSave}
                onDownload={(it) => handleOpenDownload(it)}
                onSeeAll={() => setActiveGenre(row.genre)}
              />
            ))}

            {activeNav === "all" && seriesRowItems.length > 0 && (
              <ContentRow
                title="Séries & Animes"
                items={seriesRowItems}
                watchlist={watchlist}
                top10Keys={top10Set}
                progressMap={watchProgress}
                onPlay={handlePlay}
                onInfo={handleOpenInfo}
                onToggleSave={handleToggleSave}
                onDownload={(it) => handleOpenDownload(it)}
                onSeeAll={() => navigate("tv")}
              />
            )}
          </div>
        ) : (
          /* Filtered widescreen 16:9 grid (Search, Genre filter, or Ma liste) */
          <section className="mx-auto w-[min(1440px,96%)] pt-5">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="m-0 text-[1.25rem] font-extrabold tracking-[-0.02em] text-white sm:text-[1.45rem]">
                {isSearching
                  ? `Résultats pour « ${searchQuery.trim()} »`
                  : activeNav === "saved"
                    ? "Ma liste"
                    : GENRE_ROW_LABELS[activeGenre] ?? activeGenre}
              </h2>
              <span className="text-[0.8rem] tabular-nums text-zinc-400">
                {filteredGridItems.length.toLocaleString("fr-FR")}{" "}
                {filteredGridItems.length > 1 ? "titres" : "titre"}
                {totalPages > 1 ? ` · Page ${safePage}/${totalPages}` : ""}
                {liveSearchLoading ? " · recherche…" : ""}
              </span>
            </div>

            {filteredGridItems.length === 0 ? (
              <p className="py-12 text-center text-[0.9rem] text-zinc-400">
                {liveSearchLoading
                  ? "Recherche dans tout le catalogue 1Flow…"
                  : activeNav === "saved"
                    ? "Votre liste est vide. Cliquez sur + sur un titre pour l'ajouter."
                    : "Aucun titre trouvé."}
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
                        progressEntry={watchProgress[key]}
                        rankNumber={rankNumber}
                        onPlay={handlePlay}
                        onInfo={handleOpenInfo}
                        onToggleSave={handleToggleSave}
                        onDownload={(it) => handleOpenDownload(it)}
                      />
                    );
                  })}
                </div>

                {/* Numbered Pages Pagination */}
                {(totalPages > 1 ||
                  (!isSearching && activeNav !== "saved" && !liveExhausted && safePage === totalPages)) && (
                  <nav
                    aria-label="Pagination"
                    className="mt-8 flex flex-wrap items-center justify-center gap-1.5"
                  >
                    {totalPages > 1 && (
                      <>
                        <button
                          type="button"
                          disabled={safePage <= 1}
                          onClick={() => goToPage(safePage - 1)}
                          aria-label="Page précédente"
                          className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-md border border-white/15 bg-[#16161d] px-2.5 text-[0.8rem] font-semibold text-zinc-200 transition-colors hover:border-white/40 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <ChevronLeft className="h-4 w-4" />
                          <span className="hidden sm:inline">Préc.</span>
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
                          aria-label="Page suivante"
                          className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-md border border-white/15 bg-[#16161d] px-2.5 text-[0.8rem] font-semibold text-zinc-200 transition-colors hover:border-white/40 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <span className="hidden sm:inline">Suiv.</span>
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </>
                    )}

                    {!isSearching &&
                      activeNav !== "saved" &&
                      !liveExhausted &&
                      safePage === totalPages && (
                        <button
                          type="button"
                          disabled={liveLoadingMore}
                          onClick={handleLoadMoreFromFlow}
                          className="ml-2 h-9 cursor-pointer rounded-md border border-[#e50914]/50 bg-[#e50914]/15 px-3 text-[0.78rem] font-bold text-white transition-colors hover:bg-[#e50914] disabled:cursor-wait disabled:opacity-60"
                        >
                          {liveLoadingMore ? "Chargement…" : "+ Suite 1Flow"}
                        </button>
                      )}
                  </nav>
                )}
              </>
            )}
          </section>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-white/[0.08] bg-[#07070a] py-8 text-[0.78rem] text-zinc-400">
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
              aria-label="Retour à l'accueil et actualiser TV-BADR"
              title="Retour à l'accueil et actualiser la page"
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
                onClick={() => setAdBlockOpen(true)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[0.76rem] font-semibold text-emerald-300 transition-colors hover:border-emerald-400/60 hover:bg-emerald-500/20"
              >
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                <span>Installer Anti-pub gratuit</span>
              </button>
              <a
                href="https://www.instagram.com/BouzalmatBadr/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-white/10 bg-[#101015] px-3.5 py-2 text-[0.78rem] text-zinc-300 no-underline transition-colors hover:border-[#e50914]/60 hover:text-white"
              >
                <span className="font-medium text-zinc-400">Développeur :</span>
                <span className="font-bold text-[#e50914] hover:underline">
                  @BouzalmatBadr
                </span>
              </a>
            </div>
          </div>

          {/* Professional copyright & intellectual property notice */}
          <div className="border-t border-white/[0.06] pt-4 text-[0.73rem] leading-relaxed text-zinc-500">
            <p className="m-0 font-semibold text-zinc-300">
              © 2026 badr-tv (TV-BADR) — Tous droits réservés.
            </p>
            <p className="mt-2 max-w-[110ch]">
              L&apos;ensemble de la conception graphique, de l&apos;architecture logicielle,
              du code source, de l&apos;identité visuelle, du logo TV-BADR, des interfaces
              utilisateur et des fonctionnalités intégrées à ce projet constitue une
              propriété intellectuelle protégée. Toute reproduction, copie, modification,
              redistribution, revente ou exploitation totale ou partielle, sous quelque
              forme ou procédé que ce soit, sans autorisation écrite préalable est
              strictement interdite et susceptible de poursuites conformément aux lois
              applicables en matière de droit d&apos;auteur et de propriété intellectuelle.
            </p>
            <p className="mt-2 max-w-[110ch]">
              TV-BADR n&apos;héberge aucun fichier vidéo sur ses propres serveurs et agit
              uniquement comme une interface d&apos;indexation et de navigation permettant
              l&apos;accès à des lecteurs et flux tiers disponibles publiquement sur Internet.
              Pour toute demande officielle, collaboration technique, signalement ou
              partenariat, vous pouvez nous contacter directement via le lien Instagram
              ci-dessus.
            </p>
          </div>
        </div>
      </footer>

      {/* Full-Screen Theater Overlay */}
      <TheaterPlayer
        item={playingItem}
        season={playSeason}
        episode={playEpisode}
        activeProvider={activeProvider}
        activeServer={activeServer}
        activeFlowServer={activeFlowServer}
        activeSubLang={activeSubLang}
        shieldMode={shieldMode}
        progressMap={watchProgress}
        onSeasonChange={setPlaySeason}
        onEpisodeChange={setPlayEpisode}
        onProviderChange={setActiveProvider}
        onServerChange={setActiveServer}
        onFlowServerChange={setActiveFlowServer}
        onSubLangChange={setActiveSubLang}
        onShieldModeCycle={cycleShieldMode}
        onProgressUpdate={handleProgressUpdate}
        onOpenDownload={handleOpenDownload}
        onClose={() => setPlayingItem(null)}
      />

      {/* Download Sheet (Direct 1Flow / Magnet) */}
      <DownloadSheet
        item={downloadState?.item ?? null}
        initialSeason={downloadState?.season ?? 1}
        initialEpisode={downloadState?.episode ?? 1}
        onClose={() => setDownloadState(null)}
      />

      {/* Full Info Page (all films & series) */}
      <DetailsPage
        item={detailsItem}
        allItems={allCatalogItems}
        watchlist={watchlist}
        top10Keys={top10Set}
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
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
      />

      {/* Free Ad-Blocker Extension Modal */}
      <AdBlockSheet open={adBlockOpen} onClose={() => setAdBlockOpen(false)} />

      {/* Smooth 1.5s 3D Intro Splash */}
      {showIntro && <IntroSplash onDone={() => setShowIntro(false)} />}
    </div>
  );
}
