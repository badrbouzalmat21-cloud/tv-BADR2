import type { CatalogItem } from "../data/catalog";
import { loadDlData } from "./stream";

export const CINEJOY_BASE = "https://cinejoy.pk";
export const VEDGE_BASE = "https://vedge.cursed.st";
const CJ_SUBS_API = "https://subs2.wing.st/subtitles";
const STREMIO_SUBS_API = "https://opensubtitles-v3.strem.io/subtitles";

export const CJ_SUB_LABELS: Record<string, string> = {
  ar: "العربية",
  fr: "Français",
  en: "English",
};

export interface CinejoySubCandidate {
  url: string;
  language?: string;
  type?: string;
  display?: string;
  voteRef?: boolean | number | string;
  fpsMilli?: number;
  season?: number;
  episode?: number;
  source?: "stremio" | "wing";
}

export interface CinejoySubOptionGroup {
  lang: string;
  isFallback: boolean;
  options: CinejoySubCandidate[];
}

export function buildCinejoyWatchUrl(
  id: string,
  season: number | "",
  episode: number | ""
): string {
  const eid = encodeURIComponent(id);
  if (season && episode) {
    return `${CINEJOY_BASE}/watch/tv/${eid}/${encodeURIComponent(season)}/${encodeURIComponent(episode)}`;
  }
  return `${CINEJOY_BASE}/watch/movie/${eid}`;
}

export function buildVedgeUrl(
  imdbId: string,
  type: "movie" | "tv",
  season: number | "",
  episode: number | ""
): string {
  const cleanImdb = imdbId.trim();
  if (!/^tt\d+$/.test(cleanImdb)) return "";
  if (type === "tv" || (season && episode)) {
    return `${VEDGE_BASE}/tv/${encodeURIComponent(cleanImdb)}/${encodeURIComponent(season || 1)}/${encodeURIComponent(episode || 1)}/master.m3u8`;
  }
  return `${VEDGE_BASE}/movie/${encodeURIComponent(cleanImdb)}/master.m3u8`;
}

export async function resolveItemImdbId(item: CatalogItem): Promise<string> {
  const direct = (item.imdbId ?? "").trim();
  if (/^tt\d+$/.test(direct)) return direct;
  try {
    const pack = await loadDlData();
    const mapped = (pack.imdb[`${item.type}:${item.id}`] ?? "").trim();
    return /^tt\d+$/.test(mapped) ? mapped : "";
  } catch {
    return "";
  }
}

const subListCache = new Map<string, Promise<CinejoySubCandidate[]>>();
const subResolvedCache = new Map<string, CinejoySubCandidate[]>();
const subCacheKeys: string[] = [];
const prefetchInFlight = new Set<string>();

const subVttCache = new Map<string, string>();
const subVttKeys: string[] = [];

export interface SubtitleTimingStats {
  cueCount: number;
  arabicChars: number;
  firstSec: number;
  lastSec: number;
  dialogueLastSec: number;
  signature: string;
}

const subStatsCache = new Map<string, SubtitleTimingStats>();

function cacheVtt(url: string, vtt: string): void {
  if (subVttCache.has(url)) return;
  subVttCache.set(url, vtt);
  subVttKeys.push(url);
  while (subVttKeys.length > 48) {
    const oldest = subVttKeys.shift();
    if (oldest) {
      subVttCache.delete(oldest);
      subStatsCache.delete(oldest);
    }
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit | undefined,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    globalThis.clearTimeout(timer);
  }
}

function cinejoySubKey(item: CatalogItem, season: number, episode: number): string {
  const isTv = item.type === "tv";
  return `${isTv ? "tv:" : "movie:"}${item.id}${isTv ? `:${season || 1}:${episode || 1}` : ""}`;
}

function cinejoySubApiUrl(item: CatalogItem, season: number, episode: number): string {
  const isTv = item.type === "tv";
  let q = `type=${isTv ? "tv" : "movie"}&tmdb=${encodeURIComponent(item.id)}`;
  if (isTv) {
    q += `&season=${encodeURIComponent(season || 1)}&episode=${encodeURIComponent(episode || 1)}`;
  }
  return `${CJ_SUBS_API}?${q}`;
}

