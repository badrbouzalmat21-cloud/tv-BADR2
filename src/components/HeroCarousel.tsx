import { useEffect, useRef, useState } from "react";
import { Check, Download, Info, Play, Plus } from "lucide-react";
import type { CatalogItem } from "../data/catalog";
import { getHeroArtwork, upgradePosterWebp } from "../utils/artwork";

interface HeroCarouselProps {
  slides: CatalogItem[];
  watchlist: string[];
  paused: boolean;
  hasTopBar?: boolean;
  onPlay: (item: CatalogItem) => void;
  onInfo: (item: CatalogItem) => void;
  onDownload: (item: CatalogItem) => void;
  onToggleSave: (id: string) => void;
}

export function HeroCarousel({
  slides,
  watchlist,
  paused,
  hasTopBar = false,
  onPlay,
  onInfo,
  onDownload,
  onToggleSave,
}: HeroCarouselProps) {
  const [heroIdx, setHeroIdx] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const touchStartX = useRef<number | null>(null);

  const count = slides.length;
  const activeIdx = count ? heroIdx % count : 0;
  const nextIdx = count > 1 ? (activeIdx + 1) % count : 0;
  const item = slides[activeIdx];

  useEffect(() => {
    if (paused || hovered || count <= 1) return;
    const timer = window.setInterval(() => {
      setHeroIdx((prev) => (prev + 1) % count);
    }, 3500);
    return () => window.clearInterval(timer);
  }, [paused, hovered, count]);

  if (!item) return null;

  const isSaved = watchlist.includes(item.id);
  const go = (delta: number) => {
    setHeroIdx((prev) => (prev + delta + count) % count);
  };

  return (
    <section
      className="relative flex min-h-[490px] w-full flex-col justify-end overflow-hidden border-b border-white/[0.06] bg-[#070709] sm:min-h-[520px] lg:min-h-[580px] xl:min-h-[620px]"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onTouchStart={(e) => {
        touchStartX.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        if (touchStartX.current === null) return;
        const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
        const delta = endX - touchStartX.current;
        touchStartX.current = null;
        if (Math.abs(delta) > 40) {
          go(delta < 0 ? 1 : -1);
        }
      }}
    >
      {/* Background slides (4K WebP widescreen) */}
      <div className="pointer-events-none absolute inset-0">
        {slides.map((slide, i) => {
          const active = i === activeIdx;
          const shouldEagerLoad = active || i === nextIdx || i === 0;
          const heroArt = getHeroArtwork(slide);
          const primarySrc = heroArt?.url ?? upgradePosterWebp(slide.posterUrl, 2400);
          const fallbackSrc = upgradePosterWebp(slide.posterUrl, 1200) ?? slide.posterUrl;
          const primaryBroken = Boolean(brokenImages[`hero:${slide.id}`]);
          const fallbackBroken = Boolean(brokenImages[`fb:${slide.id}`]);
          const src = !primaryBroken ? primarySrc : !fallbackBroken ? fallbackSrc : undefined;
          const imgKey = !primaryBroken ? `hero:${slide.id}` : `fb:${slide.id}`;
          return (
            <div
              key={`${slide.type}:${slide.id}`}
              className={`absolute inset-0 transition-opacity duration-700 ease-out ${
                active ? "opacity-100" : "opacity-0"
              }`}
              style={{
                background: `radial-gradient(ellipse 80% 80% at 72% 35%, ${slide.from} 0%, ${slide.via} 48%, #050505 100%)`,
              }}
            >
              {src && (
                <img
                  src={src}
                  alt=""
                  loading={shouldEagerLoad ? "eager" : "lazy"}
                  decoding={active ? "sync" : "async"}
                  fetchPriority={active ? "high" : shouldEagerLoad ? "auto" : "low"}
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setBrokenImages((prev) => ({ ...prev, [imgKey]: true }))
                  }
                  className="h-full w-full object-cover opacity-100 brightness-100"
                  style={{
                    objectPosition: heroArt && !primaryBroken ? heroArt.objectPosition : "center 22%",
                  }}
                />
              )}
            </div>
          );
        })}
        {/* Light cinematic scrims — keeps cover image bright & natural while text stays readable */}
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(90deg, rgba(8,8,10,0.68) 0%, rgba(8,8,10,0.32) 38%, rgba(8,8,10,0) 68%)",
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgba(8,8,10,0) 0%, rgba(8,8,10,0.12) 55%, rgba(11,11,14,0.85) 92%, #0b0b0e 100%)",
          }}
        />
      </div>

      {/* Prev / Next arrows on tablet+ */}
      {count > 1 && (
        <>
          <button
            type="button"
            onClick={() => go(-1)}
            aria-label="Slide précédent"
            className="absolute left-3 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-black/45 text-xl text-white transition-colors hover:bg-black/75 sm:flex"
          >
            ‹
          </button>
          <button
            type="button"
            onClick={() => go(1)}
            aria-label="Slide suivant"
            className="absolute right-3 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-black/45 text-xl text-white transition-colors hover:bg-black/75 sm:flex"
          >
            ›
          </button>
        </>
      )}

      {/* Content */}
      <div
        className={`relative z-10 mx-auto w-[min(1360px,92%)] pb-7 sm:w-[min(1360px,94%)] sm:pb-10 ${
          hasTopBar ? "pt-32 sm:pt-36 lg:pt-24" : "pt-24"
        }`}
      >
        <div className="max-w-[640px]">
          <div className="mb-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[0.72rem] tabular-nums text-zinc-200/95 sm:mb-2.5 sm:gap-x-2 sm:text-[0.76rem]">
            <span className="font-bold text-[#ff3b46]">
              À la une · {activeIdx + 1}/{count}
            </span>
            <span className="opacity-50">·</span>
            <span>{item.type === "tv" ? "Série" : "Film"}</span>
            <span className="opacity-50">·</span>
            <span>{item.year}</span>
            <span className="opacity-50">·</span>
            <span>{item.genre}</span>
            <span className="opacity-50">·</span>
            <span className="font-semibold text-amber-400">★ {item.rating}</span>
            {item.runtime && (
              <>
                <span className="hidden opacity-50 sm:inline">·</span>
                <span className="hidden text-zinc-300 sm:inline">{item.runtime}</span>
              </>
            )}
          </div>

          <h1 className="font-display m-0 text-balance text-[clamp(1.75rem,7.2vw,3.3rem)] font-black leading-[1.04] tracking-[-0.03em] text-white drop-shadow-[0_3px_16px_rgba(0,0,0,0.85)]">
            {item.title}
          </h1>

          {item.synopsis && (
            <p className="mt-2.5 line-clamp-2 max-w-[54ch] text-[0.84rem] leading-relaxed text-zinc-100/90 drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)] sm:mt-3 sm:line-clamp-3 sm:text-[0.96rem]">
              {item.synopsis}
            </p>
          )}

          {/* Mobile: pro streaming action bar (1 strong Play CTA + 3 sleek icon-label actions) */}
          <div className="mt-4 flex items-center gap-2 sm:hidden">
            <button
              type="button"
              onClick={() => onPlay(item)}
              className="inline-flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl border-0 bg-[#e50914] px-4 text-[0.88rem] font-bold text-white shadow-[0_8px_22px_rgba(229,9,20,0.45)] transition-transform active:scale-[0.98]"
            >
              <Play className="h-4 w-4 shrink-0 fill-current" />
              <span>Regarder</span>
            </button>
            <button
              type="button"
              onClick={() => onInfo(item)}
              aria-label="Plus d'infos"
              className="flex h-11 w-12 shrink-0 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border border-white/15 bg-black/55 text-zinc-100 backdrop-blur-md active:bg-white/15"
            >
              <Info className="h-4 w-4" />
              <span className="text-[9px] font-medium leading-none">Infos</span>
            </button>
            <button
              type="button"
              onClick={() => onToggleSave(item.id)}
              aria-label={isSaved ? "Retirer de ma liste" : "Ajouter à ma liste"}
              className={`flex h-11 w-12 shrink-0 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border backdrop-blur-md active:bg-white/15 ${
                isSaved
                  ? "border-[#e50914]/70 bg-[#e50914]/25 text-white"
                  : "border-white/15 bg-black/55 text-zinc-100"
              }`}
            >
              {isSaved ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              <span className="text-[9px] font-medium leading-none">Liste</span>
            </button>
            <button
              type="button"
              onClick={() => onDownload(item)}
              aria-label="Télécharger"
              className="flex h-11 w-12 shrink-0 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border border-white/15 bg-black/55 text-zinc-100 backdrop-blur-md active:bg-white/15"
            >
              <Download className="h-4 w-4" />
              <span className="text-[9px] font-medium leading-none">DL</span>
            </button>
          </div>

          {/* Desktop action row */}
          <div className="mt-5 hidden flex-wrap items-center gap-2.5 sm:flex">
            <button
              type="button"
              onClick={() => onPlay(item)}
              className="inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg border-0 bg-[#e50914] px-5 py-2 text-[0.9rem] font-bold text-white shadow-lg shadow-black/40 transition-colors hover:bg-[#c90812]"
            >
              <Play className="h-4 w-4 shrink-0 fill-current" />
              <span>Regarder</span>
            </button>
            <button
              type="button"
              onClick={() => onInfo(item)}
              className="inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-white/30 bg-black/60 px-4 py-2 text-[0.86rem] font-semibold text-white backdrop-blur-sm transition-colors hover:border-white/60 hover:bg-black/75"
            >
              <Info className="h-4 w-4 shrink-0" />
              <span>Plus d&apos;infos</span>
            </button>
            <button
              type="button"
              onClick={() => onDownload(item)}
              className="inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-white/25 bg-[#17171d]/85 px-4 py-2 text-[0.86rem] font-semibold text-white backdrop-blur-sm transition-colors hover:border-white/50"
            >
              <Download className="h-4 w-4 shrink-0" />
              <span>Télécharger</span>
            </button>
            <button
              type="button"
              onClick={() => onToggleSave(item.id)}
              className={`inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border px-4 py-2 text-[0.86rem] font-semibold backdrop-blur-sm transition-colors ${
                isSaved
                  ? "border-[#e50914]/70 bg-[#e50914]/25 text-white"
                  : "border-white/20 bg-black/55 text-zinc-100 hover:border-white/45"
              }`}
            >
              {isSaved ? <Check className="h-4 w-4 shrink-0" /> : <Plus className="h-4 w-4 shrink-0" />}
              <span>{isSaved ? "Dans ma liste" : "Ma liste"}</span>
            </button>
          </div>

          {/* Dots */}
          {count > 1 && (
            <div className="mt-5 flex items-center justify-center gap-2 sm:mt-6 sm:justify-start" role="tablist" aria-label="Diaporama">
              {slides.map((s, i) => {
                const active = i === activeIdx;
                return (
                  <button
                    key={s.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-label={`Aller à ${s.title}`}
                    onClick={() => setHeroIdx(i)}
                    className={`h-1.5 cursor-pointer rounded-full border-0 p-0 transition-all duration-300 ${
                      active ? "w-7 bg-[#e50914]" : "w-2.5 bg-white/35 hover:bg-white/60"
                    }`}
                  />
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
