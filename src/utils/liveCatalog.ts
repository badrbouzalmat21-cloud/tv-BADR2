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
  title?: string;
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
const I18N_CACHE_KEY = "tv_badr_i18n_v2";
const CINEMETA_BASE = "https://v3-cinemeta.strem.io";
const ARABCINEMETA_BASE = "https://arabcinemeta.osamayousry.com";
const HAS_ARABIC_RE = /[\u0600-\u06FF]/;
export const MAX_CATALOG_YEAR = 2026;

type I18nEntry = { ar?: string; en?: string; fr?: string; t?: string };
let bundledI18n: Record<string, I18nEntry> | null = null;
let bundledI18nPromise: Promise<Record<string, I18nEntry>> | null = null;

export function loadCatalogI18n(): Promise<Record<string, I18nEntry>> {
  if (bundledI18n) return Promise.resolve(bundledI18n);
  if (bundledI18nPromise) return bundledI18nPromise;
  bundledI18nPromise = fetch("/catalog-i18n.json", { cache: "default" })
    .then(async (res) => {
      if (!res.ok) return {};
      const data = (await res.json()) as Record<string, I18nEntry>;
      bundledI18n = data && typeof data === "object" ? data : {};
      return bundledI18n;
    })
    .catch(() => {
      bundledI18nPromise = null;
      return {};
    });
  return bundledI18nPromise;
}

export function looksFrench(text?: string): boolean {
  const s = String(text ?? "").trim();
  if (!s || HAS_ARABIC_RE.test(s)) return false;
  return (
    /[àâçéèêëîïôùûüÿœæ]/i.test(s) ||
    /\b(dans|pour|avec|mais|entre|contre|après|avant|lors|elle|elles|leur|leurs|chez|vers|sous|sans|d'un|d'une|l'|qu'|n'est|s'est|c'est|les|des|une)\b/i.test(
      s
    )
  );
}

const COUNTRY_AR: Record<string, string> = {
  "united states": "الولايات المتحدة",
  usa: "الولايات المتحدة",
  "united kingdom": "المملكة المتحدة",
  uk: "المملكة المتحدة",
  france: "فرنسا",
  germany: "ألمانيا",
  italy: "إيطاليا",
  spain: "إسبانيا",
  canada: "كندا",
  australia: "أستراليا",
  japan: "اليابان",
  "south korea": "كوريا الجنوبية",
  korea: "كوريا الجنوبية",
  china: "الصين",
  india: "الهند",
  turkey: "تركيا",
  egypt: "مصر",
  morocco: "المغرب",
  algeria: "الجزائر",
  tunisia: "تونس",
  "saudi arabia": "السعودية",
  "united arab emirates": "الإمارات",
  lebanon: "لبنان",
  syria: "سوريا",
  jordan: "الأردن",
  iraq: "العراق",
  kuwait: "الكويت",
  qatar: "قطر",
  palestine: "فلسطين",
  russia: "روسيا",
  brazil: "البرازيل",
  mexico: "المكسيك",
  sweden: "السويد",
  norway: "النرويج",
  denmark: "الدنمارك",
  netherlands: "هولندا",
  belgium: "بلجيكا",
  switzerland: "سويسرا",
  poland: "بولندا",
  ireland: "إيرلندا",
  "hong kong": "هونغ كونغ",
  "new zealand": "نيوزيلندا",
  "south africa": "جنوب أفريقيا",
  argentina: "الأرجنتين",
  iran: "إيران",
  thailand: "تايلاند",
  indonesia: "إندونيسيا",
  hungary: "المجر",
  "czech republic": "التشيك",
  austria: "النمسا",
  greece: "اليونان",
  portugal: "البرتغال",
  colombia: "كولومبيا",
  chile: "تشيلي",
  romania: "رومانيا",
  finland: "فنلندا",
  iceland: "آيسلندا",
  taiwan: "تايوان",
  philippines: "الفلبين",
};

