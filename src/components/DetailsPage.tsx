import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Play, Plus, Check, Users } from "lucide-react";
import type { CatalogItem } from "../data/catalog";
import { getHeroArtwork, upgradePosterWebp } from "../utils/artwork";
import { translateGenre, UI_COPY, type AppLang } from "../utils/i18n";
import {
  fetchRichMeta,
  getCachedLocalizedMeta,
  isPlaceholderSynopsis,
  localizeCountry,
  localizeRuntime,
  looksFrench,
  type RichMediaMeta,
} from "../utils/liveCatalog";
import { fallbackGradient, tvEpisodeCounts } from "../utils/stream";
import type { WatchProgressMap } from "../utils/watchProgress";
import { LandscapeCard } from "./LandscapeCard";

interface DetailsPageProps {
  item: CatalogItem | null;
  allItems: CatalogItem[];
  watchlist: string[];
  top10Keys: Set<string>;
  lang?: AppLang;
  progressMap?: WatchProgressMap;
  onClose: () => void;
  onPlay: (item: CatalogItem, season?: number, episode?: number) => void;
  onSelectItem: (item: CatalogItem) => void;
  onToggleSave: (id: string) => void;
  onDownload: (item: CatalogItem, season?: number, episode?: number) => void;
  onSearchActor?: (actor: string) => void;
}

