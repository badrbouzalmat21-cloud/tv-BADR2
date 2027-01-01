import { useEffect, useState } from "react";
import { Check, Info, Play, Plus } from "lucide-react";
import type { CatalogItem } from "../data/catalog";
import { translateGenre, UI_COPY, type AppLang } from "../utils/i18n";
import { getCachedLocalizedMeta, localizeRuntime } from "../utils/liveCatalog";
import { fallbackGradient } from "../utils/stream";
import type { WatchProgressEntry } from "../utils/watchProgress";

export interface HoverPreviewState {
  item: CatalogItem;
  rect: {
    left: number;
    top: number;
    width: number;
    height: number;
  };
}

interface HoverPreviewCardProps {
  preview: HoverPreviewState | null;
  lang: AppLang;
  isSaved: boolean;
  progressEntry?: WatchProgressEntry;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onPlay: (item: CatalogItem, season?: number, episode?: number) => void;
  onInfo: (item: CatalogItem) => void;
  onToggleSave: (id: string) => void;
  onDownload: (item: CatalogItem) => void;
}

export function HoverPreviewCard({
  preview,
  lang,
  isSaved,
  progressEntry,
  onMouseEnter,
  onMouseLeave,
  onPlay,
  onInfo,
  onToggleSave,
  onDownload,
}: HoverPreviewCardProps) {
  void onDownload;
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [preview?.item.id, preview?.item.type]);

  if (!preview) return null;
  const { item, rect } = preview;
  const t = UI_COPY[lang];
  const locMeta = getCachedLocalizedMeta(item, lang);
  const displayTitle = (lang === "ar" && locMeta?.title) || item.title;
  const displaySynopsis = locMeta?.description || item.synopsis;
  const progressPct = progressEntry
    ? Math.max(6, Math.min(100, Math.round(progressEntry.progress * 100)))
    : 0;
  const resumeSeason = item.type === "tv" ? progressEntry?.season ?? 1 : 1;
  const resumeEpisode = item.type === "tv" ? progressEntry?.episode ?? 1 : 1;

  // Compute clamped floating zoomed card bounds (desktop viewport safe)
  const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
  const vh = typeof window !== "undefined" ? window.innerHeight : 720;
  const targetWidth = Math.min(356, Math.max(300, Math.round(rect.width * 1.28)));
  const estHeight = Math.round(targetWidth * 0.5625) + 158;
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;

  const left = Math.max(12, Math.min(vw - targetWidth - 12, Math.round(centerX - targetWidth / 2)));
  const top = Math.max(68, Math.min(vh - estHeight - 14, Math.round(centerY - estHeight / 2)));

  const hasPoster = Boolean(item.posterUrl && !imgFailed);
  const seasonLabel =
    item.type === "tv"
      ? `${item.seasons || 1} ${
          (item.seasons || 1) > 1 ? t.details.seasons : t.details.seasonSingular
        }`
      : localizeRuntime(item.runtime, lang);

  return (
    <div
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      role="region"
      aria-label={item.title}
      style={{
        left: `${left}px`,
        top: `${top}px`,
        width: `${targetWidth}px`,
      }}
      className="hover-preview-card fixed z-[4500] hidden overflow-hidden rounded-xl border border-white/25 bg-[#121218] text-white shadow-[0_26px_70px_rgba(0,0,0,0.92),0_0_0_1px_rgba(255,255,255,0.06)] lg:block"
    >
      {/* Zoomed crisp 16:9 Cover */}
      <button
        type="button"
        onClick={() => onPlay(item, resumeSeason, resumeEpisode)}
        className="group relative block aspect-[16/9] w-full cursor-pointer overflow-hidden border-0 bg-black p-0 text-left"
      >
        <div
          className="absolute inset-0 z-0"
          style={{ background: fallbackGradient(item) }}
        />
        {hasPoster && (
          <img
            src={item.posterUrl}
            alt={item.title}
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="relative z-[1] h-full w-full object-cover object-[center_20%] transition-transform duration-500 ease-out group-hover:scale-105"
          />
        )}
        <div
          className="pointer-events-none absolute inset-0 z-[2]"
          style={{
            background:
              "linear-gradient(180deg, rgba(10,10,14,0.05) 0%, rgba(10,10,14,0.22) 55%, rgba(18,18,24,0.98) 100%)",
          }}
        />
        <div className="pointer-events-none absolute inset-x-3 bottom-2.5 z-[3] flex items-end justify-between gap-2">
          <h3
            dir="auto"
            className="font-display m-0 line-clamp-2 text-[1.08rem] font-extrabold leading-tight tracking-[-0.02em] text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]"
          >
            {displayTitle}
          </h3>
          <span className="shrink-0 rounded-md bg-black/75 px-1.5 py-0.5 text-[0.7rem] font-bold text-amber-400 tabular-nums">
            ★ {item.rating}
          </span>
        </div>

        {/* Watch timeline bar */}
        {progressPct > 0 && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[4] h-[3.5px] bg-white/25">
            <div
              className="h-full bg-[#e50914]"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        )}
      </button>

      {/* Elegant Info & Quick Action Body */}
      <div className="space-y-2.5 p-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onPlay(item, resumeSeason, resumeEpisode)}
            className="inline-flex h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border-0 bg-[#e50914] px-3 text-[0.8rem] font-bold text-white shadow-[0_6px_18px_rgba(229,9,20,0.4)] transition-colors hover:bg-[#c90812]"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            <span>{progressPct > 0 ? t.resume : t.watch}</span>
          </button>
          <button
            type="button"
            onClick={() => onToggleSave(item.id)}
            aria-label={isSaved ? t.removeListAria : t.addListAria}
            title={isSaved ? t.removeListAria : t.addListAria}
            className={`flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border transition-colors ${
              isSaved
                ? "border-[#e50914] bg-[#e50914] text-white"
                : "border-white/25 bg-white/[0.06] text-white hover:border-white/60"
            }`}
          >
            {isSaved ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => onInfo(item)}
            aria-label={t.moreInfo}
            title={t.moreInfo}
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/25 bg-white/[0.06] text-white transition-colors hover:border-white/60"
          >
            <Info className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[0.7rem] font-semibold tabular-nums">
          <span className="rounded bg-[#e50914]/20 px-1.5 py-0.5 text-[#ff868c]">
            {item.type === "tv" ? t.seriesSingular : t.movieSingular}
          </span>
          <span className="text-zinc-200">{item.year}</span>
          <span className="text-zinc-500">·</span>
          <span className="text-zinc-300">{translateGenre(item.genre, lang)}</span>
          {seasonLabel && (
            <>
              <span className="text-zinc-500">·</span>
              <span className="text-zinc-300">{seasonLabel}</span>
            </>
          )}
          {progressPct > 0 && (
            <span className="rounded bg-white/10 px-1.5 py-0.5 text-[0.65rem] text-[#ff6b72]">
              {item.type === "tv"
                ? `S${resumeSeason} E${resumeEpisode} · ${progressPct}%`
                : `${t.watched} ${progressPct}%`}
            </span>
          )}
        </div>

        {displaySynopsis && (
          <p
            dir="auto"
            className="m-0 line-clamp-2 text-[0.74rem] leading-[1.38] text-zinc-300"
          >
            {displaySynopsis}
          </p>
        )}

        {item.cast && item.cast.length > 0 && (
          <p className="m-0 truncate text-[0.68rem] text-zinc-400">
            <span className="font-semibold text-zinc-300">{t.castLabel}</span>{" "}
            {item.cast.slice(0, 3).join(", ")}
          </p>
        )}
      </div>
    </div>
  );
}