const COUNTRY_FR: Record<string, string> = {
  "united states": "États-Unis",
  usa: "États-Unis",
  "united kingdom": "Royaume-Uni",
  uk: "Royaume-Uni",
  france: "France",
  germany: "Allemagne",
  italy: "Italie",
  spain: "Espagne",
  canada: "Canada",
  australia: "Australie",
  japan: "Japon",
  "south korea": "Corée du Sud",
  china: "Chine",
  india: "Inde",
  turkey: "Turquie",
  egypt: "Égypte",
  morocco: "Maroc",
  algeria: "Algérie",
  tunisia: "Tunisie",
  "saudi arabia": "Arabie saoudite",
  "united arab emirates": "Émirats arabes unis",
  lebanon: "Liban",
  syria: "Syrie",
  jordan: "Jordanie",
  iraq: "Irak",
  kuwait: "Koweït",
  qatar: "Qatar",
  palestine: "Palestine",
  russia: "Russie",
  brazil: "Brésil",
  mexico: "Mexique",
  sweden: "Suède",
  norway: "Norvège",
  denmark: "Danemark",
  netherlands: "Pays-Bas",
  belgium: "Belgique",
  switzerland: "Suisse",
  poland: "Pologne",
  ireland: "Irlande",
  "hong kong": "Hong Kong",
  "new zealand": "Nouvelle-Zélande",
  "south africa": "Afrique du Sud",
  argentina: "Argentine",
  thailand: "Thaïlande",
  indonesia: "Indonésie",
  hungary: "Hongrie",
  "czech republic": "Tchéquie",
  austria: "Autriche",
  greece: "Grèce",
  portugal: "Portugal",
  colombia: "Colombie",
  romania: "Roumanie",
  finland: "Finlande",
  iceland: "Islande",
  taiwan: "Taïwan",
  philippines: "Philippines",
};

export function localizeCountry(raw: string | undefined, lang: "fr" | "en" | "ar"): string {
  const s = String(raw ?? "").trim();
  if (!s || lang === "en") return s;
  const dict = lang === "ar" ? COUNTRY_AR : COUNTRY_FR;
  const sep = lang === "ar" ? "، " : ", ";
  return s
    .split(/[,،]/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => dict[p.toLowerCase()] ?? p)
    .join(sep);
}

export function localizeRuntime(raw: string | undefined, lang: "fr" | "en" | "ar"): string {
  const s = String(raw ?? "").trim();
  if (!s) return "";
  if (lang === "ar") {
    return s
      .replace(/(\d+)\s*h\s*(\d+)\s*m?/i, "$1 س $2 د")
      .replace(/(\d+)\s*min\b/i, "$1 د")
      .replace(/(\d+)\s*h\b/i, "$1 س")
      .replace(/(\d+)\s*saisons?/i, "$1 مواسم")
      .replace(/(\d+)\s*seasons?/i, "$1 مواسم");
  }
  if (lang === "en") {
    return s.replace(/(\d+)\s*saisons?/i, (_, n) => `${n} season${Number(n) > 1 ? "s" : ""}`);
  }
  return s.replace(/(\d+)\s*seasons?/i, (_, n) => `${n} saison${Number(n) > 1 ? "s" : ""}`);
}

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
const transInFlight = new Map<string, Promise<string | undefined>>();
let transMem: Record<string, string> | null = null;

