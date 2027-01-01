import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  MAGNET_LIMIT,
  type CatalogItem,
  type DlDataPack,
} from "../data/catalog";
import {
  copyToClipboard,
  getHostLabel,
  loadDlData,
  loadMagnets,
  pad2,
  tvEpisodeCounts,
  type MagnetLoadResult,
} from "../utils/stream";
import { sanitizeExternalUrl } from "../utils/adShield";
import {
  detectLanguageBadges,
  fetchArabicSubtitleList,
  type ArabicSubtitleFile,
  type DetectedLangBadge,
} from "../utils/arabicSubs";

import { UI_COPY, type AppLang } from "../utils/i18n";

interface DownloadSheetProps {
  item: CatalogItem | null;
  initialSeason: number;
  initialEpisode: number;
  lang?: AppLang;
  onClose: () => void;
}

interface MagnetCacheEntry {
  loading: boolean;
  result: MagnetLoadResult | null;
  error: string;
}

interface SubsCacheEntry {
  loading: boolean;
  items: ArabicSubtitleFile[];
  error: string;
}

function LangBadges({ badges }: { badges: DetectedLangBadge[] }) {
  if (!badges.length) return null;
  return (
    <span className="mt-1 flex flex-wrap items-center gap-1">
      {badges.map((b) => (
        <span
          key={b.label}
          className={`inline-block rounded px-1.5 py-[1px] text-[0.62rem] font-bold tracking-[0.02em] ${
            b.tone === "ar"
              ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
              : b.tone === "multi"
                ? "bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/35"
                : b.tone === "fr"
                  ? "bg-blue-500/20 text-blue-300 ring-1 ring-blue-500/35"
                  : b.tone === "en"
                    ? "bg-zinc-500/25 text-zinc-200 ring-1 ring-white/15"
                    : "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/35"
          }`}
        >
          {b.label}
        </span>
      ))}
    </span>
  );
}

