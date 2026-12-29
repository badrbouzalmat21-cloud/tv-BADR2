import { useState } from "react";
import type { CatalogItem } from "../data/catalog";
import { fallbackGradient } from "../utils/stream";

interface PosterCardProps {
  item: CatalogItem;
  isSaved: boolean;
  onPlay: (item: CatalogItem) => void;
  onToggleSave: (id: string) => void;
  onDownload: (item: CatalogItem) => void;
}

export function PosterCard({
  item,
  isSaved,
  onPlay,
  onToggleSave,
  onDownload,
}: PosterCardProps) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <article
      className="catalog-card group flex cursor-pointer flex-col"
      onClick={() => onPlay(item)}
    >
      <div className="relative aspect-[3/4] overflow-hidden rounded-[12px] border border-[#232329] bg-[#0d0d11] transition-transform duration-200 group-hover:border-zinc-700">
        {item.posterUrl && !imgFailed ? (
          <img
            src={item.posterUrl}
            alt={`Affiche de ${item.title}`}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="block h-full w-full object-cover"
          />
        ) : (
          <div
            className="flex h-full w-full flex-col justify-between p-3"
            style={{ background: fallbackGradient(item) }}
          >
            <div className="text-[0.65rem] font-bold uppercase tracking-[0.14em] text-zinc-200/80">
              {item.type === "tv" ? "Série" : "Film"} · {item.genre}
            </div>
            <div>
              <div className="line-clamp-3 text-[1rem] font-extrabold leading-tight text-white">
                {item.title}
              </div>
              <div className="mt-1 text-[0.72rem] text-zinc-200/75">{item.year}</div>
            </div>
          </div>
        )}

        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition-all duration-200 group-hover:bg-black/45 group-hover:opacity-100">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#e50914] pl-0.5 text-lg text-white shadow-lg shadow-black/60">
            ▶
          </div>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleSave(item.id);
          }}
          aria-label={isSaved ? "Retirer de ma liste" : "Ajouter à ma liste"}
          className={`absolute right-2 top-2 z-10 min-h-[30px] rounded-lg border px-2 py-1 text-[0.7rem] font-semibold backdrop-blur-sm transition-colors ${
            isSaved
              ? "border-[#e50914] bg-[#e50914] text-white"
              : "border-white/20 bg-black/75 text-zinc-100 hover:border-white/40"
          }`}
        >
          {isSaved ? "Ajouté" : "+ Liste"}
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDownload(item);
          }}
          title="Télécharger (Direct / Magnet)"
          aria-label={`Télécharger ${item.title}`}
          className="absolute bottom-2 right-2 z-10 flex h-8 w-8 items-center justify-center rounded-lg border border-white/20 bg-black/75 text-[0.82rem] font-bold text-white backdrop-blur-sm transition-colors hover:border-[#e50914] hover:bg-[#e50914]"
        >
          ⬇
        </button>
      </div>

      <h3 className="mt-2 truncate text-[0.88rem] font-semibold leading-snug text-zinc-100">
        {item.title}
      </h3>
      <div className="mt-0.5 flex items-center gap-1.5 text-[0.74rem] text-zinc-400">
        <span>{item.year}</span>
        <span>·</span>
        <span>{item.genre}</span>
        <span className="ml-auto font-medium text-amber-400/95">★ {item.rating}</span>
      </div>
    </article>
  );
}
