import type { CatalogItem } from "../data/catalog";

interface HeroArtworkEntry {
  url: string;
  objectPosition: string;
}

const HERO_ARTWORK: Record<string, HeroArtworkEntry> = {
  "movie:693134": {
    url: "/assets/hero/tt15239678.webp",
    objectPosition: "center 40%",
  },
  "movie:157336": {
    url: "/assets/hero/tt0816692.webp",
    objectPosition: "center center",
  },
  "movie:155": {
    url: "/assets/hero/tt0468569.webp",
    objectPosition: "center 34%",
  },
  "tv:1396": {
    url: "/assets/hero/tt0903747.webp",
    objectPosition: "center 24%",
  },
  "movie:872585": {
    url: "/assets/hero/tt15398776.webp",
    objectPosition: "center 22%",
  },
  "tv:100088": {
    url: "/assets/hero/tt3581920.webp",
    objectPosition: "center 20%",
  },
  "movie:27205": {
    url: "/assets/hero/tt1375666.webp",
    objectPosition: "center 52%",
  },
  "tv:1399": {
    url: "/assets/hero/tt0944947.webp",
    objectPosition: "center 60%",
  },
};

export function getHeroArtwork(item: CatalogItem): HeroArtworkEntry | null {
  return HERO_ARTWORK[`${item.type}:${item.id}`] ?? null;
}

export function upgradePosterWebp(url?: string, width = 1000): string | undefined {
  if (!url) return undefined;
  if (url.includes("m.media-amazon.com/images/") && url.includes("_V1_UX500_.jpg")) {
    return url.replace("_V1_UX500_.jpg", `_V1_FMwebp_UX${width}_.webp`);
  }
  return url;
}
