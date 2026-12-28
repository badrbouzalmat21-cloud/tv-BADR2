import { useEffect, useRef, useState } from "react";
import type { CatalogItem } from "../data/catalog";
import type { WatchProgressMap } from "../utils/watchProgress";
import { LandscapeCard } from "./LandscapeCard";

interface ContentRowProps {
  title: string;
  items: CatalogItem[];
  watchlist: string[];
  top10Keys: Set<string>;
  progressMap?: WatchProgressMap;
  rankMap?: Map<string, number>;
  onPlay: (item: CatalogItem, season?: number, episode?: number) => void;
  onInfo: (item: CatalogItem) => void;
  onToggleSave: (id: string) => void;
  onDownload: (item: CatalogItem) => void;
  onSeeAll?: () => void;
}

const TOTAL_DASHES = 4;

export function ContentRow({
  title,
  items,
  watchlist,
  top10Keys,
  progressMap,
  rankMap,
  onPlay,
  onInfo,
  onToggleSave,
  onDownload,
  onSeeAll,
}: ContentRowProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [activePage, setActivePage] = useState(0);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;

    const sync = () => {
      const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
      setCanScrollLeft(el.scrollLeft > 8);
      setCanScrollRight(el.scrollLeft < maxScroll - 8);
      if (maxScroll <= 0) {
        setActivePage(0);
      } else {
        const ratio = el.scrollLeft / maxScroll;
        const page = Math.min(
          TOTAL_DASHES - 1,
          Math.max(0, Math.round(ratio * (TOTAL_DASHES - 1)))
        );
        setActivePage(page);
      }
    };

    sync();
    el.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
    return () => {
      el.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
    };
  }, [items.length]);

  if (!items.length) return null;

  const scrollByPage = (direction: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({
      left: direction * Math.max(300, el.clientWidth * 0.82),
      behavior: "smooth",
    });
  };

  const jumpToPage = (pageIdx: number) => {
    const el = scrollerRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const target =
      TOTAL_DASHES > 1 ? (pageIdx / (TOTAL_DASHES - 1)) * maxScroll : 0;
    el.scrollTo({ left: target, behavior: "smooth" });
  };

  return (
    <section className="group/row mx-auto w-[min(1440px,96%)] pt-6 sm:pt-7">
      {/* Row header with bold title left & pagination dashes right (matching screenshots) */}
      <div className="mb-2.5 flex items-center justify-between gap-3 sm:mb-3">
        <div className="flex items-baseline gap-3 min-w-0">
          <h2 className="font-display m-0 truncate text-[1.15rem] font-extrabold tracking-[-0.03em] text-white sm:text-[1.38rem]">
            {title}
          </h2>
          {onSeeAll && (
            <button
              type="button"
              onClick={onSeeAll}
              className="hidden shrink-0 cursor-pointer border-0 bg-transparent p-0 text-[0.76rem] font-semibold text-zinc-400 transition-colors hover:text-white sm:inline-block"
            >
              Tout voir ›
            </button>
          )}
        </div>

        {/* Dash pagination bars matching screenshots */}
        {items.length > 3 && (
          <div className="flex shrink-0 items-center gap-[3px]" aria-label={`Pages ${title}`}>
            {Array.from({ length: TOTAL_DASHES }, (_, i) => {
              const active = i === activePage;
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => jumpToPage(i)}
                  aria-label={`Page ${i + 1}`}
                  className={`h-[3px] w-3.5 cursor-pointer rounded-[1px] border-0 p-0 transition-colors sm:w-4 ${
                    active ? "bg-white" : "bg-zinc-600/70 hover:bg-zinc-400"
                  }`}
                />
              );
            })}
          </div>
        )}
      </div>

      {/* Horizontal row wrapper with hover arrows */}
      <div className="relative">
        {canScrollLeft && (
          <button
            type="button"
            onClick={() => scrollByPage(-1)}
            aria-label={`Défiler ${title} vers la gauche`}
            className="absolute inset-y-0 left-0 z-20 hidden w-10 cursor-pointer items-center justify-center rounded-l-[8px] border-0 bg-gradient-to-r from-black/85 to-transparent text-2xl font-bold text-white opacity-0 transition-opacity hover:from-black/95 group-hover/row:opacity-100 md:flex"
          >
            ‹
          </button>
        )}

        <div
          ref={scrollerRef}
          className="no-scrollbar flex snap-x snap-mandatory gap-2.5 overflow-x-auto pb-2 sm:gap-3"
        >
          {items.map((item) => {
            const key = `${item.type}:${item.id}`;
            const rankNumber = rankMap?.get(key);
            const isTop10 =
              Boolean(rankNumber) ||
              top10Keys.has(key) ||
              parseFloat(item.rating) >= 8.6;
            const isRecent = item.year >= 2022;

            return (
              <LandscapeCard
                key={key}
                item={item}
                isTop10={isTop10}
                isRecent={isRecent}
                isSaved={watchlist.includes(item.id)}
                progressEntry={progressMap?.[key]}
                rankNumber={rankNumber}
                onPlay={onPlay}
                onInfo={onInfo}
                onToggleSave={onToggleSave}
                onDownload={onDownload}
                className="w-[70vw] shrink-0 snap-start sm:w-[44vw] md:w-[30vw] lg:w-[23.5%] xl:w-[19%]"
              />
            );
          })}
        </div>

        {canScrollRight && (
          <button
            type="button"
            onClick={() => scrollByPage(1)}
            aria-label={`Défiler ${title} vers la droite`}
            className="absolute inset-y-0 right-0 z-20 hidden w-10 cursor-pointer items-center justify-center rounded-r-[8px] border-0 bg-gradient-to-l from-black/85 to-transparent text-2xl font-bold text-white opacity-0 transition-opacity hover:from-black/95 group-hover/row:opacity-100 md:flex"
          >
            ›
          </button>
        )}
      </div>
    </section>
  );
}