export function DetailsPage({
  item,
  allItems,
  watchlist,
  top10Keys,
  lang = "fr",
  progressMap,
  onClose,
  onPlay,
  onSelectItem,
  onToggleSave,
  onDownload,
  onSearchActor,
}: DetailsPageProps) {
  const t = UI_COPY[lang];
  const [selectedSeason, setSelectedSeason] = useState(1);
  const [posterFailed, setPosterFailed] = useState(false);
  const [backdropFailed, setBackdropFailed] = useState(false);
  const [richMeta, setRichMeta] = useState<RichMediaMeta | null>(null);
  const [metaLoading, setMetaLoading] = useState(false);

  useEffect(() => {
    setSelectedSeason(1);
    setPosterFailed(false);
    setBackdropFailed(false);
    if (!item) {
      setRichMeta(null);
      setMetaLoading(false);
      return;
    }
    const fast = getCachedLocalizedMeta(item, lang);
    setRichMeta(fast);
    let cancelled = false;
    setMetaLoading(true);
    fetchRichMeta(item, lang)
      .then((res) => {
        if (!cancelled) {
          if (res) setRichMeta(res);
          setMetaLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setMetaLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [item, lang]);

  const counts = useMemo(() => (item ? tvEpisodeCounts(item) : []), [item]);

  const similarItems = useMemo(() => {
    if (!item) return [];
    return allItems
      .filter((it) => it.id !== item.id && it.genre === item.genre)
      .sort((a, b) => (parseFloat(b.rating) || 0) - (parseFloat(a.rating) || 0))
      .slice(0, 12);
  }, [item, allItems]);

  if (!item) return null;

  const isTv = item.type === "tv";
  const isSaved = watchlist.includes(item.id);
  const epCount = isTv ? counts[selectedSeason - 1] || 1 : 0;
  const heroArt = getHeroArtwork(item);
  const hdPoster = upgradePosterWebp(item.posterUrl, 1000);
  const sharpBackdrop = heroArt?.url ?? item.backdropUrl ?? richMeta?.backdropUrl;
  const backdropSrc =
    !backdropFailed && sharpBackdrop ? sharpBackdrop : !posterFailed ? hdPoster : undefined;
  const fastMeta = getCachedLocalizedMeta(item, lang);
  const effectiveMeta = richMeta ?? fastMeta;
  const displayTitle = (lang === "ar" && effectiveMeta?.title) || item.title;
  const hasArabicText = (s?: string) => Boolean(s && /[\u0600-\u06FF]/.test(s));
  const rawSyn = item.synopsis?.trim() || "";
  const localizedDesc = effectiveMeta?.description;
  const synopsisMatchesLang = (s?: string) => {
    if (!s || isPlaceholderSynopsis(s)) return false;
    if (lang === "ar") return hasArabicText(s);
    if (lang === "fr") return looksFrench(s);
    return !hasArabicText(s) && !looksFrench(s);
  };
  const displaySynopsis = synopsisMatchesLang(localizedDesc)
    ? localizedDesc!
    : synopsisMatchesLang(rawSyn)
      ? rawSyn
      : metaLoading
        ? ""
        : localizedDesc || (isPlaceholderSynopsis(rawSyn) ? "" : rawSyn);
  const displayCast =
    richMeta?.cast && richMeta.cast.length > 0 ? richMeta.cast : item.cast ?? [];
  const displayDirector = item.director || richMeta?.director || "";
  const displayRating =
    item.rating && item.rating !== "—" ? item.rating : richMeta?.rating || "—";
  const displayRuntime = localizeRuntime(
    richMeta?.runtime || item.runtime || "",
    lang
  );
  const displayCountry = localizeCountry(
    richMeta?.country || item.country || "",
    lang
  );
  const showTagline =
    Boolean(item.tagline) &&
    !(
      lang !== "fr" &&
      looksFrench(item.tagline) &&
      !item.tagline.includes("·")
    ) &&
    !(lang === "ar" && !hasArabicText(item.tagline) && !item.tagline.includes("·"));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${t.details.ariaPrefix} ${item.title}`}
      className="fixed inset-0 z-[9500] overflow-y-auto bg-[#0b0b0e] text-white"
    >
      {/* Top sticky navigation bar */}
      <div className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-white/[0.08] bg-[#0b0b0e] px-4 py-3">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-[#16161d] px-3 text-[0.82rem] font-semibold text-white transition-colors hover:border-white/40"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{t.backShort}</span>
        </button>
        <div className="truncate text-[0.82rem] font-semibold text-zinc-300">
          {isTv ? t.seriesSingular : t.movieSingular} · {translateGenre(item.genre, lang)} · {item.year}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t.details.close}
          className="min-h-[36px] cursor-pointer rounded-lg border border-white/15 bg-[#16161d] px-3 text-sm font-bold text-white transition-colors hover:border-white/40"
        >
          ✕
        </button>
      </div>

      {/* Vibrant Backdrop Hero */}
      <section className="relative overflow-hidden border-b border-white/[0.06]">
        <div
          className="absolute inset-0"
          style={{ background: fallbackGradient(item) }}
        />
        {backdropSrc && (
          <img
            src={backdropSrc}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => {
              if (!backdropFailed && sharpBackdrop) setBackdropFailed(true);
              else setPosterFailed(true);
            }}
            className={`absolute inset-0 h-full w-full object-cover ${
              sharpBackdrop && !backdropFailed
                ? "opacity-75 brightness-95"
                : "object-[center_22%] opacity-60 blur-[2px] brightness-90"
            }`}
            style={
              heroArt && !backdropFailed
                ? { objectPosition: heroArt.objectPosition }
                : sharpBackdrop && !backdropFailed
                  ? { objectPosition: "center 24%" }
                  : undefined
            }
          />
        )}
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(90deg, rgba(11,11,14,0.94) 0%, rgba(11,11,14,0.72) 55%, rgba(11,11,14,0.4) 100%)",
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgba(11,11,14,0.2) 0%, #0b0b0e 100%)",
          }}
        />

        <div className="relative z-10 mx-auto flex w-[min(1280px,94%)] flex-col gap-6 py-8 sm:flex-row sm:items-end sm:gap-8 sm:py-12">
          {/* Sharp Poster */}
          <div className="mx-auto w-[180px] shrink-0 overflow-hidden rounded-xl border border-white/15 bg-[#141419] shadow-2xl shadow-black/70 sm:mx-0 sm:w-[220px] lg:w-[250px]">
            <div className="aspect-[2/3] w-full" style={{ background: fallbackGradient(item) }}>
              {hdPoster && !posterFailed && (
                <img
                  src={hdPoster}
                  alt={`${t.details.posterAltPrefix} ${item.title}`}
                  referrerPolicy="no-referrer"
                  onError={() => setPosterFailed(true)}
                  className="h-full w-full object-cover object-center"
                />
              )}
            </div>
          </div>

          {/* Info Column */}
          <div className="flex-1 min-w-0">
            <div className="mb-2.5 flex flex-wrap items-center gap-2 text-[0.76rem] font-semibold">
              <span className="rounded bg-[#e50914] px-2 py-0.5 uppercase tracking-[0.06em] text-white">
                {isTv ? t.seriesSingular : t.movieSingular}
              </span>
              <span className="rounded border border-white/15 bg-black/50 px-2 py-0.5 text-amber-400 tabular-nums">
                ★ {displayRating} / 10
              </span>
              <span className="rounded border border-white/15 bg-black/50 px-2 py-0.5 text-zinc-200 tabular-nums">
                {item.year}
              </span>
              <span className="rounded border border-white/15 bg-black/50 px-2 py-0.5 text-zinc-200">
                {translateGenre(item.genre, lang)}
              </span>
              {displayRuntime &&
                !(
                  isTv &&
                  /saison|season|مواسم/i.test(displayRuntime)
                ) && (
                <span className="rounded border border-white/15 bg-black/50 px-2 py-0.5 text-zinc-200 tabular-nums">
                  {displayRuntime}
                </span>
              )}
              {isTv && (
                <span className="rounded border border-white/15 bg-black/50 px-2 py-0.5 text-zinc-200 tabular-nums">
                  {counts.length} {counts.length > 1 ? t.details.seasons : t.details.seasonSingular}
                </span>
              )}
              {displayCountry && (
                <span className="rounded border border-white/15 bg-black/50 px-2 py-0.5 text-zinc-300">
                  {displayCountry}
                </span>
              )}
            </div>

            <h1
              dir="auto"
              className="font-display m-0 text-[clamp(1.85rem,4.5vw,3.1rem)] font-black leading-[1.06] tracking-[-0.03em] text-white"
            >
              {displayTitle}
            </h1>

            {showTagline && (
              <p
                dir="auto"
                className="mt-2 text-[0.95rem] font-medium italic text-zinc-300/90"
              >
                &laquo;&nbsp;{item.tagline}&nbsp;&raquo;
              </p>
            )}

            {displaySynopsis ? (
              <p
                dir="auto"
                className="mt-4 max-w-[66ch] text-[0.92rem] leading-relaxed text-zinc-200 sm:text-[0.98rem]"
              >
                {displaySynopsis}
              </p>
            ) : metaLoading ? (
              <p className="mt-4 text-[0.86rem] text-zinc-400">
                {t.details.loadingMeta}
              </p>
            ) : null}

            <div className="mt-4 space-y-1.5 text-[0.84rem] text-zinc-300">
              {displayDirector && (
                <div>
                  <span className="font-semibold text-zinc-400">
                    {isTv ? t.details.directorTv : t.details.directorMovie}
                  </span>
                  <span className="font-semibold text-white">{displayDirector}</span>
                </div>
              )}
              {richMeta?.writers && richMeta.writers.length > 0 && (
                <div>
                  <span className="font-semibold text-zinc-400">{t.details.writers}</span>
                  <span className="text-zinc-200">{richMeta.writers.join(", ")}</span>
                </div>
              )}
              {richMeta?.awards && (
                <div>
                  <span className="font-semibold text-amber-400/90">{t.details.awards}</span>
                  <span className="text-zinc-200">{richMeta.awards}</span>
                </div>
              )}
            </div>

            {displayCast.length > 0 && (
              <div className="mt-4">
                <div className="mb-1.5 flex items-center gap-1.5 text-[0.76rem] font-bold uppercase tracking-[0.06em] text-zinc-400">
                  <Users className="h-3.5 w-3.5 text-[#e50914]" />
                  <span>{t.details.cast}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {displayCast.map((actor) =>
                    onSearchActor ? (
                      <button
                        key={actor}
                        type="button"
                        onClick={() => onSearchActor(actor)}
                        title={`${t.details.searchActorTitle} ${actor}`}
                        className="cursor-pointer rounded-md border border-white/15 bg-black/55 px-2.5 py-1 text-[0.76rem] font-semibold text-zinc-100 transition-colors hover:border-[#e50914] hover:bg-[#e50914]/20 hover:text-white"
                      >
                        {actor}
                      </button>
                    ) : (
                      <span
                        key={actor}
                        className="rounded-md border border-white/12 bg-black/50 px-2.5 py-1 text-[0.76rem] font-medium text-zinc-200"
                      >
                        {actor}
                      </span>
                    )
                  )}
                </div>
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center gap-2.5 sm:mt-6">
              <button
                type="button"
                onClick={() => onPlay(item, isTv ? selectedSeason : 1, 1)}
                className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg border-0 bg-[#e50914] px-5 py-2 text-[0.9rem] font-bold text-white shadow-lg shadow-black/50 transition-colors hover:bg-[#c90812] sm:flex-none sm:text-[0.92rem]"
              >
                <Play className="h-4 w-4 shrink-0 fill-current" />
                <span>{isTv ? `${t.watch} S${selectedSeason} E1` : t.watch}</span>
              </button>
              <button
                type="button"
                onClick={() => onToggleSave(item.id)}
                className={`inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border px-4 py-2 text-[0.84rem] font-semibold transition-colors sm:flex-none sm:text-[0.88rem] ${
                  isSaved
                    ? "border-[#e50914] bg-[#e50914]/20 text-white"
                    : "border-white/25 bg-black/50 text-zinc-100 hover:border-white/50"
                }`}
              >
                {isSaved ? <Check className="h-4 w-4 shrink-0" /> : <Plus className="h-4 w-4 shrink-0" />}
                <span>{isSaved ? t.inMyList : t.myList}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Seasons & Episodes (TV Series) */}
      {isTv && counts.length > 0 && (
        <section className="mx-auto w-[min(1280px,94%)] py-8">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex shrink-0 items-center gap-3">
              <h2 className="font-display m-0 text-[1.25rem] font-extrabold text-white">
                {t.details.episodes}
              </h2>
              {counts.length > 6 && (
                <select
                  value={selectedSeason}
                  onChange={(e) => setSelectedSeason(Number(e.target.value))}
                  aria-label={t.details.season}
                  className="min-h-[34px] cursor-pointer rounded-lg border border-white/20 bg-white/[0.07] px-2.5 py-1 text-[0.8rem] font-semibold text-white backdrop-blur-xl outline-none transition-colors hover:border-white/35 focus:border-white/45"
                >
                  {counts.map((c, idx) => {
                    const sNum = idx + 1;
                    return (
                      <option key={sNum} value={sNum} className="bg-[#121218] text-white">
                        {t.details.season} {sNum} ({c})
                      </option>
                    );
                  })}
                </select>
              )}
            </div>
            <div className="flex max-h-[160px] flex-wrap items-center gap-1.5 overflow-y-auto pe-1">
              {counts.map((c, idx) => {
                const sNum = idx + 1;
                const active = sNum === selectedSeason;
                return (
                  <button
                    key={sNum}
                    type="button"
                    onClick={() => setSelectedSeason(sNum)}
                    className={`min-h-[34px] shrink-0 cursor-pointer whitespace-nowrap rounded-lg border px-3 text-[0.8rem] font-semibold backdrop-blur-md transition-all ${
                      active
                        ? "border-[#ff4d57]/60 bg-[#e50914]/85 text-white shadow-[0_4px_14px_rgba(229,9,20,0.35),inset_0_1px_0_rgba(255,255,255,0.28)]"
                        : "border-white/15 bg-white/[0.06] text-zinc-200 hover:border-white/30 hover:bg-white/[0.12] hover:text-white"
                    }`}
                  >
                    {t.details.season} {sNum} ({c})
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
            {Array.from({ length: epCount }, (_, idx) => idx + 1).map((ep) => {
              const epRatio =
                progressMap?.[`${item.type}:${item.id}`]?.episodes?.[
                  `${selectedSeason}:${ep}`
                ] ?? 0;
              const epPct =
                epRatio > 0 ? Math.max(6, Math.min(100, Math.round(epRatio * 100))) : 0;
              return (
                <div
                  key={ep}
                  className="relative flex items-center justify-between gap-2 overflow-hidden rounded-lg border border-white/10 bg-[#14141a] px-3 py-2.5 transition-colors hover:border-[#e50914]/70"
                >
                  <button
                    type="button"
                    onClick={() => onPlay(item, selectedSeason, ep)}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-left text-[0.82rem] font-semibold text-white"
                  >
                    <Play className="h-3.5 w-3.5 shrink-0 fill-[#e50914] text-[#e50914]" />
                    <span className="truncate">{t.details.episode} {ep}</span>
                  </button>
                  {epPct > 0 && (
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] bg-white/15">
                      <div
                        className="h-full bg-[#e50914]"
                        style={{ width: `${epPct}%` }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Similar Titles */}
      {similarItems.length > 0 && (
        <section className="mx-auto w-[min(1280px,94%)] pb-14 pt-4">
          <h2 className="font-display mb-3.5 text-[1.2rem] font-extrabold text-white sm:text-[1.35rem]">
            {t.details.similar} · {translateGenre(item.genre, lang)}
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {similarItems.map((sim) => (
              <LandscapeCard
                key={`${sim.type}:${sim.id}`}
                item={sim}
                isTop10={
                  top10Keys.has(`${sim.type}:${sim.id}`) || parseFloat(sim.rating) >= 8.6
                }
                isRecent={sim.year >= 2022}
                isSaved={watchlist.includes(sim.id)}
                lang={lang}
                progressEntry={progressMap?.[`${sim.type}:${sim.id}`]}
                onPlay={onPlay}
                onInfo={onSelectItem}
                onToggleSave={onToggleSave}
                onDownload={(it) => onDownload(it)}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