function stremioSubApiUrl(
  imdbId: string,
  isTv: boolean,
  season: number,
  episode: number
): string {
  const clean = imdbId.trim();
  if (isTv) {
    return `${STREMIO_SUBS_API}/series/${encodeURIComponent(clean)}:${encodeURIComponent(season || 1)}:${encodeURIComponent(episode || 1)}.json`;
  }
  return `${STREMIO_SUBS_API}/movie/${encodeURIComponent(clean)}.json`;
}

interface RawStremioSub {
  url?: string;
  lang?: string;
  subtitleFileName?: string;
  movieReleaseName?: string;
  releaseFormat?: string;
  fpsMilli?: number;
  season?: number;
  episode?: number;
}

async function fetchStremioArabicSubs(
  imdbId: string,
  isTv: boolean,
  season: number,
  episode: number
): Promise<CinejoySubCandidate[]> {
  if (!/^tt\d+$/.test(imdbId.trim())) return [];
  const r = await fetchWithTimeout(
    stremioSubApiUrl(imdbId, isTv, season, episode),
    { headers: { Accept: "application/json" } },
    3500
  );
  if (!r.ok) return [];
  const j = (await r.json()) as { subtitles?: RawStremioSub[] };
  if (!Array.isArray(j?.subtitles)) return [];

  const targetS = season || 1;
  const targetE = episode || 1;
  const out: CinejoySubCandidate[] = [];
  for (const s of j.subtitles) {
    if (!s || !s.url) continue;
    const l = String(s.lang ?? "").trim().toLowerCase();
    if (!(l === "ara" || l === "ar" || l === "arabic" || l.startsWith("ar-") || l.startsWith("ar_"))) {
      continue;
    }
    if (isTv) {
      const sNum = Number(s.season);
      const eNum = Number(s.episode);
      if (sNum > 0 && sNum !== targetS) continue;
      if (eNum > 0 && eNum !== targetE) continue;
    }
    const display =
      (s.subtitleFileName || s.movieReleaseName || "Arabic").trim();
    out.push({
      url: s.url,
      language: "ar",
      type: "srt",
      display,
      voteRef: Boolean(s.releaseFormat || s.fpsMilli),
      fpsMilli: typeof s.fpsMilli === "number" ? s.fpsMilli : undefined,
      season: typeof s.season === "number" ? s.season : undefined,
      episode: typeof s.episode === "number" ? s.episode : undefined,
      source: "stremio",
    });
  }
  return out;
}

async function fetchWingSubListJson(url: string, timeoutMs = 4000): Promise<CinejoySubCandidate[]> {
  const r = await fetchWithTimeout(url, { headers: { Accept: "application/json" } }, timeoutMs);
  if (!r.ok) throw new Error(`http ${r.status}`);
  const j = (await r.json()) as { subtitles?: CinejoySubCandidate[] };
  if (!Array.isArray(j?.subtitles)) return [];
  return j.subtitles.map((s) => ({ ...s, source: "wing" as const }));
}

function storeSubCacheKey(key: string): void {
  subCacheKeys.push(key);
  while (subCacheKeys.length > 18) {
    const oldKey = subCacheKeys.shift();
    if (oldKey && oldKey !== key) {
      subListCache.delete(oldKey);
      subResolvedCache.delete(oldKey);
    }
  }
}

