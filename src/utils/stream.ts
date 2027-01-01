import {
  MAGNET_ADDONS,
  MAGNET_TRACKERS,
  TV_EPISODES,
  type CatalogItem,
  type DlDataPack,
} from "../data/catalog";

export interface MagnetItem {
  magnet: string;
  label: string;
  meta: string;
  infoHash: string;
  seeders: number;
}

export interface MagnetSourceStatus {
  addon: string;
  count: number;
  err: string;
}

export interface MagnetLoadResult {
  items: MagnetItem[];
  sources: MagnetSourceStatus[];
}

export function pad2(n: number): string {
  const s = String(n);
  return s.length < 2 ? `0${s}` : s;
}

export function safeHttpUrl(url: unknown): string {
  const s = String(url ?? "").trim();
  return /^https?:\/\//i.test(s) ? s : "";
}

export function itemMatchesQuery(item: CatalogItem, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  if (item.title.toLowerCase().includes(q)) return true;
  if (item.director.toLowerCase().includes(q)) return true;
  if (String(item.year).includes(q)) return true;
  if (item.genre.toLowerCase().includes(q)) return true;
  const cast = item.cast ?? [];
  for (let i = 0; i < cast.length; i++) {
    if (cast[i].toLowerCase().includes(q)) return true;
  }
  const aliases = item.aliases ?? [];
  for (let i = 0; i < aliases.length; i++) {
    if (aliases[i].toLowerCase().includes(q)) return true;
  }
  return false;
}

export type PlayerProvider = "p2" | "p3" | "p4";

export function buildSource4ContentUrl(
  id: string,
  season: number | "",
  episode: number | ""
): string {
  const eid = encodeURIComponent(id);
  const isTv = Boolean(season && episode);
  if (isTv) {
    return `https://cdn.hls.lol/content/tv/${eid}/${encodeURIComponent(season || 1)}/${encodeURIComponent(episode || 1)}`;
  }
  return `https://cdn.hls.lol/content/movie/${eid}`;
}

export function buildSource4EmbedUrl(
  id: string,
  season: number | "",
  episode: number | ""
): string {
  const eid = encodeURIComponent(id);
  const isTv = Boolean(season && episode);
  const base = isTv
    ? `https://cinesrc.st/embed/tv/${eid}?s=${encodeURIComponent(season || 1)}&e=${encodeURIComponent(episode || 1)}&`
    : `https://cinesrc.st/embed/movie/${eid}?`;
  return `${base}autoplay=true&autonext=false&continueprompt=false&color=%23FFD700`;
}

export function buildCobaltUrl(
  id: string,
  season: number | "",
  episode: number | ""
): string {
  const eid = encodeURIComponent(id);
  const isTv = Boolean(season && episode);
  if (isTv) {
    return `https://cinesrc.st/embed/tv/${eid}?s=${encodeURIComponent(season || 1)}&e=${encodeURIComponent(episode || 1)}&autoplay=true&autonext=false&continueprompt=false&color=%23FFD700`;
  }
  return `https://cinesrc.st/embed/movie/${eid}?autoplay=true&autonext=false&continueprompt=false&color=%23FFD700`;
}

export function buildPlayerUrl(
  id: string,
  season: number | "",
  episode: number | "",
  provider: PlayerProvider,
  server: string,
  subLang: string,
  imdbId?: string
): string {
  void server;
  void subLang;
  const isTv = Boolean(season && episode);
  if (provider === "p3") {
    const cleanImdb = (imdbId ?? "").trim();
    if (!/^tt\d+$/.test(cleanImdb)) return "";
    if (isTv) {
      return `https://vedge.cursed.st/tv/${encodeURIComponent(cleanImdb)}/${encodeURIComponent(season || 1)}/${encodeURIComponent(episode || 1)}/master.m3u8`;
    }
    return `https://vedge.cursed.st/movie/${encodeURIComponent(cleanImdb)}/master.m3u8`;
  }
  if (provider === "p4") {
    return buildSource4EmbedUrl(id, isTv ? season : "", isTv ? episode : "");
  }
  return buildCobaltUrl(id, isTv ? season : "", isTv ? episode : "");
}

export function tvEpisodeCounts(item: CatalogItem): number[] {
  const mapped = TV_EPISODES[item.id];
  if (mapped && mapped.length > 0) return mapped;
  const counts: number[] = [];
  const total = item.seasons || 1;
  for (let s = 1; s <= total; s++) {
    const c =
      item.episodesPerSeason && item.episodesPerSeason[s - 1]
        ? item.episodesPerSeason[s - 1]
        : 10;
    counts.push(c || 0);
  }
  return counts;
}

export function getHostLabel(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return "lien externe";
  }
}

let dlDataCache: DlDataPack | null = null;
let dlDataPromise: Promise<DlDataPack> | null = null;