function readTransCache(): Record<string, string> {
  if (transMem) return transMem;
  try {
    const raw = window.localStorage.getItem(I18N_CACHE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    transMem = parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    transMem = {};
  }
  return transMem;
}

function saveTransEntry(cacheKey: string, text: string): void {
  const map = readTransCache();
  map[cacheKey] = text;
  const keys = Object.keys(map);
  if (keys.length > 400) {
    for (const k of keys.slice(0, keys.length - 400)) delete map[k];
  }
  try {
    window.localStorage.setItem(I18N_CACHE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

export function getCachedLocalizedMeta(
  item: CatalogItem,
  lang: "fr" | "en" | "ar"
): RichMediaMeta | null {
  const baseKey = `${item.type}:${item.id}`;
  const full = richMetaCache.get(`${lang}:${baseKey}`);
  if (full) return full;
  const bundled = bundledI18n?.[baseKey];
  const cachedDesc = readTransCache()[`${lang}:${baseKey}`];
  const desc = cachedDesc || (lang === "ar" ? bundled?.ar : lang === "fr" ? bundled?.fr : bundled?.en);
  const title = lang === "ar" ? (HAS_ARABIC_RE.test(item.title) ? item.title : bundled?.t) : undefined;
  if (desc || title) {
    return { title, description: desc, cast: [] };
  }
  return null;
}

export function getCachedArabicMeta(item: CatalogItem): RichMediaMeta | null {
  return getCachedLocalizedMeta(item, "ar");
}

function cleanWikiSummary(s: string): string {
  const clean = s.replace(/\s+/g, " ").trim();
  if (clean.length <= 380) return clean;
  const cut = clean.slice(0, 380);
  const dot = Math.max(cut.lastIndexOf("."), cut.lastIndexOf("،"));
  return (dot > 120 ? cut.slice(0, dot + 1) : cut).trim();
}

async function fetchWikiLocalized(
  title: string,
  targetLang: "ar" | "fr"
): Promise<{ title?: string; extract?: string } | null> {
  try {
    const ll = (await fetchJson(
      `https://en.wikipedia.org/w/api.php?action=query&origin=*&titles=${encodeURIComponent(
        title
      )}&redirects=1&prop=langlinks&lllang=${targetLang}&format=json`,
      4500
    )) as { query?: { pages?: Record<string, { langlinks?: { "*": string }[] }> } } | null;
    const pages = Object.values(ll?.query?.pages ?? {});
    const tTitle = pages[0]?.langlinks?.[0]?.["*"];
    if (!tTitle) return null;
    const sum = (await fetchJson(
      `https://${targetLang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(tTitle)}`,
      4500
    )) as { extract?: string; type?: string } | null;
    if (!sum?.extract || sum.type === "disambiguation") return null;
    if (targetLang === "ar" && !HAS_ARABIC_RE.test(sum.extract)) return null;
    const cleanedTitle = tTitle
      .replace(/\s*\([^)]*(فلم|فيلم|مسلسل|أنمي|رواية|شخصية|سلسلة|film|TV series|series)[^)]*\)\s*/gi, "")
      .trim();
    return {
      title: targetLang === "ar" && HAS_ARABIC_RE.test(cleanedTitle) ? cleanedTitle : undefined,
      extract: cleanWikiSummary(sum.extract),
    };
  } catch {
    return null;
  }
}

async function translateText(
  cacheKey: string,
  text: string,
  targetLang: "ar" | "fr" | "en",
  sourceLangHint?: "ar" | "fr" | "en"
): Promise<string | undefined> {
  const clean = text.replace(/\s+/g, " ").trim().slice(0, 440);
  if (!clean) return undefined;
  if (targetLang === "ar" && HAS_ARABIC_RE.test(clean)) return clean;
  if (targetLang === "fr" && looksFrench(clean)) return clean;

  const fullKey = `${targetLang}:${cacheKey}`;
  const cached = readTransCache()[fullKey];
  if (cached) {
    if (targetLang !== "ar" || HAS_ARABIC_RE.test(cached)) return cached;
  }
  const existing = transInFlight.get(fullKey);
  if (existing) return existing;

  const srcLang =
    sourceLangHint ??
    (HAS_ARABIC_RE.test(clean) ? "ar" : looksFrench(clean) ? "fr" : "en");
  if (srcLang === targetLang) return clean;

  const job = (async () => {
    try {
      const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
        clean
      )}&langpair=${encodeURIComponent(`${srcLang}|${targetLang}`)}`;
      const res = (await fetchJson(url, 5500)) as {
        responseStatus?: number;
        responseData?: { translatedText?: string };
      } | null;
      const out = String(res?.responseData?.translatedText ?? "").trim();
      if (
        out &&
        !/MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(out) &&
        (targetLang !== "ar" || HAS_ARABIC_RE.test(out))
      ) {
        saveTransEntry(fullKey, out);
        return out;
      }
    } catch {
      // ignore translation failure
    } finally {
      transInFlight.delete(fullKey);
    }
    return undefined;
  })();

  transInFlight.set(fullKey, job);
  return job;
}

export function isPlaceholderSynopsis(text?: string): boolean {
  const s = (text ?? "").trim();
  if (!s || s.length < 22) return true;
  if (s.toLowerCase() === "plot unknown.") return true;
  if (s.includes(" — ") && s.endsWith(".") && s.length < 95) return true;
  return false;
}

export async function fetchRichMeta(
  item: CatalogItem,
  lang: "fr" | "en" | "ar" = "fr"
): Promise<RichMediaMeta | null> {
  const baseKey = `${item.type}:${item.id}`;
  const key = `${lang}:${baseKey}`;
  const cached = richMetaCache.get(key);
  if (cached) return cached;

  const bundledMap = await loadCatalogI18n();
  const bundled = bundledMap[baseKey];

  let imdbId = item.imdbId ?? "";
  if (!imdbId) {
    try {
      const pack = await loadDlData();
      imdbId = pack.imdb[baseKey] ?? "";
    } catch {
      imdbId = "";
    }
  }
  if (!imdbId) {
    const enc = encodeURIComponent(item.title);
    const kindPath = item.type === "tv" ? "series" : "movie";
    const sRes = (await fetchJson(
      `${CINEMETA_BASE}/catalog/${kindPath}/top/search=${enc}.json`,
      5000
    )) as { metas?: CinemetaMeta[] } | null;
    const hit = sRes?.metas?.find((m) => /^tt\d+$/.test(String(m?.id || m?.imdb_id || "")));
    if (hit) imdbId = String(hit.id || hit.imdb_id);
  }

  const kindPath = item.type === "tv" ? "series" : "movie";
  const hasValidImdb = /^tt\d+$/.test(imdbId);
  const [rawCine, rawArab] = await Promise.all([
    hasValidImdb
      ? (fetchJson(`${CINEMETA_BASE}/meta/${kindPath}/${imdbId}.json`, 6500) as Promise<{
          meta?: CinemetaMeta;
        } | null>)
      : Promise.resolve(null),
    lang === "ar" && hasValidImdb
      ? (fetchJson(`${ARABCINEMETA_BASE}/meta/${kindPath}/${imdbId}.json`, 5000) as Promise<{
          meta?: CinemetaMeta;
        } | null>)
      : Promise.resolve(null),
  ]);
  const meta = rawCine?.meta ?? rawArab?.meta ?? null;
  const arabMeta = rawArab?.meta ?? null;

  const cineDescRaw = String(meta?.description ?? "").replace(/\s+/g, " ").trim();
  const arabDescRaw = String(arabMeta?.description ?? "").replace(/\s+/g, " ").trim();
  const cleanCineDesc =
    cineDescRaw && cineDescRaw.toLowerCase() !== "plot unknown." ? cineDescRaw : undefined;
  const cleanArabDesc =
    arabDescRaw && arabDescRaw.toLowerCase() !== "plot unknown." ? arabDescRaw : undefined;
  const cleanItemSyn =
    !isPlaceholderSynopsis(item.synopsis) ? item.synopsis.trim() : undefined;

  let description: string | undefined;
  let title: string | undefined;

  if (lang === "ar") {
    title = HAS_ARABIC_RE.test(item.title)
      ? item.title
      : bundled?.t ||
        (arabMeta?.name && HAS_ARABIC_RE.test(arabMeta.name)
          ? arabMeta.name.normalize("NFKC").trim()
          : undefined);

    if (bundled?.ar && HAS_ARABIC_RE.test(bundled.ar)) {
      description = bundled.ar;
    } else if (cleanArabDesc && HAS_ARABIC_RE.test(cleanArabDesc)) {
      description = cleanArabDesc;
    } else if (cleanItemSyn && HAS_ARABIC_RE.test(cleanItemSyn)) {
      description = cleanItemSyn;
    } else {
      const localCached = readTransCache()[`ar:${baseKey}`];
      if (localCached && HAS_ARABIC_RE.test(localCached)) {
        description = localCached;
      } else {
        const srcText = cleanCineDesc || bundled?.en || cleanItemSyn || "";
        if (srcText) {
          description = await translateText(baseKey, srcText, "ar");
        }
        if (!description) {
          const wiki = await fetchWikiLocalized(item.title, "ar");
          if (wiki?.extract) {
            description = wiki.extract;
            saveTransEntry(`ar:${baseKey}`, wiki.extract);
          }
          if (!title && wiki?.title) title = wiki.title;
        }
      }
    }
  } else if (lang === "en") {
    if (bundled?.en && !looksFrench(bundled.en) && !HAS_ARABIC_RE.test(bundled.en)) {
      description = bundled.en;
    } else if (cleanCineDesc && !HAS_ARABIC_RE.test(cleanCineDesc)) {
      description = cleanCineDesc;
    } else if (cleanItemSyn && !looksFrench(cleanItemSyn) && !HAS_ARABIC_RE.test(cleanItemSyn)) {
      description = cleanItemSyn;
    } else if (cleanItemSyn) {
      description = await translateText(baseKey, cleanItemSyn, "en");
    }
  } else {
    // French
    if (bundled?.fr && looksFrench(bundled.fr)) {
      description = bundled.fr;
    } else if (cleanItemSyn && looksFrench(cleanItemSyn)) {
      description = cleanItemSyn;
    } else {
      const localCached = readTransCache()[`fr:${baseKey}`];
      if (localCached) {
        description = localCached;
      } else {
        const srcText = cleanCineDesc || bundled?.en || cleanItemSyn || "";
        if (srcText && !looksFrench(srcText)) {
          description = await translateText(baseKey, srcText, "fr");
          if (!description) {
            const wiki = await fetchWikiLocalized(item.title, "fr");
            if (wiki?.extract) {
              description = wiki.extract;
              saveTransEntry(`fr:${baseKey}`, wiki.extract);
            }
          }
        } else {
          description = srcText || undefined;
        }
      }
    }
  }

  const castSource =
    Array.isArray(meta?.cast) && meta.cast.length > 0
      ? meta.cast
      : Array.isArray(arabMeta?.cast)
        ? arabMeta.cast
        : [];
  const cast = castSource.map((c) => String(c || "").trim()).filter(Boolean).slice(0, 12);
  const director =
    Array.isArray(meta?.director) && meta.director.length
      ? meta.director.slice(0, 3).join(", ")
      : Array.isArray(arabMeta?.director) && arabMeta.director.length
        ? arabMeta.director.slice(0, 3).join(", ")
        : undefined;
  const writers =
    Array.isArray(meta?.writer) && meta.writer.length
      ? meta.writer.slice(0, 3)
      : undefined;
  const rawAwards = meta?.awards ? String(meta.awards).trim() : undefined;
  const awards =
    rawAwards && lang !== "en"
      ? (await translateText(`aw:${baseKey}`, rawAwards, lang, "en")) ?? rawAwards
      : rawAwards;
  const rawCountry = meta?.country
    ? String(meta.country).trim()
    : arabMeta?.country
      ? String(arabMeta.country).trim()
      : item.country;
  const rawRuntime = meta?.runtime
    ? String(meta.runtime).trim()
    : arabMeta?.runtime
      ? String(arabMeta.runtime).trim()
      : item.runtime;
  const rNum = parseFloat(String(meta?.imdbRating ?? arabMeta?.imdbRating ?? ""));

  const result: RichMediaMeta = {
    title,
    description: description || cleanItemSyn || cleanCineDesc,
    cast,
    director,
    writers,
    country: localizeCountry(rawCountry, lang) || undefined,
    awards,
    runtime: localizeRuntime(rawRuntime, lang) || undefined,
    imdbId: hasValidImdb ? imdbId : undefined,
    rating: Number.isFinite(rNum) && rNum > 0 ? rNum.toFixed(1) : undefined,
    backdropUrl: hasValidImdb
      ? `https://images.metahub.space/background/large/${imdbId}/img`
      : undefined,
  };
  richMetaCache.set(key, result);
  return result;
}
