import { useState } from "react";
import type { CatalogItem } from "../data/catalog";
import { fallbackGradient } from "../utils/stream";

interface Top10RowProps {
  items: CatalogItem[];
  onPlay: (item: CatalogItem) => void;
}

function Top10Poster({ item }: { item: CatalogItem }) {
  const [imgFailed, setImgFailed] = useState(false);

  if (item.posterUrl && !imgFailed) {
    return (
      <img
        src={item.posterUrl}
        alt={`Affiche de ${item.title}`}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className="block h-full w-full object-cover"
      />
    );
  }

  return (
    <div
      className="flex h-full w-full flex-col justify-end p-2.5"
      style={{ background: fallbackGradient(item) }}
    >
      <div className="line-clamp-3 text-[0.82rem] font-extrabold leading-tight text-white">
        {item.title}
      </div>
      <div className="mt-1 text-[0.68rem] text-zinc-200/80">{item.year}</div>
    </div>
  );
}

export function Top10Row({ items, onPlay }: Top10RowProps) {
  if (!items.length) return null;

  return (
    <section className="mx-auto w-[min(1360px,94%)] pb-2 pt-[34px]">
      <div className="mb-4 flex items-end justify-between gap-3">
        <div>
          <h2 className="m-0 text-[clamp(1.5rem,3vw,2rem)] font-extrabold tracking-[-0.02em] text-white">
            Top 10 Films
          </h2>
          <p className="mt-1 text-[0.82rem] text-zinc-400">
            Les incontournables du cinéma mondial
          </p>
        </div>
      </div>

      <div className="no-scrollbar flex snap-x snap-mandatory gap-4 overflow-x-auto pb-3 pt-1">
        {items.map((item, idx) => {
          const rank = idx + 1;
          return (
            <button
              key={`${item.type}:${item.id}`}
              type="button"
              onClick={() => onPlay(item)}
              className="group flex shrink-0 cursor-pointer snap-start items-end border-0 bg-transparent p-0 text-left"
              aria-label={`#${rank} ${item.title}`}
            >
              <span
                className={`rank-num z-[2] -mr-[14px] shrink-0 select-none pb-6 font-black leading-[0.8] tabular-nums ${
                  rank >= 10
                    ? "text-[4.1rem] tracking-[-0.06em]"
                    : "text-[5.2rem]"
                }`}
              >
                {rank}
              </span>
              <div className="flex w-[142px] flex-col sm:w-[154px]">
                <div className="relative aspect-[3/4] overflow-hidden rounded-[12px] border border-[#232329] bg-[#0d0d11] transition-transform duration-200 group-hover:scale-[1.03] group-hover:border-zinc-600">
                  <Top10Poster item={item} />
                </div>
                <span className="mt-1.5 truncate text-[0.82rem] font-semibold text-zinc-100">
                  {item.title}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