export function loadDlData(): Promise<DlDataPack> {
  if (dlDataCache) return Promise.resolve(dlDataCache);
  if (dlDataPromise) return dlDataPromise;

  const attempt = async (url: string): Promise<DlDataPack> => {
    const res = await fetch(url, { cache: "default" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const ct = res.headers.get("content-type") ?? "";
    if (ct && !ct.includes("json") && !ct.includes("text/plain")) {
      throw new Error("Format invalide");
    }
    const data = (await res.json()) as DlDataPack;
    return { dl: data?.dl ?? {}, imdb: data?.imdb ?? {} };
  };

  dlDataPromise = attempt("/dl-data.json")
    .catch(() => attempt(`/dl-data.json?r=${Date.now()}`))
    .then((pack) => {
      dlDataCache = pack;
      return pack;
    })
    .catch((err) => {
      dlDataPromise = null;
      throw err;
    });
  return dlDataPromise;
}

async function fetchJsonTimeout(url: string, ms: number): Promise<unknown> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), ms);
  try {
    const res = await fetch(url, {
      method: "GET",
      mode: "cors",
      cache: "no-store",
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error("timeout");
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

interface RawStream {
  infoHash?: string;
  url?: string;
  title?: string;
  name?: string;
  fileIdx?: number;
  behaviorHints?: { filename?: string };
}

export function magnetFromStream(stream: RawStream | null, addonId: string): MagnetItem | null {
  if (!stream) return null;
  let infoHash = String(stream.infoHash ?? "").trim();
  if (!infoHash && stream.url) {
    const match = /xt=urn:btih:([a-zA-Z0-9]+)/.exec(stream.url);
    if (match) infoHash = match[1];
  }
  if (!/^[a-fA-F0-9]{32,40}$/.test(infoHash)) return null;

  const title = String(stream.title ?? "").replace(/\r/g, "");
  const name = String(stream.name ?? addonId ?? "").replace(/\r/g, "");
  const clean = title
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  let main = clean.length ? clean[0].replace(/^[^A-Za-z0-9([]+/, "") : "";
  if (!main) {
    main =
      stream.behaviorHints?.filename ||
      name ||
      `Torrent ${infoHash.slice(0, 8)}`;
  }

  const metaBits: string[] = [];
  if (addonId) metaBits.push(addonId);
  let nameFlat = name.replace(/\s*\n\s*/g, " ").trim();
  if (addonId && nameFlat.startsWith(addonId)) {
    nameFlat = nameFlat.slice(addonId.length).trim();
  }
  if (
    nameFlat &&
    nameFlat !== addonId &&
    !main.includes(nameFlat) &&
    nameFlat.length <= 32
  ) {
    metaBits.push(nameFlat);
  }
  for (let i = 1; i < clean.length; i++) {
    metaBits.push(clean[i]);
  }

  const dn = stream.behaviorHints?.filename || main;
  const parts = [
    `magnet:?xt=urn:btih:${encodeURIComponent(infoHash)}`,
    `dn=${encodeURIComponent(dn)}`,
    ...MAGNET_TRACKERS.map((tr) => `tr=${encodeURIComponent(tr)}`),
  ];
  if (typeof stream.fileIdx === "number" && stream.fileIdx >= 0) {
    parts.push(`so=${encodeURIComponent(stream.fileIdx)}`);
  }

  let seeders = 0;
  const sm = /👤\s*(\d+)/.exec(title);
  if (sm) seeders = parseInt(sm[1], 10) || 0;

  return {
    magnet: parts.join("&"),
    label: main,
    meta: metaBits.join(" · "),
    infoHash,
    seeders,
  };
}

export async function loadMagnets(
  type: "movie" | "tv",
  idPath: string
): Promise<MagnetLoadResult> {
  const typePath = type === "tv" ? "series" : "movie";
  const results = await Promise.all(
    MAGNET_ADDONS.map(async (addon) => {
      const url = `${addon.base.replace(/\/+$/, "")}/stream/${typePath}/${idPath}.json`;
      try {
        const json = (await fetchJsonTimeout(url, 9000)) as { streams?: RawStream[] };
        const streams = Array.isArray(json?.streams) ? json.streams : [];
        const items: MagnetItem[] = [];
        for (const s of streams) {
          const item = magnetFromStream(s, addon.id);
          if (item) items.push(item);
        }
        return { addon: addon.id, items, err: "" };
      } catch (err) {
        return {
          addon: addon.id,
          items: [] as MagnetItem[],
          err: err instanceof Error ? err.message : "erreur",
        };
      }
    })
  );

  const all: MagnetItem[] = [];
  const seen = new Set<string>();
  for (const r of results) {
    for (const item of r.items) {
      const dedupKey = `${item.infoHash.toLowerCase()}|${item.label}`;
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);
      all.push(item);
    }
  }
  all.sort((a, b) => b.seeders - a.seeders);

  return {
    items: all,
    sources: results.map((r) => ({
      addon: r.addon,
      count: r.items.length,
      err: r.err,
    })),
  };
}

export function fallbackGradient(item: CatalogItem): string {
  return `linear-gradient(155deg, ${item.from}, ${item.via} 55%, ${item.to})`;
}

export function copyToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    return navigator.clipboard
      .writeText(text)
      .then(() => true)
      .catch(() => legacyCopy(text));
  }
  return Promise.resolve(legacyCopy(text));
}

function legacyCopy(text: string): boolean {
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "-1000px";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function getSavedString(key: string, fallback: string): string {
  try {
    return window.localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

export function setSavedString(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // ignore storage quota errors
  }
}

export function getSavedArray(key: string): string[] {
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((v) => typeof v === "string") : [];
  } catch {
    return [];
  }
}

export function setSavedArray(key: string, value: string[]): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}
