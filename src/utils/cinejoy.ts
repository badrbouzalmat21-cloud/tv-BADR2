import type { CatalogItem } from "../data/catalog";
import { loadDlData } from "./stream";

export const CINEJOY_BASE = "https://cinejoy.pk";
export const VEDGE_BASE = "https://vedge.cursed.st";
const CJ_SUBS_API = "https://subs2.wing.st/subtitles";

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
const subCacheKeys: string[] = [];

const subVttCache = new Map<string, string>();
const subVttKeys: string[] = [];

function cacheVtt(url: string, vtt: string): void {
  if (subVttCache.has(url)) return;
  subVttCache.set(url, vtt);
  subVttKeys.push(url);
  while (subVttKeys.length > 24) {
    const oldest = subVttKeys.shift();
    if (oldest) subVttCache.delete(oldest);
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

async function fetchSubListJson(url: string): Promise<CinejoySubCandidate[]> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await fetch(url, { headers: { Accept: "application/json" } });
      if (!r.ok) throw new Error(`http ${r.status}`);
      const j = (await r.json()) as { subtitles?: CinejoySubCandidate[] };
      if (!Array.isArray(j?.subtitles)) return [];
      return j.subtitles;
    } catch (err) {
      lastErr = err;
      if (attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 350));
      }
    }
  }
  throw lastErr ?? new Error("subtitle fetch failed");
}

export function fetchCinejoySubList(
  item: CatalogItem,
  season: number,
  episode: number
): Promise<CinejoySubCandidate[]> {
  const key = cinejoySubKey(item, season, episode);
  const cached = subListCache.get(key);
  if (cached) return cached;

  const p = fetchSubListJson(cinejoySubApiUrl(item, season, episode)).catch((err) => {
    subListCache.delete(key);
    throw err;
  });

  subListCache.set(key, p);
  subCacheKeys.push(key);
  while (subCacheKeys.length > 12) {
    const oldKey = subCacheKeys.shift();
    if (oldKey && oldKey !== key) subListCache.delete(oldKey);
  }
  return p;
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

export function countArabicCues(vtt: string): number {
  const matches = vtt.match(/-->/g) || [];
  const arabicChars = (vtt.match(/[\u0600-\u06FF]/g) || []).length;
  return arabicChars >= 20 ? matches.length : 0;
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

function cjSubScore(it: CinejoySubCandidate, targetYear?: number): number {
  const name = String(it?.display ?? "").toLowerCase();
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
  if (targetYear && targetYear > 1900) {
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
  targetYear?: number
): CinejoySubCandidate[] {
  const seen = new Set<string>();
  const scored: { it: CinejoySubCandidate; i: number; score: number }[] = [];
  for (let i = 0; i < list.length; i++) {
    const it = list[i];
    if (!it || !matchesLang(it.language, lang) || !it.url) continue;
    const tp = String(it.type || "srt").toLowerCase();
    if (tp !== "srt" && tp !== "vtt") continue;
    if (seen.has(it.url)) continue;
    seen.add(it.url);
    scored.push({ it, i, score: cjSubScore(it, targetYear) });
  }
  scored.sort((a, b) => b.score - a.score || a.i - b.i);
  return scored.map((entry) => entry.it);
}

export function formatSubOptionLabel(
  cand: CinejoySubCandidate,
  index: number,
  lang: string
): string {
  const prefix = `${lang.toUpperCase()} ${index + 1}`;
  const raw = String(cand.display ?? "")
    .replace(/\.(srt|vtt)$/i, "")
    .replace(/[._]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!raw || raw.toLowerCase() === lang.toLowerCase()) {
    return prefix;
  }
  const short = raw.length > 26 ? `${raw.slice(0, 25)}…` : raw;
  return `${prefix} · ${short}`;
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
  const options = pickCinejoyCandidates(list, "ar", targetYear);
  if (options.length === 0) return null;
  return { lang: "ar", isFallback: false, options };
}

export async function loadCinejoySubtitleCandidate(
  cand: CinejoySubCandidate,
  isCancelled: () => boolean
): Promise<string | null> {
  const cached = subVttCache.get(cand.url);
  if (cached) return cached;

  try {
    const res = await fetch(cand.url);
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    if (isCancelled()) return null;
    const raw = decodeCinejoySubtitle(buf);
    const vtt = srtToVtt(raw);
    if ((vtt.match(/-->/g) || []).length === 0) return null;
    cacheVtt(cand.url, vtt);
    return vtt;
  } catch {
    return null;
  }
}