export function DownloadSheet({
  item,
  initialSeason,
  initialEpisode,
  lang = "fr",
  onClose,
}: DownloadSheetProps) {
  const dl = UI_COPY[lang].downloadSheet;
  const [tab, setTab] = useState<"direct" | "magnet" | "subs">("direct");
  const [season, setSeason] = useState(initialSeason || 1);
  const [episode, setEpisode] = useState(initialEpisode || 1);
  const [dlPack, setDlPack] = useState<DlDataPack | null>(null);
  const [dlError, setDlError] = useState("");
  const [dlLoading, setDlLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [magnetNotice, setMagnetNotice] = useState<string>("");
  const magnetCacheRef = useRef<Record<string, MagnetCacheEntry>>({});
  const subsCacheRef = useRef<Record<string, SubsCacheEntry>>({});
  const [, setCacheTick] = useState(0);

  const counts = useMemo(() => (item ? tvEpisodeCounts(item) : []), [item]);

  useEffect(() => {
    if (!item) return;
    setTab("direct");
    setSeason(Math.max(1, Math.min(initialSeason || 1, counts.length || 1)));
    setEpisode(initialEpisode || 1);
    setCopiedId(null);
    setMagnetNotice("");
  }, [item, initialSeason, initialEpisode, counts.length]);

  const loadPack = useCallback(() => {
    setDlLoading(true);
    setDlError("");
    return loadDlData()
      .then((data) => {
        setDlPack(data);
        setDlLoading(false);
        return data;
      })
      .catch((err) => {
        setDlError(err instanceof Error ? err.message : "erreur inconnue");
        setDlLoading(false);
        return null;
      });
  }, []);

  // Lazy load /dl-data.json only when the download sheet is opened
  useEffect(() => {
    if (!item || dlPack) return;
    let cancelled = false;
    setDlLoading(true);
    setDlError("");
    loadDlData()
      .then((data) => {
        if (!cancelled) {
          setDlPack(data);
          setDlLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setDlError(err instanceof Error ? err.message : "erreur inconnue");
          setDlLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [item, dlPack]);

  // If a title has zero direct links, auto-open Magnet tab so user gets working links immediately
  const autoSwitchedRef = useRef<string>("");
  useEffect(() => {
    if (!item || !dlPack) return;
    const key = `${item.type}:${item.id}:${initialSeason}:${initialEpisode}`;
    if (autoSwitchedRef.current === key) return;
    autoSwitchedRef.current = key;
    const resolvedImdb = dlPack.imdb[`${item.type}:${item.id}`] || item.imdbId || "";
    if (!resolvedImdb) return;
    if (item.type === "tv") {
      const exactKey = `tv:${item.id}:${initialSeason || 1}:${initialEpisode || 1}`;
      const hasExact = (dlPack.dl[exactKey]?.length ?? 0) > 0;
      const hasPack = (dlPack.dl[`tv:${item.id}:1:1`]?.length ?? 0) > 0;
      if (!hasExact && !hasPack) {
        setTab("magnet");
      }
    } else if ((dlPack.dl[`movie:${item.id}`]?.length ?? 0) === 0) {
      setTab("magnet");
    }
  }, [item, dlPack, initialSeason, initialEpisode]);

  const maxEp = item?.type === "tv" ? counts[season - 1] || 1 : 1;
  const safeEpisode = Math.min(episode, maxEp);
  const mediaKey = item
    ? `${item.type}:${item.id}${item.type === "tv" ? `:${season}:${safeEpisode}` : ""}`
    : "";

  const fetchMagnetEntry = useCallback(
    (force: boolean) => {
      if (!item || !dlPack || !mediaKey) return;
      const existing = magnetCacheRef.current[mediaKey];
      if (existing && !force) return;

      const imdbKey = `${item.type}:${item.id}`;
      const imdb = dlPack.imdb[imdbKey] || item.imdbId || "";
      if (!imdb) return;

      const idPath =
        item.type === "tv" ? `${imdb}:${season}:${safeEpisode}` : imdb;
      const entry: MagnetCacheEntry = { loading: true, result: null, error: "" };
      magnetCacheRef.current[mediaKey] = entry;
      setCacheTick((t) => t + 1);

      loadMagnets(item.type, idPath)
        .then((res) => {
          entry.loading = false;
          entry.result = res;
        })
        .catch((err) => {
          entry.loading = false;
          entry.error = err instanceof Error ? err.message : "erreur";
        })
        .finally(() => {
          setCacheTick((t) => t + 1);
        });
    },
    [item, dlPack, mediaKey, season, safeEpisode]
  );

  const fetchSubsEntry = useCallback(
    (force: boolean) => {
      if (!item || !dlPack || !mediaKey) return;
      const existing = subsCacheRef.current[mediaKey];
      if (existing && !force) return;

      const imdb = dlPack.imdb[`${item.type}:${item.id}`] || item.imdbId || "";
      if (!imdb) return;

      const entry: SubsCacheEntry = { loading: true, items: [], error: "" };
      subsCacheRef.current[mediaKey] = entry;
      setCacheTick((t) => t + 1);

      fetchArabicSubtitleList(item.type, imdb, season, safeEpisode)
        .then((items) => {
          entry.loading = false;
          entry.items = items;
        })
        .catch((err) => {
          entry.loading = false;
          entry.error = err instanceof Error ? err.message : "erreur";
        })
        .finally(() => {
          setCacheTick((t) => t + 1);
        });
    },
    [item, dlPack, mediaKey, season, safeEpisode]
  );

  useEffect(() => {
    if (item && tab === "magnet" && dlPack) {
      fetchMagnetEntry(false);
    }
    if (item && tab === "subs" && dlPack) {
      fetchSubsEntry(false);
    }
  }, [item, tab, dlPack, fetchMagnetEntry, fetchSubsEntry]);

  if (!item) return null;

  const isTv = item.type === "tv";
  const exactKey = isTv
    ? `tv:${item.id}:${season}:${safeEpisode}`
    : `movie:${item.id}`;
  const exactRaw = dlPack?.dl[exactKey] ?? [];
  const usedFallbackPack = Boolean(
    isTv && exactRaw.length === 0 && (dlPack?.dl[`tv:${item.id}:1:1`]?.length ?? 0) > 0
  );
  const effectiveRaw = usedFallbackPack
    ? dlPack?.dl[`tv:${item.id}:1:1`] ?? []
    : exactRaw;

  const directLinks = (() => {
    const seen = new Set<string>();
    const out: { label: string; url: string; host: string; badges: DetectedLangBadge[] }[] = [];
    for (const pair of effectiveRaw) {
      const label = String(pair?.[0] ?? "").trim() || "Source";
      const url = sanitizeExternalUrl(pair?.[1]);
      if (!url || seen.has(url)) continue;
      seen.add(url);
      out.push({
        label,
        url,
        host: getHostLabel(url),
        badges: detectLanguageBadges(label),
      });
    }
    // Sort any Arabic-tagged link first
    out.sort(
      (a, b) =>
        Number(b.badges.some((x) => x.tone === "ar")) -
        Number(a.badges.some((x) => x.tone === "ar"))
    );
    return out;
  })();

  const imdbId = dlPack?.imdb[`${item.type}:${item.id}`] || item.imdbId || "";
  const magnetEntry = magnetCacheRef.current[mediaKey];
  const subsEntry = subsCacheRef.current[mediaKey];

  const sortedMagnets = (() => {
    const items = magnetEntry?.result?.items ?? [];
    return items
      .map((m) => ({
        ...m,
        badges: detectLanguageBadges(`${m.label} ${m.meta}`),
      }))
      .sort((a, b) => {
        const aAr = Number(a.badges.some((x) => x.tone === "ar"));
        const bAr = Number(b.badges.some((x) => x.tone === "ar"));
        if (bAr !== aAr) return bAr - aAr;
        return b.seeders - a.seeders;
      });
  })();

  const handleCopy = async (text: string, id: string) => {
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1600);
    }
  };

  const handleMagnetClick = (magnet: string, id: string) => {
    void copyToClipboard(magnet).then((ok) => {
      if (ok) {
        setCopiedId(id);
        setMagnetNotice(dl.magnetCopied);
        window.setTimeout(() => {
          setCopiedId((prev) => (prev === id ? null : prev));
        }, 2200);
      } else {
        setMagnetNotice(dl.magnetFallback);
      }
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={dl.aria}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[10000] flex items-end justify-center bg-black/82"
    >
      <div className="flex max-h-[88dvh] w-[min(700px,100%)] flex-col overflow-hidden rounded-t-[18px] border border-[#262632] bg-[#101015] shadow-[0_-18px_50px_rgba(0,0,0,0.6)]">
        {/* Head */}
        <div className="flex items-start justify-between gap-2.5 px-4 pb-2 pt-3.5">
          <div className="min-w-0">
            <div className="text-[1rem] font-extrabold leading-tight text-white">
              {dl.title} · {item.title}
            </div>
            <div className="mt-1 text-[0.75rem] text-zinc-400">
              {tab === "direct"
                ? `${dl.directDesc}${isTv ? ` · S${pad2(season)} E${pad2(safeEpisode)}` : ""}`
                : tab === "magnet"
                  ? `${dl.magnetDesc}${isTv ? ` · S${pad2(season)} E${pad2(safeEpisode)}` : ""}`
                  : `${dl.subsDesc}${isTv ? ` · S${pad2(season)} E${pad2(safeEpisode)}` : ""}`}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={dl.close}
            className="min-h-[34px] shrink-0 cursor-pointer rounded-lg border border-[#30303b] bg-[#17171d] px-2.5 text-sm font-bold text-white transition-colors hover:border-zinc-500"
          >
            ✕
          </button>
        </div>

        {/* TV selectors */}
        {isTv && (
          <div className="flex flex-wrap gap-2 px-4 pb-2.5 pt-1">
            <select
              value={season}
              aria-label={dl.season}
              onChange={(e) => {
                setSeason(Number(e.target.value) || 1);
                setEpisode(1);
              }}
              className="min-h-[36px] flex-1 cursor-pointer rounded-lg border border-[#30303b] bg-[#17171d] px-2.5 text-[0.8rem] text-white outline-none"
            >
              {counts.map((epCount, idx) => (
                <option key={idx + 1} value={idx + 1}>
                  {dl.season} {idx + 1} ({epCount} {dl.epShort})
                </option>
              ))}
            </select>
            <select
              value={safeEpisode}
              aria-label={dl.episode}
              onChange={(e) => setEpisode(Number(e.target.value) || 1)}
              className="min-h-[36px] flex-1 cursor-pointer rounded-lg border border-[#30303b] bg-[#17171d] px-2.5 text-[0.8rem] text-white outline-none"
            >
              {Array.from({ length: maxEp }, (_, idx) => idx + 1).map((ep) => (
                <option key={ep} value={ep}>
                  {dl.episode} {ep}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Tabs — Direct / Magnet / العربية SRT */}
        <div className="grid grid-cols-3 gap-1.5 border-b border-[#20202b] px-4 pb-2.5 pt-1">
          <button
            type="button"
            onClick={() => setTab("direct")}
            className={`min-h-[36px] cursor-pointer whitespace-nowrap rounded-[9px] border px-2 text-[0.74rem] font-bold transition-colors sm:text-[0.8rem] ${
              tab === "direct"
                ? "border-[#e50914] bg-[#e50914] text-white"
                : "border-[#30303b] bg-[#17171d] text-zinc-300 hover:border-zinc-500"
            }`}
          >
            ⬇ {dl.tabDirect}
          </button>
          <button
            type="button"
            onClick={() => setTab("magnet")}
            className={`min-h-[36px] cursor-pointer whitespace-nowrap rounded-[9px] border px-2 text-[0.74rem] font-bold transition-colors sm:text-[0.8rem] ${
              tab === "magnet"
                ? "border-[#e50914] bg-[#e50914] text-white"
                : "border-[#30303b] bg-[#17171d] text-zinc-300 hover:border-zinc-500"
            }`}
          >
            🧲 {dl.tabMagnet}
          </button>
          <button
            type="button"
            onClick={() => setTab("subs")}
            className={`min-h-[36px] cursor-pointer whitespace-nowrap rounded-[9px] border px-2 text-[0.74rem] font-bold transition-colors sm:text-[0.8rem] ${
              tab === "subs"
                ? "border-emerald-500 bg-emerald-600 text-white"
                : "border-emerald-600/50 bg-emerald-950/40 text-emerald-300 hover:border-emerald-400"
            }`}
          >
            {dl.tabSubs}
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-3 pb-[18px] pt-2.5">
          {dlLoading && (
            <p className="px-1 py-3 text-[0.82rem] text-zinc-400">
              {dl.loadingLinks}
            </p>
          )}

          {!dlLoading && dlError && (
            <div className="space-y-3 px-1 py-2">
              <p className="text-[0.82rem] text-zinc-400">
                {dl.loadError} ({dlError}).
              </p>
              <button
                type="button"
                onClick={() => void loadPack()}
                className="min-h-[36px] cursor-pointer rounded-lg border border-[#30303b] bg-[#17171d] px-3.5 text-[0.8rem] font-semibold text-white hover:border-[#e50914]"
              >
                ↻ {dl.retry}
              </button>
            </div>
          )}

          {/* Direct tab */}
          {!dlLoading && !dlError && dlPack && tab === "direct" && (
            <>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-[9px] border border-emerald-700/40 bg-emerald-950/30 px-3 py-2 text-[0.73rem] text-emerald-200">
                <span className="leading-snug">{dl.directTip}</span>
                <button
                  type="button"
                  onClick={() => setTab("subs")}
                  className="shrink-0 cursor-pointer whitespace-nowrap rounded-md border border-emerald-500/60 bg-emerald-600/90 px-2.5 py-1 text-[0.71rem] font-bold text-white transition-colors hover:bg-emerald-500"
                >
                  ⬇ {dl.tabSubs}
                </button>
              </div>

              {usedFallbackPack && directLinks.length > 0 && (
                <div className="mb-2 rounded-[9px] border border-amber-700/50 bg-amber-950/35 px-3 py-2 text-[0.74rem] text-amber-200">
                  {dl.packWarning}
                </div>
              )}
              {directLinks.length === 0 ? (
                <div className="space-y-3 px-1 py-2">
                  <p className="text-[0.82rem] leading-relaxed text-zinc-400">
                    {isTv ? dl.noDirectTv : dl.noDirectMovie}
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab("magnet")}
                    className="min-h-[36px] cursor-pointer rounded-lg border border-[#30303b] bg-[#17171d] px-3.5 text-[0.8rem] font-semibold text-white transition-colors hover:border-[#e50914]"
                  >
                    🧲 {dl.tryMagnet}
                  </button>
                </div>
              ) : (
                <>
                  {directLinks.map((link) => (
                    <a
                      key={link.url}
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="my-[7px] flex items-center gap-2.5 rounded-[10px] border border-[#23232e] bg-[#15151c] px-3 py-2.5 text-zinc-200 no-underline transition-colors hover:border-[#e50914]/70"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[0.84rem] font-semibold text-white">
                          {link.label}
                        </span>
                        <small className="block truncate text-[0.72rem] text-zinc-400">
                          {link.host}
                        </small>
                        <LangBadges badges={link.badges} />
                      </span>
                      <span className="shrink-0 whitespace-nowrap text-[0.76rem] font-bold text-[#e50914]">
                        {dl.open}
                      </span>
                    </a>
                  ))}
                  <p className="px-1 pt-2 text-[0.74rem] leading-relaxed text-zinc-400">
                    {directLinks.length} {dl.directFooter}
                  </p>
                </>
              )}
            </>
          )}

          {/* Magnet tab */}
          {!dlLoading && !dlError && dlPack && tab === "magnet" && (
            <>
              {!imdbId ? (
                <p className="px-1 py-3 text-[0.82rem] text-zinc-400">
                  {dl.noImdb}
                </p>
              ) : !magnetEntry || magnetEntry.loading ? (
                <p className="px-1 py-3 text-[0.82rem] text-zinc-400">
                  {dl.magnetSearching}
                </p>
              ) : magnetEntry.error ? (
                <div className="space-y-3 px-1 py-2">
                  <p className="text-[0.82rem] text-zinc-400">
                    {dl.magnetError} ({magnetEntry.error}).
                  </p>
                  <button
                    type="button"
                    onClick={() => fetchMagnetEntry(true)}
                    className="min-h-[36px] cursor-pointer rounded-lg border border-[#30303b] bg-[#17171d] px-3.5 text-[0.8rem] font-semibold text-white hover:border-[#e50914]"
                  >
                    ↻ {dl.retry}
                  </button>
                </div>
              ) : !magnetEntry.result || sortedMagnets.length === 0 ? (
                <div className="space-y-3 px-1 py-2">
                  <p className="text-[0.82rem] text-zinc-400">
                    {dl.magnetEmpty}
                  </p>
                  <button
                    type="button"
                    onClick={() => fetchMagnetEntry(true)}
                    className="min-h-[36px] cursor-pointer rounded-lg border border-[#30303b] bg-[#17171d] px-3.5 text-[0.8rem] font-semibold text-white hover:border-[#e50914]"
                  >
                    ↻ {dl.retry}
                  </button>
                </div>
              ) : (
                <>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-[9px] border border-[#242430] bg-[#14141b] px-3 py-2 text-[0.73rem] leading-snug text-zinc-300">
                    <span className="min-w-0 flex-1">
                      {magnetNotice ? (
                        <span className="font-medium text-emerald-300">{magnetNotice}</span>
                      ) : (
                        <span>{dl.magnetTip}</span>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => setTab("subs")}
                      className="shrink-0 cursor-pointer whitespace-nowrap rounded-md border border-emerald-500/60 bg-emerald-950/60 px-2 py-1 text-[0.7rem] font-bold text-emerald-300 hover:bg-emerald-900/60"
                    >
                      + {dl.tabSubs}
                    </button>
                  </div>
                  {sortedMagnets.slice(0, MAGNET_LIMIT).map((m, idx) => {
                    const rowId = `${m.infoHash}-${idx}`;
                    const isCopied = copiedId === rowId;
                    return (
                      <div key={rowId} className="my-[7px] flex items-stretch gap-2">
                        <a
                          href={m.magnet}
                          onClick={() => handleMagnetClick(m.magnet, rowId)}
                          className={`flex min-w-0 flex-1 items-center gap-2.5 rounded-[10px] border bg-[#15151c] px-3 py-2.5 text-zinc-200 no-underline transition-colors ${
                            isCopied
                              ? "border-emerald-500/70"
                              : "border-[#23232e] hover:border-[#e50914]/70"
                          }`}
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[0.82rem] font-semibold text-white">
                              {m.label}
                            </span>
                            <small className="block truncate text-[0.71rem] text-zinc-400">
                              {m.meta || "Magnet"}
                            </small>
                            <LangBadges badges={m.badges} />
                          </span>
                          <span
                            className={`shrink-0 whitespace-nowrap text-[0.75rem] font-bold ${
                              isCopied ? "text-emerald-400" : "text-[#e50914]"
                            }`}
                          >
                            {isCopied ? dl.copied : `🧲 ${dl.openMagnet}`}
                          </span>
                        </a>
                        <button
                          type="button"
                          onClick={() => handleCopy(m.magnet, rowId)}
                          className={`min-w-[70px] shrink-0 cursor-pointer whitespace-nowrap rounded-[10px] border px-2.5 text-[0.72rem] font-bold transition-colors ${
                            isCopied
                              ? "border-emerald-500/70 bg-emerald-950/60 text-emerald-300"
                              : "border-[#30303b] bg-[#17171d] text-zinc-200 hover:border-[#e50914] hover:text-white"
                          }`}
                        >
                          {isCopied ? dl.copied : dl.copy}
                        </button>
                      </div>
                    );
                  })}
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1 pt-2">
                    <p className="text-[0.74rem] leading-relaxed text-zinc-400">
                      {sortedMagnets.length} ·{" "}
                      {magnetEntry.result.sources
                        .map((s) => `${s.addon} ${s.err ? "—" : s.count}`)
                        .join(" · ")}
                    </p>
                    <button
                      type="button"
                      onClick={() => fetchMagnetEntry(true)}
                      className="min-h-[30px] cursor-pointer rounded-lg border border-[#30303b] bg-[#17171d] px-2.5 text-[0.72rem] font-semibold text-zinc-200 hover:border-[#e50914]"
                    >
                      ↻ {dl.refresh}
                    </button>
                  </div>
                </>
              )}
            </>
          )}

          {/* Direct Arabic .srt Subtitles tab */}
          {!dlLoading && !dlError && dlPack && tab === "subs" && (
            <>
              {!imdbId ? (
                <p className="px-1 py-3 text-[0.82rem] text-zinc-400">
                  {dl.noImdb}
                </p>
              ) : !subsEntry || subsEntry.loading ? (
                <p className="px-1 py-3 text-[0.82rem] text-zinc-400">
                  {dl.subsSearching}
                </p>
              ) : subsEntry.error ? (
                <div className="space-y-3 px-1 py-2">
                  <p className="text-[0.82rem] text-zinc-400">
                    {dl.subsError} ({subsEntry.error}).
                  </p>
                  <button
                    type="button"
                    onClick={() => fetchSubsEntry(true)}
                    className="min-h-[36px] cursor-pointer rounded-lg border border-[#30303b] bg-[#17171d] px-3.5 text-[0.8rem] font-semibold text-white hover:border-emerald-500"
                  >
                    ↻ {dl.retry}
                  </button>
                </div>
              ) : subsEntry.items.length === 0 ? (
                <div className="space-y-3 px-1 py-2">
                  <p className="text-[0.82rem] text-zinc-400">
                    {dl.subsEmpty}
                  </p>
                  <button
                    type="button"
                    onClick={() => fetchSubsEntry(true)}
                    className="min-h-[36px] cursor-pointer rounded-lg border border-[#30303b] bg-[#17171d] px-3.5 text-[0.8rem] font-semibold text-white hover:border-emerald-500"
                  >
                    ↻ {dl.retry}
                  </button>
                </div>
              ) : (
                <>
                  <div className="mb-2 rounded-[9px] border border-emerald-700/45 bg-emerald-950/30 px-3 py-2 text-[0.74rem] leading-snug text-emerald-200">
                    <strong className="text-white">{subsEntry.items.length}</strong>{" "}
                    {dl.subsReady}
                  </div>

                  {subsEntry.items.map((sub) => {
                    const rowId = `sub-${sub.id}`;
                    const isCopied = copiedId === rowId;
                    return (
                      <div key={rowId} className="my-[7px] flex items-stretch gap-2">
                        <a
                          href={sub.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          download
                          className="flex min-w-0 flex-1 items-center gap-2.5 rounded-[10px] border border-[#23232e] bg-[#15151c] px-3 py-2.5 text-zinc-200 no-underline transition-colors hover:border-emerald-500/70"
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[0.82rem] font-semibold text-white">
                              {sub.fileName}
                            </span>
                            {sub.releaseName && (
                              <small className="block truncate text-[0.7rem] text-zinc-400">
                                {sub.releaseName}
                              </small>
                            )}
                            <span className="mt-1 flex flex-wrap items-center gap-1">
                              <span className="inline-block rounded bg-emerald-500/20 px-1.5 py-[1px] text-[0.62rem] font-bold text-emerald-300 ring-1 ring-emerald-500/40">
                                العربية AR
                              </span>
                              <span className="inline-block rounded bg-zinc-500/25 px-1.5 py-[1px] text-[0.62rem] font-semibold text-zinc-200">
                                {sub.isUtf8 ? "UTF-8 ✓" : sub.encoding}
                              </span>
                            </span>
                          </span>
                          <span className="shrink-0 whitespace-nowrap text-[0.75rem] font-bold text-emerald-400">
                            ⬇ SRT
                          </span>
                        </a>
                        <button
                          type="button"
                          onClick={() => handleCopy(sub.url, rowId)}
                          className={`min-w-[70px] shrink-0 cursor-pointer whitespace-nowrap rounded-[10px] border px-2.5 text-[0.72rem] font-bold transition-colors ${
                            isCopied
                              ? "border-emerald-500/70 bg-emerald-950/60 text-emerald-300"
                              : "border-[#30303b] bg-[#17171d] text-zinc-200 hover:border-emerald-500 hover:text-white"
                          }`}
                        >
                          {isCopied ? dl.copied : dl.copy}
                        </button>
                      </div>
                    );
                  })}
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
