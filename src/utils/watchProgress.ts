export const WATCH_PROGRESS_KEY = "tv_badr_watch_progress_v1";

export interface WatchProgressEntry {
  id: string;
  type: "movie" | "tv";
  /** 0..1 overall watch ratio (displayed as red timeline bar) */
  progress: number;
  season?: number;
  episode?: number;
  /** Map of "season:episode" -> 0..1 watch ratio */
  episodes?: Record<string, number>;
  updatedAt: number;
}

export type WatchProgressMap = Record<string, WatchProgressEntry>;

export function makeProgressKey(type: "movie" | "tv", id: string): string {
  return `${type}:${id}`;
}

export function loadWatchProgress(): WatchProgressMap {
  try {
    const raw = window.localStorage.getItem(WATCH_PROGRESS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as WatchProgressMap) : {};
  } catch {
    return {};
  }
}

export function saveWatchProgress(map: WatchProgressMap): void {
  try {
    window.localStorage.setItem(WATCH_PROGRESS_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

export function parseRuntimeMinutes(runtime: string | undefined, type: "movie" | "tv"): number {
  if (!runtime) return type === "tv" ? 45 : 110;
  const hMatch = /(\d+)\s*h/i.exec(runtime);
  const mMatch = /(\d+)\s*m/i.exec(runtime);
  if (hMatch || mMatch) {
    const hours = hMatch ? parseInt(hMatch[1], 10) : 0;
    const mins = mMatch ? parseInt(mMatch[1], 10) : 0;
    const total = hours * 60 + mins;
    if (total > 0) return total;
  }
  return type === "tv" ? 45 : 110;
}

export function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0.06, Math.min(1, value));
}

export function upsertWatchProgress(
  currentMap: WatchProgressMap,
  type: "movie" | "tv",
  id: string,
  progress: number,
  season = 1,
  episode = 1
): WatchProgressMap {
  const key = makeProgressKey(type, id);
  const existing = currentMap[key];
  const clamped = clampProgress(progress);

  if (type === "tv") {
    const epKey = `${season}:${episode}`;
    const prevEp = existing?.episodes?.[epKey] ?? 0;
    const nextEpProgress = Math.max(prevEp, clamped);
    if (
      existing &&
      prevEp === nextEpProgress &&
      existing.progress === nextEpProgress &&
      existing.season === season &&
      existing.episode === episode
    ) {
      return currentMap;
    }
    const episodes = {
      ...(existing?.episodes ?? {}),
      [epKey]: nextEpProgress,
    };
    const nextEntry: WatchProgressEntry = {
      id,
      type,
      progress: nextEpProgress,
      season,
      episode,
      episodes,
      updatedAt: Date.now(),
    };
    const next = { ...currentMap, [key]: nextEntry };
    saveWatchProgress(next);
    return next;
  }

  const nextProgress = Math.max(existing?.progress ?? 0, clamped);
  if (existing && existing.progress === nextProgress) {
    return currentMap;
  }
  const nextEntry: WatchProgressEntry = {
    id,
    type,
    progress: nextProgress,
    updatedAt: Date.now(),
  };
  const next = { ...currentMap, [key]: nextEntry };
  saveWatchProgress(next);
  return next;
}