export function fetchCinejoySubList(
  item: CatalogItem,
  season: number,
  episode: number
): Promise<CinejoySubCandidate[]> {
  const key = cinejoySubKey(item, season, episode);
  const cached = subListCache.get(key);
  if (cached) return cached;

  const isTv = item.type === "tv";
  const directImdb = (item.imdbId ?? "").trim();

  // Race fast OpenSubtitles (Stremio, ~100-200ms) with wing.st (~250ms warm, up to 37s cold!)
  const wingPromise = fetchWingSubListJson(cinejoySubApiUrl(item, season, episode), 4000)
    .then((list) => list.filter((s) => matchesLang(s.language, "ar")))
    .catch(() => [] as CinejoySubCandidate[]);

  const stremioPromise: Promise<CinejoySubCandidate[]> = /^tt\d+$/.test(directImdb)
    ? fetchStremioArabicSubs(directImdb, isTv, season, episode).catch(() => [])
    : resolveItemImdbId(item)
        .then((resolved) =>
          resolved ? fetchStremioArabicSubs(resolved, isTv, season, episode) : []
        )
        .catch(() => []);

  // Resolve immediately with whichever provider returns Arabic tracks FIRST
  const racePromise = new Promise<CinejoySubCandidate[]>((resolve) => {
    let settled = false;
    let remaining = 2;
    const accumulated: CinejoySubCandidate[] = [];

    const finishOne = (list: CinejoySubCandidate[]) => {
      if (list.length > 0) {
        accumulated.push(...list);
        const existing = subResolvedCache.get(key) ?? [];
        const merged = [...existing, ...list];
        subResolvedCache.set(key, merged);
        if (!settled) {
          settled = true;
          resolve(merged);
        }
      }
      remaining -= 1;
      if (remaining === 0 && !settled) {
        settled = true;
        resolve(accumulated);
      }
    };

    stremioPromise.then(finishOne);
    wingPromise.then(finishOne);
  }).then(async (firstResult) => {
    if (firstResult.length > 0) return firstResult;
    // Both failed/empty on first pass — one fast retry against wing.st as backup
    try {
      const retry = await fetchWingSubListJson(cinejoySubApiUrl(item, season, episode), 5000);
      const arOnly = retry.filter((s) => matchesLang(s.language, "ar"));
      if (arOnly.length > 0) {
        subResolvedCache.set(key, arOnly);
      }
      return arOnly;
    } catch {
      subListCache.delete(key);
      return [];
    }
  });

  subListCache.set(key, racePromise);
  storeSubCacheKey(key);
  return racePromise;
}

export function decodeCinejoySubtitle(buf: ArrayBuffer): string {
  const b = new Uint8Array(buf);
  if (b.length >= 2 && b[0] === 0xff && b[1] === 0xfe) {
    return new TextDecoder("utf-16le").decode(buf);
  }
  if (b.length >= 2 && b[0] === 0xfe && b[1] === 0xff) {
    return new TextDecoder("utf-16be").decode(buf);
  }
  const utf8 = new TextDecoder("utf-8").decode(buf);
  const bad = (utf8.match(/\uFFFD/g) || []).length;
  const arInUtf8 = (utf8.match(/[\u0600-\u06FF]/g) || []).length;
  const mojibakeInUtf8 = (utf8.match(/[ØÙÛÃÂÐÑÒÓÔÕÖ]/g) || []).length;

  // Prefer Windows-1256 when UTF-8 produced replacement chars or almost no Arabic with Latin-1 mojibake
  if (bad > 2 || (arInUtf8 < 20 && mojibakeInUtf8 > 10)) {
    try {
      const win1256 = new TextDecoder("windows-1256").decode(buf);
      const arInWin = (win1256.match(/[\u0600-\u06FF]/g) || []).length;
      const badInWin = (win1256.match(/\uFFFD/g) || []).length;
      if (arInWin > arInUtf8 * 2 || badInWin < bad) {
        return win1256;
      }
    } catch {
      // ignore unsupported encoding
    }
  }
  return utf8;
}

const ARABIC_CHAR_RE = /[\u0600-\u06FF]/;
const VTT_CUE_TIME_RE =
  /^[ \t]*(\d{1,3}):(\d{2}):(\d{2})[,.](\d{1,3})[ \t]*-->[ \t]*(\d{1,3}):(\d{2}):(\d{2})[,.](\d{1,3})[^\n]*$/;
const VTT_START_TIME_RE = /^(\d{2,3}):(\d{2}):(\d{2})\.(\d{3})[ \t]*-->/;
const CREDIT_CUE_RE =
  /(ترجمة|تقديم|إعداد|مراجعة|تزامن|توقيت|الترجمة|subscene|opensubtitles|addic7ed|wordpress|twitter|facebook|instagram|telegram|https?:\/\/|www\.|@[a-z0-9_]{3,}|\b(?:by|sync|translated|translator)\b)/i;

