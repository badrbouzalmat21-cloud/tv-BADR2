import type { CatalogItem } from "../data/catalog";
import { decodeCinejoySubtitle, resolveItemImdbId, srtToVtt } from "./cinejoy";

export const S4_CONTENT_BASE = "https://cdn.hls.lol/content";
export const S4_EMBED_BASE = "https://cinesrc.st/embed";
export const S4_EMBED_ORIGIN = "https://cinesrc.st";
export const S4_SUBS_BASE = "https://opensubtitles-v3.strem.io/subtitles";

export const S4_EMBED_SANDBOX_FLAGS =
  "allow-scripts allow-same-origin allow-forms allow-presentation";

export type S4Server = "v" | "c";
export type S4SubState = "loading" | "ok" | "none";

export interface S4Cue {
  start: number;
  end: number;
  text: string;
}

interface RawS4Subtitle {
  url?: string;
  lang?: string;
  subtitleFileName?: string;
  display?: string;
  id?: string;
  SubEncoding?: string;
}

function fetchWithTimeout(
  url: string,
  cache: RequestCache,
  timeoutMs: number
): Promise<Response> {
  const ctrl = new AbortController();
  const timer = globalThis.setTimeout(() => ctrl.abort(), timeoutMs);
  return fetch(url, { cache, signal: ctrl.signal }).finally(() => {
    globalThis.clearTimeout(timer);
  });
}

function firstSuccess<T>(promises: Promise<T>[]): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (!promises.length) {
      reject(new Error("empty"));
      return;
    }
    let remaining = promises.length;
    let settled = false;
    for (let i = 0; i < promises.length; i++) {
      promises[i].then(
        (val) => {
          if (!settled) {
            settled = true;
            resolve(val);
          }
        },
        () => {
          remaining -= 1;
          if (!settled && remaining <= 0) {
            reject(new Error("all failed"));
          }
        }
      );
    }
  });
}

export function s4DirectAllowed(): boolean {
  try {
    const p = window.location.protocol;
    if (p !== "http:" && p !== "https:") return false;
    const h = String(window.location.hostname || "").toLowerCase();
    return h === "localhost";
  } catch {
    return false;
  }
}

export function parseSource4Cues(vtt: string): S4Cue[] {
  const out: S4Cue[] = [];
  const blocks = String(vtt || "")
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/);

  for (let i = 0; i < blocks.length; i++) {
    const lines = blocks[i].split("\n");
    let ti = -1;
    for (let j = 0; j < lines.length; j++) {
      if (lines[j].includes("-->")) {
        ti = j;
        break;
      }
    }
    if (ti < 0) continue;
    const m = lines[ti].match(
      /(\d{1,3}):(\d{2}):(\d{2})[.,](\d{1,3})\s*-->\s*(\d{1,3}):(\d{2}):(\d{2})[.,](\d{1,3})/
    );
    if (!m) continue;
    const start =
      +m[1] * 3600 + +m[2] * 60 + +m[3] + +`${m[4]}000`.slice(0, 3) / 1000;
    const end =
      +m[5] * 3600 + +m[6] * 60 + +m[7] + +`${m[8]}000`.slice(0, 3) / 1000;
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || end - start > 60) {
      continue;
    }
    const text = lines
      .slice(ti + 1)
      .join("\n")
      .replace(/<[^>]*>/g, "")
      .replace(/\u200F/g, "")
      .replace(/[ \t]+\n/g, "\n")
      .trim();
    if (!text) continue;
    out.push({ start, end, text });
  }

  out.sort((a, b) => a.start - b.start);
  return out;
}

