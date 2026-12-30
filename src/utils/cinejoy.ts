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
  voteRef?: boolean | number;
}

export interface CinejoyResolvedSub {
  vtt: string;
  lang: string;
  status: string;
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

export function fetchCinejoySubList(
  item: CatalogItem,
  season: number,
  episode: number
): Promise<CinejoySubCandidate[]> {
  const key = cinejoySubKey(item, season, episode);
  const cached = subListCache.get(key);
  if (cached) return cached;

  const p = fetch(cinejoySubApiUrl(item, season, episode))
    .then((r) => {
      if (!r.ok) throw new Error(`http ${r.status}`);
      return r.json() as Promise<{ subtitles?: CinejoySubCandidate[] }>;
    })
    .then((j) => (Array.isArray(j?.subtitles) ? j.subtitles : []))
    .catch((err) => {
      subListCache.delete(key);
      throw err;
    });

  subListCache.set(key, p);
  subCacheKeys.push(key);
  while (subCacheKeys.length > 8) {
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
  let text = new TextDecoder("utf-8").decode(buf);
  const bad = (text.match(/\uFFFD/g) || []).length;
  if (bad > 3) {
    try {
      const alt = new TextDecoder("windows-1256").decode(buf);
      if ((alt.match(/\uFFFD/g) || []).length < bad) text = alt;
    } catch {
      // ignore unsupported encoding
    }
  }
  return text;
}

export function srtToVtt(raw: string): string {
  let s = String(raw ?? "");
  s = s.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (/^WEBVTT/.test(s.replace(/^\s+/, ""))) return s;
  s = s.replace(/\{\\[^}]*\}/g, "");
  s = s.replace(/<(?![\/]?(?:b|i|u)(?:\.[^\s>]*)?\s*>)[^>]*>/gi, "");
  s = s.replace(
    /^[ \t]*(\d{1,3}):(\d{2}):(\d{2})[,.](\d{1,3})[ \t]*-->[ \t]*(\d{1,3}):(\d{2}):(\d{2})[,.](\d{1,3})[^\n]*$/gm,
    (_m, h1: string, m1: string, s1: string, f1: string, h2: string, m2: string, s2: string, f2: string) => {
      const hh1 = h1.length < 2 ? `0${h1}` : h1;
      const hh2 = h2.length < 2 ? `0${h2}` : h2;
      return `${hh1}:${m1}:${s1}.${`${f1}000`.slice(0, 3)} --> ${hh2}:${m2}:${s2}.${`${f2}000`.slice(0, 3)}`;
    }
  );
  s = s.replace(/^\n+/, "");
  return `WEBVTT\n\n${s}`;
}

function cjSubScore(it: CinejoySubCandidate): number {
  const name = String(it?.display ?? "").toLowerCase();
  let score = 0;
  if (it?.voteRef) score += 1;
  if (/bluray|blu-ray|bdrip|brrip|remux/.test(name)) score += 3;
  if (/web-dl|webdl|webrip/.test(name)) score += 3;
  if (/hdrip|dvdrip|hdtv/.test(name)) score += 1;
  if (/1080p|2160p|4k|720p/.test(name)) score += 1;
  if (/(^|[^a-z])(cam|hdcam|hdts|telesync|ts|telecine|tc|scr|screener|dvdscr|hc)([^a-z]|$)/.test(name)) {
    score -= 6;
  }
  return score;
}

function pickCinejoyCandidates(
  list: CinejoySubCandidate[],
  lang: string
): CinejoySubCandidate[] {
  const scored: { it: CinejoySubCandidate; i: number; score: number }[] = [];
  for (let i = 0; i < list.length; i++) {
    const it = list[i];
    if (!it || it.language !== lang || !it.url) continue;
    const tp = String(it.type || "srt").toLowerCase();
    if (tp !== "srt" && tp !== "vtt") continue;
    scored.push({ it, i, score: cjSubScore(it) });
  }
  scored.sort((a, b) => b.score - a.score || a.i - b.i);
  return scored.map((entry) => entry.it);
}

export async function loadBestCinejoySubtitle(
  item: CatalogItem,
  season: number,
  episode: number,
  requestedLang: string,
  isCancelled: () => boolean
): Promise<CinejoyResolvedSub | null> {
  const req = requestedLang.toUpperCase();
  const list = await fetchCinejoySubList(item, season, episode);
  if (isCancelled()) return null;

  const order = [requestedLang];
  for (const fallback of ["ar", "fr", "en"]) {
    if (!order.includes(fallback)) order.push(fallback);
  }

  const groups: { lang: string; cands: CinejoySubCandidate[] }[] = [];
  for (const l of order) {
    const cands = pickCinejoyCandidates(list, l);
    if (cands.length > 0) groups.push({ lang: l, cands });
  }
  if (groups.length === 0) return null;

  for (const group of groups) {
    const limit = Math.min(group.cands.length, 4);
    for (let i = 0; i < limit; i++) {
      if (isCancelled()) return null;
      const cand = group.cands[i];
      try {
        const res = await fetch(cand.url);
        if (!res.ok) continue;
        const buf = await res.arrayBuffer();
        if (isCancelled()) return null;
        const raw = decodeCinejoySubtitle(buf);
        const vtt = srtToVtt(raw);
        if ((vtt.match(/-->/g) || []).length === 0) continue;
        return {
          vtt,
          lang: group.lang,
          status:
            group.lang === requestedLang
              ? `Sous-titres ${req} ✓`
              : `Sous-titres ${req} indisponibles — ${group.lang.toUpperCase()} affiché`,
        };
      } catch {
        // try next candidate
      }
    }
  }
  return null;
}