export function srtToVtt(raw: string): string {
  let s = String(raw ?? "");
  s = s.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  s = s.replace(/\{\\[^}]*\}/g, "");
  s = s.replace(/<(?![\/]?(?:b|i|u)(?:\.[^\s>]*)?\s*>)[^>]*>/gi, "");

  const isAlreadyVtt = /^WEBVTT/.test(s.replace(/^\s+/, ""));
  const lines = s.split("\n");
  const out: string[] = [];
  let insideCueText = false;

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    if (isAlreadyVtt && i === 0 && /^\s*WEBVTT/.test(line)) {
      continue;
    }
    const timeMatch = line.match(VTT_CUE_TIME_RE);
    if (timeMatch) {
      const [, h1, m1, s1, f1, h2, m2, s2, f2] = timeMatch;
      const hh1 = h1.length < 2 ? `0${h1}` : h1;
      const hh2 = h2.length < 2 ? `0${h2}` : h2;
      out.push(
        `${hh1}:${m1}:${s1}.${`${f1}000`.slice(0, 3)} --> ${hh2}:${m2}:${s2}.${`${f2}000`.slice(0, 3)}`
      );
      insideCueText = true;
      continue;
    }
    if (line.trim() === "") {
      insideCueText = false;
      out.push("");
      continue;
    }
    if (insideCueText) {
      // Strip stray bidirectional control chars then force crisp RTL reading order for Arabic lines
      line = line.replace(/[\u202A-\u202E\u2066-\u2069]/g, "");
      if (ARABIC_CHAR_RE.test(line) && !line.startsWith("\u200F")) {
        line = `\u200F${line}`;
      }
    }
    out.push(line);
  }

  return `WEBVTT\n\n${out.join("\n").replace(/^\n+/, "")}`;
}

export function inspectSubtitleVtt(vtt: string): SubtitleTimingStats {
  const blocks = vtt.split(/\n{2,}/);
  let cueCount = 0;
  let arabicChars = 0;
  let firstSec = -1;
  let lastSec = 0;
  const nonCreditStarts: number[] = [];
  const sampleParts: string[] = [];

  for (let i = 0; i < blocks.length; i++) {
    const lines = blocks[i].split("\n");
    let timeIdx = -1;
    let startSec = -1;
    for (let j = 0; j < Math.min(2, lines.length); j++) {
      const m = lines[j].match(VTT_START_TIME_RE);
      if (m) {
        timeIdx = j;
        startSec = +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4] / 1000;
        break;
      }
    }
    if (timeIdx === -1) continue;
    const text = lines.slice(timeIdx + 1).join(" ").replace(/\u200F/g, "").trim();
    cueCount += 1;
    const arMatches = text.match(/[\u0600-\u06FF]/g);
    if (arMatches) arabicChars += arMatches.length;
    if (firstSec === -1) firstSec = startSec;
    lastSec = startSec;
    if (text && !CREDIT_CUE_RE.test(text)) {
      nonCreditStarts.push(startSec);
    }
    if (sampleParts.length < 4 && text.length >= 4 && !CREDIT_CUE_RE.test(text)) {
      sampleParts.push(`${Math.round(startSec)}:${text.slice(0, 14)}`);
    }
  }

  const dialogueLastSec =
    nonCreditStarts.length > 0 ? nonCreditStarts[nonCreditStarts.length - 1] : lastSec;

  return {
    cueCount,
    arabicChars,
    firstSec: firstSec < 0 ? 0 : firstSec,
    lastSec,
    dialogueLastSec,
    signature: `${cueCount}|${Math.round(firstSec / 2)}|${Math.round(dialogueLastSec / 2)}|${sampleParts.join(",")}`,
  };
}

export function scoreTimingAgainstDuration(
  stats: SubtitleTimingStats,
  videoDurationSec: number
): number {
  if (stats.arabicChars < 20 || stats.cueCount === 0) return -1000;
  let score = Math.min(10, Math.floor(stats.cueCount / 80));
  if (!Number.isFinite(videoDurationSec) || videoDurationSec < 60) {
    return score;
  }
  const end = stats.dialogueLastSec || stats.lastSec;
  if (end <= 0) return -500;
  const overshoot = end - videoDurationSec;
  if (overshoot > 45) return -120;
  if (overshoot > 18) return -70;
  if (overshoot > 6) return -25;

  const ratio = end / videoDurationSec;
  if (ratio < 0.72) return -90;
  if (ratio < 0.82) return -35;
  if (ratio >= 0.88 && overshoot <= 6) {
    score += 20;
  } else {
    score += 8;
  }
  return score;
}

