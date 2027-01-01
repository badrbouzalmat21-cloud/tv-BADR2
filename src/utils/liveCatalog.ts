import type { CatalogItem, MediaType } from "../data/catalog";
import { loadDlData } from "./stream";

type CompactCatalogTuple = [
  tmdbId: string,
  imdbId: string,
  kind: "m" | "t",
  title: string,
  year: number,
  rating: string,
  genre: string,
  director: string,
  synopsis: string,
  runtime: string,
  episodesPerSeason?: number[],
  cast?: string[],
  platformCodes?: string,
];

const PLATFORM_CODE_MAP: Record<string, string> = {
  n: "netflix",
  h: "max",
  d: "disney",
  p: "prime",
  a: "apple",
  s: "shahid",
};

interface CinemetaMeta {
  id?: string;
  imdb_id?: string;
  moviedb_id?: number | string;
  name?: string;
  type?: string;
  releaseInfo?: string;
  year?: string | number;
  imdbRating?: string | number;
  genres?: string[];
  genre?: string[];
  director?: string[];
  writer?: string[];
  cast?: string[];
  country?: string;
  awards?: string;
  description?: string;
  runtime?: string;
  videos?: { season?: number }[];
}

export interface RichMediaMeta {
  description?: string;
  cast: string[];
  director?: string;
  writers?: string[];
  country?: string;
  awards?: string;
  runtime?: string;
  imdbId?: string;
  rating?: string;
  backdropUrl?: string;
}

const EXTRA_SAVED_KEY = "tv_badr_extra_saved_v1";
const CINEMETA_BASE = "https://v3-cinemeta.strem.io";
export const MAX_CATALOG_YEAR = 2025;

const PALETTES: [string, string, string][] = [
  ["#1e293b", "#0f172a", "#05070c"],
  ["#3b151a", "#180c0f", "#070506"],
  ["#1b2d24", "#0d1611", "#050806"],
  ["#361d13", "#180e0a", "#070403"],
  ["#2b2235", "#14101a", "#060508"],
  ["#1c2a30", "#0d1417", "#050708"],
  ["#332819", "#16120c", "#070604"],
  ["#4a2b13", "#1d120a", "#080604"],
];

function hashPalette(str: string): [string, string, string] {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
  return PALETTES[Math.abs(h) % PALETTES.length];
}

function mapGenre(genres?: string[]): string {
  const g = (Array.isArray(genres) ? genres : []).map((s) => String(s).toLowerCase());
  if (g.some((x) => x.includes("animation") || x.includes("anime"))) return "Animation";
  if (g.some((x) => x.includes("sci-fi") || x.includes("science"))) return "Sci-Fi";
  if (g.some((x) => x.includes("crime"))) return "Crime";
  if (g.some((x) => x.includes("thriller") || x.includes("mystery") || x.includes("horror")))
    return "Thriller";
  if (
    g.some(
      (x) =>
        x.includes("action") ||
        x.includes("adventure") ||
        x.includes("war") ||
        x.includes("western")
    )
  )
    return "Action";
  return "Drame";
}

function parseYear(raw: unknown): number {
  const m = /\b(19\d\d|20\d\d)\b/.exec(String(raw ?? ""));
  return m ? parseInt(m[1], 10) : 2024;
}

function computeSeasons(videos?: { season?: number }[]): number[] {
  if (!Array.isArray(videos) || videos.length === 0) return [];
  const counts = new Map<number, number>();
  for (const v of videos) {
    const s = Number(v?.season);
    if (!Number.isFinite(s) || s <= 0) continue;
    counts.set(s, (counts.get(s) ?? 0) + 1);
  }
  if (counts.size === 0) return [];
  const maxS = Math.min(Math.max(...counts.keys()), 50);
  const arr: number[] = [];
  for (let s = 1; s <= maxS; s++) arr.push(counts.get(s) ?? 0);
  while (arr.length > 1 && arr[arr.length - 1] === 0) arr.pop();
  return arr;
}