export function pickSource4ArabicCandidates(list: RawS4Subtitle[]): RawS4Subtitle[] {
  const ranked: { s: RawS4Subtitle; i: number; score: number }[] = [];
  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    if (!s || !s.url) continue;
    const lang = String(s.lang || "").toLowerCase();
    if (lang !== "ara" && lang !== "ar" && lang !== "arabic") continue;
    const name = String(s.subtitleFileName || s.display || s.id || "").toLowerCase();
    let score = 0;
    if (/sdh|hearing/.test(name)) score -= 6;
    if (/utf-?8/.test(String(s.SubEncoding || ""))) score += 2;
    if (/web-?dl|bluray|blu-ray|1080p|720p/.test(name)) score += 1;
    ranked.push({ s, i, score });
  }
  ranked.sort((a, b) => b.score - a.score || a.i - b.i);
  return ranked.map((entry) => entry.s);
}

export function getSource4CaptionText(cues: S4Cue[], time: number): string {
  if (!cues.length || !Number.isFinite(time)) return "";
  let lo = 0;
  let hi = cues.length - 1;
  let idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid].start <= time) {
      idx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (idx < 0) return "";
  const parts: string[] = [];
  const lower = Math.max(0, idx - 6);
  for (let i = idx; i >= lower; i--) {
    const c = cues[i];
    if (c.start <= time && c.end > time) parts.unshift(c.text);
  }
  return parts.join("\n");
}

function loadCandidateCues(cand: RawS4Subtitle): Promise<S4Cue[]> {
  if (!cand.url) return Promise.reject(new Error("no url"));
  return fetchWithTimeout(cand.url, "force-cache", 3500)
    .then((r) => {
      if (!r.ok) throw new Error(`dl ${r.status}`);
      return r.arrayBuffer();
    })
    .then((buf) => {
      const raw = decodeCinejoySubtitle(buf);
      const cues = parseSource4Cues(srtToVtt(raw));
      if (!cues.length) throw new Error("empty");
      return cues;
    });
}

const s4SubCache = new Map<string, Promise<S4Cue[]>>();
const s4SubCacheKeys: string[] = [];

export function fetchSource4ArabicCues(
  item: CatalogItem,
  season: number,
  episode: number
): Promise<S4Cue[]> {
  const isTv = item.type === "tv";
  const sNum = Number(season || 1);
  const eNum = Number(episode || 1);
  const directImdb = (item.imdbId ?? "").trim();
  const imdbPromise = /^tt\d+$/.test(directImdb)
    ? Promise.resolve(directImdb)
    : resolveItemImdbId(item);

  return imdbPromise.then((imdb) => {
    if (!imdb) throw new Error("imdb");
    const key = imdb + (isTv ? `:${sNum}:${eNum}` : "");
    const cached = s4SubCache.get(key);
    if (cached) return cached;

    const url =
      S4_SUBS_BASE +
      (isTv
        ? `/series/${encodeURIComponent(imdb)}:${sNum}:${eNum}.json`
        : `/movie/${encodeURIComponent(imdb)}.json`);

    const p = fetchWithTimeout(url, "default", 3500)
      .then((r) => {
        if (!r.ok) throw new Error(`subs ${r.status}`);
        return r.json() as Promise<{ subtitles?: RawS4Subtitle[] }>;
      })
      .then((j) => {
        const cands = pickSource4ArabicCandidates(
          Array.isArray(j?.subtitles) ? j.subtitles : []
        );
        if (!cands.length) throw new Error("no ar");

        // Race top 2 ranked Arabic tracks in parallel for fast startup
        const firstBatch = cands.slice(0, 2).map(loadCandidateCues);
        return firstSuccess(firstBatch).catch(() => {
          const secondBatch = cands.slice(2, 4).map(loadCandidateCues);
          if (!secondBatch.length) throw new Error("ar unavailable");
          return firstSuccess(secondBatch);
        });
      });

    s4SubCache.set(key, p);
    s4SubCacheKeys.push(key);
    while (s4SubCacheKeys.length > 16) {
      const oldest = s4SubCacheKeys.shift();
      if (oldest && oldest !== key) s4SubCache.delete(oldest);
    }
    p.catch(() => {
      s4SubCache.delete(key);
    });
    return p;
  });
}