export function countArabicCues(vtt: string): number {
  const matches = vtt.match(/-->/g) || [];
  const arabicChars = (vtt.match(/[\u0600-\u06FF]/g) || []).length;
  return arabicChars >= 20 ? matches.length : 0;
}

export function formatShortDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return "";
  const total = Math.round(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h${String(m).padStart(2, "0")}`;
  return `${m}m${String(s).padStart(2, "0")}s`;
}

function matchesLang(rawLang: string | undefined, target: string): boolean {
  const l = String(rawLang ?? "").trim().toLowerCase();
  if (!l) return false;
  if (l === target) return true;
  if (target === "ar") {
    return l.startsWith("ar-") || l.startsWith("ar_") || l === "ara" || l === "arabic";
  }
  if (target === "fr") {
    return l.startsWith("fr-") || l.startsWith("fr_") || l === "fre" || l === "fra" || l === "french";
  }
  if (target === "en") {
    return l.startsWith("en-") || l.startsWith("en_") || l === "eng" || l === "english";
  }
  return false;
}

function parseEpisodeTag(name: string): { s: number; e: number } | null {
  const m1 = name.match(/\bs(\d{1,2})[\s._-]*e(\d{1,3})\b/i);
  if (m1) return { s: Number(m1[1]), e: Number(m1[2]) };
  const m2 = name.match(/\b(\d{1,2})x(\d{2,3})\b/i);
  if (m2) return { s: Number(m2[1]), e: Number(m2[2]) };
  const m3 = name.match(/\bseason[\s._-]*(\d{1,2})[\s._-]*(?:episode|ep)[\s._-]*(\d{1,3})\b/i);
  if (m3) return { s: Number(m3[1]), e: Number(m3[2]) };
  return null;
}

function normalizeTitleTokens(title: string, aliases?: string[]): string[] {
  const stopWords = new Set(["the", "and", "of", "in", "on", "to", "a", "an", "le", "la", "les", "de", "du"]);
  const raw = [title, ...(aliases ?? [])].join(" ").toLowerCase();
  const tokens = raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !stopWords.has(w));
  return [...new Set(tokens)];
}

function normalizeSubReleaseKey(display: string | undefined): string {
  const raw = String(display ?? "").toLowerCase();
  if (!raw) return "";
  return raw
    .replace(/\.(srt|vtt)\d*$/i, "")
    .replace(/^\d{5,}_/, "")
    .replace(/-[0-9a-f]{10,}/g, "")
    .replace(/-\d{8,}/g, "")
    .replace(/\.\d{6,}/g, "")
    .replace(/[_.\s-]+(ar|ara|arabic|fr|fra|en|eng)$/i, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function cjSubScore(
  it: CinejoySubCandidate,
  targetYear?: number,
  tvContext?: { season: number; episode: number; titleTokens: string[] }
): number {
  const name = String(it?.display ?? "").toLowerCase();
  const normalizedName = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  let score = 0;
  if (it?.voteRef) score += 2;
  if (/bluray|blu-ray|bdrip|brrip|remux/.test(name)) score += 4;
  if (/web-dl|webdl|webrip/.test(name)) score += 4;
  if (/hdrip|dvdrip|hdtv/.test(name)) score += 1;
  if (/1080p|2160p|4k/.test(name)) score += 2;
  else if (/720p/.test(name)) score += 1;
  if (/(^|[^a-z])(cam|hdcam|hdts|telesync|ts|telecine|tc|scr|screener|dvdscr|hc|korsub)([^a-z]|$)/.test(name)) {
    score -= 10;
  }
  if (/\b(trailer|sample|teaser)\b/.test(name)) {
    score -= 12;
  }
  // Heavily penalize clearly mislabeled foreign-language files in Arabic slot
  if (/(^|[^a-z])(kurdsubs?|french|fran[cç]ais|spanish|english|italian|german)([^a-z]|$)/i.test(name)) {
    score -= 8;
  }

  if (tvContext) {
    const epTag = parseEpisodeTag(name);
    if (epTag) {
      if (epTag.s === tvContext.season && epTag.e === tvContext.episode) {
        score += 10;
      } else {
        score -= 50;
      }
    }
    const matchesTitle =
      tvContext.titleTokens.length === 0 ||
      tvContext.titleTokens.some((tok) => normalizedName.includes(tok));
    const isGenericArabicLabel = /^arabic\b/.test(name.trim()) || /^s\d+[\s._-]*e\d+/i.test(name.trim());
    if (matchesTitle) {
      score += 5;
    } else if (!epTag && !isGenericArabicLabel) {
      // e.g. "Ouija.Origin.of.Evil.2016..." or "02-A Knight of the Seven Kingdoms.srt"
      score -= 22;
    } else if (!isGenericArabicLabel && /\b(19\d{2}|20\d{2})\b/.test(name) && !epTag) {
      score -= 18;
    }
  } else if (targetYear && targetYear > 1900) {
    const years = name.match(/\b(19\d{2}|20\d{2})\b/g);
    if (years && years.length > 0) {
      if (years.includes(String(targetYear))) {
        score += 4;
      } else {
        // Strongly penalize mismatched sequel/release years (e.g. 2009 sequel subs on a 2004 film)
        score -= 10;
      }
    }
  }
  return score;
}

function pickCinejoyCandidates(
  list: CinejoySubCandidate[],
  lang: string,
  targetYear?: number,
  tvContext?: { season: number; episode: number; titleTokens: string[] }
): CinejoySubCandidate[] {
  const seenUrls = new Set<string>();
  const scored: { it: CinejoySubCandidate; i: number; score: number; relKey: string }[] = [];
  for (let i = 0; i < list.length; i++) {
    const it = list[i];
    if (!it || !matchesLang(it.language, lang) || !it.url) continue;
    const tp = String(it.type || "srt").toLowerCase();
    if (tp !== "srt" && tp !== "vtt") continue;
    if (seenUrls.has(it.url)) continue;
    seenUrls.add(it.url);

    // Hard-skip explicitly wrong TV episode tags (e.g. S01E02 / S01E03 returned inside S01E01)
    if (tvContext) {
      const epTag = parseEpisodeTag(String(it.display ?? ""));
      if (epTag && (epTag.s !== tvContext.season || epTag.e !== tvContext.episode)) {
        continue;
      }
    }

    const score = cjSubScore(it, targetYear, tvContext);
    // Drop obvious wrong-movie/wrong-show noise on TV series when we already have candidates
    scored.push({
      it,
      i,
      score,
      relKey: normalizeSubReleaseKey(it.display),
    });
  }

  scored.sort((a, b) => b.score - a.score || a.i - b.i);

  // Filter out severe negative noise only if cleaner candidates exist
  const cleanPool = tvContext ? scored.filter((entry) => entry.score > -12) : scored;
  const pool = cleanPool.length > 0 ? cleanPool : scored;

  // Deduplicate identical release clones so every dropdown choice is genuinely distinct
  const seenRelKeys = new Set<string>();
  const deduped: CinejoySubCandidate[] = [];
  for (const entry of pool) {
    if (entry.relKey && seenRelKeys.has(entry.relKey)) continue;
    if (entry.relKey) seenRelKeys.add(entry.relKey);
    deduped.push(entry.it);
  }
  return deduped;
}

export function formatSubOptionLabel(
  cand: CinejoySubCandidate,
  index: number,
  lang: string,
  showTitle?: string
): string {
  const prefix = `${lang.toUpperCase()} ${index + 1}`;
  let raw = String(cand.display ?? "")
    .replace(/\.(srt|vtt)\d*$/i, "")
    .replace(/^\d{5,}_/, "")
    .replace(/-[0-9a-f]{10,}/gi, "")
    .replace(/-\d{8,}/g, "")
    .replace(/\.\d{6,}/g, "")
    .replace(/[._]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Strip redundant show title prefix on TV series so users can actually distinguish releases
  if (showTitle) {
    const cleanTitle = showTitle
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9\s]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (cleanTitle.length >= 3) {
      const escaped = cleanTitle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "[\\s:._-]+");
      const stripped = raw.replace(new RegExp(`^${escaped}[\\s:._-]*`, "i"), "").trim();
      if (stripped.length >= 3) raw = stripped;
    }
  }

  if (!raw || raw.toLowerCase() === lang.toLowerCase()) {
    return prefix;
  }
  const short = raw.length > 26 ? `${raw.slice(0, 25)}…` : raw;
  return `${prefix} · ${short}`;
}

export function getCachedCinejoySubOptions(
  item: CatalogItem,
  season: number,
  episode: number
): CinejoySubCandidate[] {
  const key = cinejoySubKey(item, season, episode);
  const raw = subResolvedCache.get(key);
  if (!raw || raw.length === 0) return [];
  const targetYear = item.type === "movie" ? item.year : undefined;
  const tvContext =
    item.type === "tv"
      ? {
          season: season || 1,
          episode: episode || 1,
          titleTokens: normalizeTitleTokens(item.title, item.aliases),
        }
      : undefined;
  return pickCinejoyCandidates(raw, "ar", targetYear, tvContext);
}

export function getCachedBestArabic(
  item: CatalogItem,
  season: number,
  episode: number
): { options: CinejoySubCandidate[]; idx: number; vtt: string; stats: SubtitleTimingStats } | null {
  const options = getCachedCinejoySubOptions(item, season, episode);
  if (options.length === 0) return null;
  for (let i = 0; i < options.length; i++) {
    const url = options[i].url;
    const vtt = subVttCache.get(url);
    if (!vtt) continue;
    let stats = subStatsCache.get(url);
    if (!stats) {
      stats = inspectSubtitleVtt(vtt);
      subStatsCache.set(url, stats);
    }
    if (stats.arabicChars >= 20 && stats.cueCount >= 5) {
      return { options, idx: i, vtt, stats };
    }
  }
  return null;
}

export async function getCinejoySubOptions(
  item: CatalogItem,
  season: number,
  episode: number,
  _requestedLang = "ar"
): Promise<CinejoySubOptionGroup | null> {
  void _requestedLang;
  const list = await fetchCinejoySubList(item, season, episode);
  const targetYear = item.type === "movie" ? item.year : undefined;
  const tvContext =
    item.type === "tv"
      ? {
          season: season || 1,
          episode: episode || 1,
          titleTokens: normalizeTitleTokens(item.title, item.aliases),
        }
      : undefined;
  const options = pickCinejoyCandidates(list, "ar", targetYear, tvContext);
  if (options.length === 0) return null;
  return { lang: "ar", isFallback: false, options };
}

export function prefetchCinejoyArabic(
  item: CatalogItem | null | undefined,
  season = 1,
  episode = 1
): void {
  if (!item) return;
  const key = cinejoySubKey(item, season, episode);
  if (prefetchInFlight.has(key)) return;
  if (getCachedBestArabic(item, season, episode)) return;

  prefetchInFlight.add(key);
  getCinejoySubOptions(item, season, episode, "ar")
    .then(async (group) => {
      if (!group || group.options.length === 0) return;
      // Pre-download top 2 Arabic tracks in parallel so playback starts with subtitles in RAM
      const top = group.options.slice(0, item.type === "tv" ? 3 : 2);
      await Promise.allSettled(
        top.map((cand) => loadCinejoySubtitleWithStats(cand, () => false))
      );
    })
    .catch(() => {})
    .finally(() => {
      prefetchInFlight.delete(key);
    });
}

export async function loadCinejoySubtitleWithStats(
  cand: CinejoySubCandidate,
  isCancelled: () => boolean
): Promise<{ vtt: string; stats: SubtitleTimingStats } | null> {
  const cachedVtt = subVttCache.get(cand.url);
  if (cachedVtt) {
    let stats = subStatsCache.get(cand.url);
    if (!stats) {
      stats = inspectSubtitleVtt(cachedVtt);
      subStatsCache.set(cand.url, stats);
    }
    return { vtt: cachedVtt, stats };
  }

  try {
    const res = await fetchWithTimeout(cand.url, undefined, 3500);
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    if (isCancelled()) return null;
    const raw = decodeCinejoySubtitle(buf);
    const vtt = srtToVtt(raw);
    const stats = inspectSubtitleVtt(vtt);
    if (stats.cueCount === 0) return null;
    cacheVtt(cand.url, vtt);
    subStatsCache.set(cand.url, stats);
    return { vtt, stats };
  } catch {
    return null;
  }
}

export async function loadCinejoySubtitleCandidate(
  cand: CinejoySubCandidate,
  isCancelled: () => boolean
): Promise<string | null> {
  const loaded = await loadCinejoySubtitleWithStats(cand, isCancelled);
  return loaded ? loaded.vtt : null;
}