function unpackTuple(row: CompactCatalogTuple): CatalogItem {
  const [id, imdbId, kind, title, year, rating, genre, director, synopsis, runtime, eps, cast, platformCodes] =
    row;
  const type: MediaType = kind === "t" ? "tv" : "movie";
  const [from, via, to] = hashPalette(id);
  const episodesPerSeason = type === "tv" && Array.isArray(eps) && eps.length > 0 ? eps : [];
  const seasons = type === "tv" ? Math.max(1, episodesPerSeason.length) : 0;
  const cleanCast = Array.isArray(cast) ? cast.filter(Boolean) : [];
  const platforms =
    typeof platformCodes === "string" && platformCodes.length > 0
      ? platformCodes
          .split("")
          .map((ch) => PLATFORM_CODE_MAP[ch])
          .filter((v): v is string => Boolean(v))
      : undefined;
  return {
    id,
    imdbId,
    title,
    type,
    year,
    rating,
    runtime: runtime || (type === "tv" ? `${seasons} saison${seasons > 1 ? "s" : ""}` : ""),
    genre,
    director,
    cast: cleanCast,
    synopsis,
    tagline: director ? `${director} · ${year}` : `${genre} · ${year}`,
    posterUrl: `https://images.metahub.space/poster/medium/${imdbId}/img`,
    backdropUrl: `https://images.metahub.space/background/large/${imdbId}/img`,
    seasons,
    episodesPerSeason,
    platforms,
    from,
    via,
    to,
  };
}

function metaToCatalogItem(meta: CinemetaMeta, fallbackType: MediaType): CatalogItem | null {
  const tmdbId = meta?.moviedb_id ? String(meta.moviedb_id) : "";
  const imdbId = String(meta?.imdb_id || meta?.id || "").trim();
  const title = String(meta?.name || "").trim();
  if (!tmdbId || !title || !/^tt\d+$/.test(imdbId)) return null;

  const type: MediaType =
    meta.type === "series" ? "tv" : meta.type === "movie" ? "movie" : fallbackType;
  const year = parseYear(meta.releaseInfo ?? meta.year);
  if (year > MAX_CATALOG_YEAR) return null;
  const rNum = parseFloat(String(meta.imdbRating ?? ""));
  const rating = Number.isFinite(rNum) && rNum > 0 ? rNum.toFixed(1) : "—";
  const genre = mapGenre(meta.genres ?? meta.genre);
  const director =
    Array.isArray(meta.director) && meta.director.length
      ? meta.director.slice(0, 2).join(", ")
      : Array.isArray(meta.writer) && meta.writer.length
        ? meta.writer.slice(0, 2).join(", ")
        : "";
  const rawSyn = String(meta.description ?? "").replace(/\s+/g, " ").trim();
  const synopsis =
    rawSyn && rawSyn.toLowerCase() !== "plot unknown." ? rawSyn.slice(0, 420) : "";
  const cast = Array.isArray(meta.cast)
    ? meta.cast.map((c) => String(c || "").trim()).filter(Boolean).slice(0, 8)
    : [];
  const episodesPerSeason = type === "tv" ? computeSeasons(meta.videos) : [];
  const seasons = type === "tv" ? Math.max(1, episodesPerSeason.length) : 0;
  const runtime =
    type === "tv"
      ? `${seasons} saison${seasons > 1 ? "s" : ""}`
      : String(meta.runtime ?? "").trim();
  const [from, via, to] = hashPalette(tmdbId);

  return {
    id: tmdbId,
    imdbId,
    title,
    type,
    year,
    rating,
    runtime,
    genre,
    director,
    cast,
    synopsis,
    tagline: director ? `${director} · ${year}` : `${genre} · ${year}`,
    posterUrl: `https://images.metahub.space/poster/medium/${imdbId}/img`,
    backdropUrl: `https://images.metahub.space/background/large/${imdbId}/img`,
    seasons,
    episodesPerSeason,
    from,
    via,
    to,
  };
}

