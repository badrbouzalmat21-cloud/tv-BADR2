import { memo, useState } from "react";
import { Info } from "lucide-react";
import type { CatalogItem } from "../data/catalog";
import { fallbackGradient } from "../utils/stream";
import type { WatchProgressEntry } from "../utils/watchProgress";

interface LandscapeCardProps {
  item: CatalogItem;
  isTop10: boolean;
  isRecent: boolean;
  isSaved: boolean;
  progressEntry?: WatchProgressEntry;
  rankNumber?: number;
  className?: string;
  onPlay: (item: CatalogItem, season?: number, episode?: number) => void;
  onInfo: (item: CatalogItem) => void;
  onToggleSave: (id: string) => void;
  onDownload: (item: CatalogItem) => void;
}

export const LandscapeCard = memo(function LandscapeCard({
  item,
  isTop10,
  isRecent,
  isSaved,
  progressEntry,
  rankNumber,
  className = "",
  onPlay,
  onInfo,
  onToggleSave,
  onDownload,
}: LandscapeCardProps) {
  void isRecent;
  const [imgFailed, setImgFailed] = useState(false);
  const hasPoster = Boolean(item.posterUrl && !imgFailed);
  const progressPct = progressEntry
    ? Math.max(6, Math.min(100, Math.round(progressEntry.progress * 100)))
    : 0;
  const resumeSeason = item.type === "tv" ? progressEntry?.season ?? 1 : 1;
  const resumeEpisode = item.type === "tv" ? progressEntry?.episode ?? 1 : 1;

  const metaLine = [
    item.year,
    item.genre,
    item.type === "tv"
      ? `${item.seasons || 1} S.`
      : item.runtime || "",
  ].filter(Boolean);

  return (
    <article
      onClick={() => onPlay(item, resumeSeason, resumeEpisode)}
      className={`catalog-card group relative aspect-[16/9] cursor-pointer overflow-hidden rounded-[8px] border border-white/[0.08] bg-[#121216] transition-all duration-200 hover:z-20 hover:scale-[1.04] hover:border-white/35 hover:shadow-[0_18px_38px_rgba(0,0,0,0.82)] ${className}`}
    >
      {/* Dynamic color base */}
      <div
        className="absolute inset-0"
        style={{ background: fallbackGradient(item) }}
      />

      {/* Blurred ambient widescreen fill from poster */}
      {hasPoster && (
        <img
          src={item.posterUrl}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          aria-hidden="true"
          className="absolute inset-0 h-full w-full scale-125 object-cover object-center opacity-50 blur-md brightness-75 transition-transform duration-300 group-hover:scale-[1.32]"
        />
      )}

      {/* Sharp poster art blended smoothly onto right side */}
      {hasPoster && (
        <img
          src={item.posterUrl}
          alt={`Affiche de ${item.title}`}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="absolute inset-y-0 right-0 h-full w-[58%] object-cover object-[center_22%] transition-transform duration-300 group-hover:scale-[1.04]"
          style={{
            maskImage:
              "linear-gradient(90deg, transparent 0%, rgba(0,0,0,0.7) 26%, black 52%, black 100%)",
            WebkitMaskImage:
              "linear-gradient(90deg, transparent 0%, rgba(0,0,0,0.7) 26%, black 52%, black 100%)",
          }}
        />
      )}

      {/* Left & bottom dark cinematic scrim for crisp title readability */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "linear-gradient(90deg, rgba(8,8,10,0.92) 0%, rgba(8,8,10,0.68) 44%, rgba(8,8,10,0.12) 100%)",
        }}
      />
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "linear-gradient(180deg, rgba(8,8,10,0.12) 0%, transparent 45%, rgba(8,8,10,0.88) 100%)",
        }}
      />

      {/* TOP 10 corner ribbon badge */}
      {isTop10 && (
        <div
          className="pointer-events-none absolute left-1.5 top-1.5 z-10 flex flex-col items-center justify-center rounded-[3px] bg-[#e50914] px-[5px] py-[2px] text-center shadow-md shadow-black/50 transition-opacity duration-150 group-hover:opacity-0 sm:group-hover:opacity-0"
          aria-label={rankNumber ? `Top ${rankNumber}` : "Top 10"}
        >
          <span className="text-[7px] font-black leading-[1] tracking-[0.04em] text-white">
            TOP
          </span>
          <span className="text-[9px] font-black leading-[1] text-white tabular-nums">
            {rankNumber ?? 10}
          </span>
        </div>
      )}

      {/* Mobile quick buttons (top-right, visible on touch) */}
      <div className="absolute right-1.5 top-1.5 z-20 flex items-center gap-1 sm:hidden">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onInfo(item);
          }}
          aria-label={`Infos sur ${item.title}`}
          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[6px] border border-white/25 bg-black/75 text-white backdrop-blur-sm"
        >
          <Info className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleSave(item.id);
          }}
          aria-label={isSaved ? "Retirer de ma liste" : "Ajouter à ma liste"}
          className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-[6px] border text-[0.72rem] font-bold backdrop-blur-sm ${
            isSaved
              ? "border-[#e50914] bg-[#e50914] text-white"
              : "border-white/25 bg-black/75 text-white"
          }`}
        >
          {isSaved ? "✓" : "+"}
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDownload(item);
          }}
          aria-label={`Télécharger ${item.title}`}
          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[6px] border border-white/25 bg-black/75 text-[0.72rem] font-bold text-white backdrop-blur-sm"
        >
          ⬇
        </button>
      </div>

      {/* Default title & metadata overlay (fades out on desktop hover) */}
      <div className="absolute inset-x-0 bottom-0 z-10 flex flex-col justify-end p-2.5 pr-3 pb-3 transition-opacity duration-150 sm:p-3 sm:pb-3.5 sm:group-hover:opacity-0">
        <div className="max-w-[74%]">
          <h3 className="font-display m-0 line-clamp-2 text-[0.88rem] font-bold leading-[1.12] tracking-[-0.02em] text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)] sm:text-[1rem]">
            {item.title}
          </h3>
          <div className="mt-1 flex items-center gap-1.5 text-[0.68rem] font-medium tracking-[0.01em] text-zinc-200/90 tabular-nums">
            <span>{item.year}</span>
            <span>·</span>
            <span className="font-semibold text-amber-400">★ {item.rating}</span>
            {item.type === "tv" && (
              <>
                <span>·</span>
                <span className="uppercase tracking-[0.04em] text-zinc-300">Série</span>
              </>
            )}
          </div>
        </div>
      </div>


      {/* Watch progress timeline bar for started/watched movies & series */}
      {progressPct > 0 && (
        <div
          aria-label={`Progression ${progressPct}%`}
          className="pointer-events-none absolute inset-x-0 bottom-0 z-30 h-[3.5px] bg-white/25"
        >
          <div
            className="h-full bg-gradient-to-r from-[#ff2a36] to-[#e50914] shadow-[0_0_8px_rgba(229,9,20,0.85)] transition-[width] duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      )}

      {/* Rich Desktop Hover Info Overlay */}
      <div className="pointer-events-none absolute inset-0 z-20 hidden flex-col justify-between bg-[#0a0a0f]/92 p-2.5 opacity-0 backdrop-blur-[4px] transition-opacity duration-200 sm:flex sm:group-hover:pointer-events-auto sm:group-hover:opacity-100">
        <div className="min-h-0">
          <div className="flex items-start justify-between gap-1.5">
            <h3 className="font-display m-0 line-clamp-1 text-[0.9rem] font-extrabold leading-tight tracking-[-0.02em] text-white">
              {item.title}
            </h3>
            <span className="shrink-0 rounded bg-amber-500/20 px-1.5 py-0.5 text-[0.64rem] font-bold text-amber-300 tabular-nums">
              ★ {item.rating}
            </span>
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-1 text-[0.63rem] font-medium text-zinc-300 tabular-nums">
            <span>{metaLine.join(" · ")}</span>
            {progressPct > 0 && (
              <>
                <span className="text-zinc-500">·</span>
                <span className="font-semibold text-[#ff4d57]">
                  {item.type === "tv"
                    ? `S${resumeSeason} E${resumeEpisode} · ${progressPct}%`
                    : `Vu ${progressPct}%`}
                </span>
              </>
            )}
            {item.director && (
              <>
                <span className="text-zinc-500">·</span>
                <span className="truncate text-zinc-400">{item.director}</span>
              </>
            )}
          </div>

          {item.synopsis && (
            <p className="mt-1.5 line-clamp-2 text-[0.66rem] leading-[1.32] text-zinc-300/95">
              {item.synopsis}
            </p>
          )}
          {item.cast && item.cast.length > 0 && (
            <p className="mt-1 truncate text-[0.6rem] text-zinc-400">
              <span className="font-semibold text-zinc-300">Avec :</span>{" "}
              {item.cast.slice(0, 2).join(", ")}
            </p>
          )}
        </div>

        <div className="flex items-center gap-1.5 pb-1 pt-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onPlay(item, resumeSeason, resumeEpisode);
            }}
            className="inline-flex h-7 flex-1 cursor-pointer items-center justify-center gap-1 rounded-[5px] border-0 bg-[#e50914] px-2 text-[0.68rem] font-bold text-white transition-colors hover:bg-[#c90812]"
          >
            <span>▶</span>
            <span>{progressPct > 0 ? "Reprendre" : "Lire"}</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onInfo(item);
            }}
            className="inline-flex h-7 flex-1 cursor-pointer items-center justify-center gap-1 rounded-[5px] border border-white/25 bg-white/10 px-2 text-[0.68rem] font-semibold text-white transition-colors hover:border-white/55 hover:bg-white/20"
          >
            <Info className="h-3 w-3" />
            <span>Infos</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSave(item.id);
            }}
            aria-label={isSaved ? "Retirer de ma liste" : "Ajouter à ma liste"}
            title={isSaved ? "Retirer de ma liste" : "Ajouter à ma liste"}
            className={`flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[5px] border text-[0.72rem] font-bold transition-colors ${
              isSaved
                ? "border-[#e50914] bg-[#e50914] text-white"
                : "border-white/25 bg-black/60 text-white hover:border-white/60"
            }`}
          >
            {isSaved ? "✓" : "+"}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDownload(item);
            }}
            aria-label={`Télécharger ${item.title}`}
            title="Télécharger"
            className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[5px] border border-white/25 bg-black/60 text-[0.7rem] font-bold text-white transition-colors hover:border-[#e50914] hover:bg-[#e50914]"
          >
            ⬇
          </button>
        </div>
      </div>
    </article>
  );
});