let extraCache: CatalogItem[] | null = null;
let extraPromise: Promise<CatalogItem[]> | null = null;

export function loadExtraCatalog(): Promise<CatalogItem[]> {
  if (extraCache) return Promise.resolve(extraCache);
  if (extraPromise) return extraPromise;

  extraPromise = fetch("/catalog-extra.json", { cache: "default" })
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const rows = (await res.json()) as CompactCatalogTuple[];
      if (!Array.isArray(rows)) return [];
      const items = rows
        .map(unpackTuple)
        .filter((it) => it.year > 0 && it.year <= MAX_CATALOG_YEAR);
      extraCache = items;
      return items;
    })
    .catch(() => {
      extraPromise = null;
      return [];
    });

  return extraPromise;
}

async function fetchJson(url: string, ms = 10000): Promise<unknown> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), ms);
  try {
    const res = await fetch(url, { mode: "cors", signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function fetchMoreFromFlow(
  skipMovie: number,
  skipTv: number,
  existingKeys: Set<string>
): Promise<{ items: CatalogItem[]; nextSkipMovie: number; nextSkipTv: number; exhausted: boolean }> {
  const movieUrls = [
    `${CINEMETA_BASE}/catalog/movie/top/skip=${skipMovie}.json`,
    `${CINEMETA_BASE}/catalog/movie/top/skip=${skipMovie + 50}.json`,
  ];
  const tvUrls = [
    `${CINEMETA_BASE}/catalog/series/top/skip=${skipTv}.json`,
    `${CINEMETA_BASE}/catalog/series/top/skip=${skipTv + 50}.json`,
  ];

  const [m1, m2, t1, t2] = await Promise.all([
    ...movieUrls.map((u) => fetchJson(u)),
    ...tvUrls.map((u) => fetchJson(u)),
  ]);

  const collected: CatalogItem[] = [];
  const seen = new Set(existingKeys);

  const pushMetas = (raw: unknown, fallbackType: MediaType): number => {
    const metas = (raw as { metas?: CinemetaMeta[] } | null)?.metas;
    if (!Array.isArray(metas)) return 0;
    for (const m of metas) {
      const item = metaToCatalogItem(m, fallbackType);
      if (!item) continue;
      const key = `${item.type}:${item.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      collected.push(item);
    }
    return metas.length;
  };

  const countM = pushMetas(m1, "movie") + pushMetas(m2, "movie");
  const countT = pushMetas(t1, "tv") + pushMetas(t2, "tv");

  return {
    items: collected,
    nextSkipMovie: skipMovie + 100,
    nextSkipTv: skipTv + 100,
    exhausted: countM === 0 && countT === 0,
  };
}

export async function searchLiveFlow(
  rawQuery: string,
  existingKeys: Set<string>,
  signal?: AbortSignal
): Promise<CatalogItem[]> {
  const q = rawQuery.trim();
  if (q.length < 2) return [];
  const enc = encodeURIComponent(q);

  const safeFetch = async (url: string) => {
    try {
      const res = await fetch(url, { mode: "cors", signal });
      if (!res.ok) return null;
      return (await res.json()) as { metas?: CinemetaMeta[]; meta?: CinemetaMeta };
    } catch {
      return null;
    }
  };

  const [movieRes, seriesRes] = await Promise.all([
    safeFetch(`${CINEMETA_BASE}/catalog/movie/top/search=${enc}.json`),
    safeFetch(`${CINEMETA_BASE}/catalog/series/top/search=${enc}.json`),
  ]);

  const stubs: { imdb: string; type: MediaType }[] = [];
  const pushStubs = (list: CinemetaMeta[] | undefined, type: MediaType) => {
    if (!Array.isArray(list)) return;
    for (const m of list.slice(0, 8)) {
      const id = String(m?.id || m?.imdb_id || "").trim();
      if (/^tt\d+$/.test(id)) stubs.push({ imdb: id, type });
    }
  };
  pushStubs(movieRes?.metas, "movie");
  pushStubs(seriesRes?.metas, "tv");

  if (stubs.length === 0) return [];

  const details = await Promise.all(
    stubs.slice(0, 12).map((s) =>
      safeFetch(
        `${CINEMETA_BASE}/meta/${s.type === "tv" ? "series" : "movie"}/${s.imdb}.json`
      ).then((d) => (d?.meta ? metaToCatalogItem(d.meta, s.type) : null))
    )
  );

  const results: CatalogItem[] = [];
  const seen = new Set(existingKeys);
  for (const item of details) {
    if (!item) continue;
    const key = `${item.type}:${item.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    results.push(item);
  }
  return results;
}

export function loadSavedExtraItems(): Record<string, CatalogItem> {
  try {
    const raw = window.localStorage.getItem(EXTRA_SAVED_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, CatalogItem>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function persistSavedExtraItems(map: Record<string, CatalogItem>): void {
  try {
    window.localStorage.setItem(EXTRA_SAVED_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

const richMetaCache = new Map<string, RichMediaMeta>();

export function isPlaceholderSynopsis(text?: string): boolean {
  const s = (text ?? "").trim();
  if (!s || s.length < 22) return true;
  if (s.toLowerCase() === "plot unknown.") return true;
  if (s.includes(" — ") && s.endsWith(".") && s.length < 95) return true;
  return false;
}

export async function fetchRichMeta(item: CatalogItem): Promise<RichMediaMeta | null> {
  const key = `${item.type}:${item.id}`;
  const cached = richMetaCache.get(key);
  if (cached) return cached;

  let imdbId = item.imdbId ?? "";
  if (!imdbId) {
    try {
      const pack = await loadDlData();
      imdbId = pack.imdb[key] ?? "";
    } catch {
      imdbId = "";
    }
  }
  if (!imdbId) {
    // Fallback: quick search by title & type
    const enc = encodeURIComponent(item.title);
    const kindPath = item.type === "tv" ? "series" : "movie";
    const sRes = (await fetchJson(
      `${CINEMETA_BASE}/catalog/${kindPath}/top/search=${enc}.json`,
      6000
    )) as { metas?: CinemetaMeta[] } | null;
    const hit = sRes?.metas?.find((m) => /^tt\d+$/.test(String(m?.id || m?.imdb_id || "")));
    if (hit) imdbId = String(hit.id || hit.imdb_id);
  }
  if (!/^tt\d+$/.test(imdbId)) return null;

  const kindPath = item.type === "tv" ? "series" : "movie";
  const raw = (await fetchJson(`${CINEMETA_BASE}/meta/${kindPath}/${imdbId}.json`, 8000)) as {
    meta?: CinemetaMeta;
  } | null;
  const meta = raw?.meta;
  if (!meta) return null;

  const rawDesc = String(meta.description ?? "").replace(/\s+/g, " ").trim();
  const description =
    rawDesc && rawDesc.toLowerCase() !== "plot unknown." ? rawDesc : undefined;
  const cast = Array.isArray(meta.cast)
    ? meta.cast.map((c) => String(c || "").trim()).filter(Boolean).slice(0, 12)
    : [];
  const director =
    Array.isArray(meta.director) && meta.director.length
      ? meta.director.slice(0, 3).join(", ")
      : undefined;
  const writers =
    Array.isArray(meta.writer) && meta.writer.length
      ? meta.writer.slice(0, 3)
      : undefined;
  const rNum = parseFloat(String(meta.imdbRating ?? ""));
  const result: RichMediaMeta = {
    description,
    cast,
    director,
    writers,
    country: meta.country ? String(meta.country).trim() : undefined,
    awards: meta.awards ? String(meta.awards).trim() : undefined,
    runtime: meta.runtime ? String(meta.runtime).trim() : undefined,
    imdbId,
    rating: Number.isFinite(rNum) && rNum > 0 ? rNum.toFixed(1) : undefined,
    backdropUrl: `https://images.metahub.space/background/large/${imdbId}/img`,
  };
  richMetaCache.set(key, result);
  return result;
}
