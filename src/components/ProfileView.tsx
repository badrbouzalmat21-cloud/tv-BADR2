import { useMemo, useState } from "react";
import {
  Bookmark,
  Check,
  Clock,
  Film,
  History,
  Info,
  Pencil,
  Play,
  Trash2,
  Tv,
  X,
} from "lucide-react";
import type { CatalogItem } from "../data/catalog";
import { getLocaleCode, translateGenre, UI_COPY, type AppLang } from "../utils/i18n";
import { fallbackGradient } from "../utils/stream";
import {
  PROFILE_ACCENT_OPTIONS,
  type UserProfilePrefs,
  type WatchProgressEntry,
  type WatchProgressMap,
} from "../utils/watchProgress";
import { LandscapeCard } from "./LandscapeCard";

interface ProfileViewProps {
  lang: AppLang;
  profile: UserProfilePrefs;
  allItemsByKey: Map<string, CatalogItem>;
  progressMap: WatchProgressMap;
  watchlist: string[];
  top10Keys: Set<string>;
  onProfileChange: (next: UserProfilePrefs) => void;
  onPlay: (item: CatalogItem, season?: number, episode?: number) => void;
  onInfo: (item: CatalogItem) => void;
  onToggleSave: (id: string) => void;
  onDownload: (item: CatalogItem) => void;
  onRemoveHistory: (type: "movie" | "tv", id: string) => void;
  onClearHistory: () => void;
  onBrowseHome: () => void;
}

interface TimelineRecord {
  key: string;
  item: CatalogItem;
  entry: WatchProgressEntry;
}

function getDayBucket(ts: number): "today" | "yesterday" | "earlier" {
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startYesterday = startToday - 86_400_000;
  if (ts >= startToday) return "today";
  if (ts >= startYesterday) return "yesterday";
  return "earlier";
}

function formatRelativeTime(ts: number, lang: AppLang): string {
  const p = UI_COPY[lang].profile;
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60_000));
  if (diffMin < 1) return p.justNow;
  if (diffMin < 60) {
    return lang === "ar" ? `${diffMin} ${p.minAgo}` : `${diffMin}${p.minAgo}`;
  }
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24 && getDayBucket(ts) === "today") {
    return lang === "ar" ? `${diffH} ${p.hoursAgo}` : `${diffH}${p.hoursAgo}`;
  }
  try {
    return new Intl.DateTimeFormat(getLocaleCode(lang), {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(ts));
  } catch {
    return "";
  }
}

export function ProfileView({
  lang,
  profile,
  allItemsByKey,
  progressMap,
  watchlist,
  top10Keys,
  onProfileChange,
  onPlay,
  onInfo,
  onToggleSave,
  onDownload,
  onRemoveHistory,
  onClearHistory,
  onBrowseHome,
}: ProfileViewProps) {
  const t = UI_COPY[lang];
  const p = t.profile;
  const [activeTab, setActiveTab] = useState<"history" | "list">("history");
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(profile.name);
  const [draftColor, setDraftColor] = useState(profile.accentColor);
  const [confirmClear, setConfirmClear] = useState(false);
  const [brokenPosters, setBrokenPosters] = useState<Record<string, boolean>>({});

  const historyRecords = useMemo<TimelineRecord[]>(() => {
    return Object.entries(progressMap)
      .map(([key, entry]) => {
        const item = allItemsByKey.get(key);
        if (!item) return null;
        return { key, item, entry };
      })
      .filter((v): v is TimelineRecord => Boolean(v))
      .sort((a, b) => (b.entry.updatedAt || 0) - (a.entry.updatedAt || 0));
  }, [progressMap, allItemsByKey]);

  const savedItems = useMemo<CatalogItem[]>(() => {
    const out: CatalogItem[] = [];
    for (const item of allItemsByKey.values()) {
      if (watchlist.includes(item.id)) out.push(item);
    }
    return out;
  }, [allItemsByKey, watchlist]);

  const stats = useMemo(() => {
    let movies = 0;
    let series = 0;
    for (const rec of historyRecords) {
      if (rec.item.type === "tv") series++;
      else movies++;
    }
    return {
      total: historyRecords.length,
      movies,
      series,
      saved: savedItems.length,
    };
  }, [historyRecords, savedItems.length]);

  const groupedTimeline = useMemo(() => {
    const buckets: Record<"today" | "yesterday" | "earlier", TimelineRecord[]> = {
      today: [],
      yesterday: [],
      earlier: [],
    };
    for (const rec of historyRecords) {
      buckets[getDayBucket(rec.entry.updatedAt || 0)].push(rec);
    }
    return [
      { id: "today" as const, label: p.today, items: buckets.today },
      { id: "yesterday" as const, label: p.yesterday, items: buckets.yesterday },
      { id: "earlier" as const, label: p.earlier, items: buckets.earlier },
    ].filter((g) => g.items.length > 0);
  }, [historyRecords, p.today, p.yesterday, p.earlier]);

  const displayName = profile.name.trim() || p.defaultName;
  const initials = displayName.slice(0, 2).toUpperCase();

  const handleSaveProfile = () => {
    onProfileChange({
      name: draftName.trim().slice(0, 32),
      accentColor: draftColor,
    });
    setEditing(false);
  };

  const openEditor = () => {
    setDraftName(profile.name);
    setDraftColor(profile.accentColor);
    setEditing(true);
  };

  return (
    <section className="mx-auto w-[min(1440px,96%)] pb-12 pt-5 sm:pt-7">
      {/* Luxury User Profile Card */}
      <div className="relative overflow-hidden rounded-2xl border border-white/[0.12] bg-[linear-gradient(135deg,#17171f_0%,#0f0f14_58%,#0b0b0e_100%)] p-5 shadow-[0_18px_50px_rgba(0,0,0,0.45)] sm:p-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-25"
          style={{
            background: `radial-gradient(circle at 88% 0%, ${profile.accentColor} 0%, transparent 48%)`,
          }}
        />

        <div className="relative z-10 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <div
              className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-white/25 text-xl font-black tracking-wide text-white shadow-[0_8px_24px_rgba(0,0,0,0.5)] sm:h-20 sm:w-20 sm:text-2xl"
              style={{
                background: `linear-gradient(145deg, ${profile.accentColor} 0%, #0d0d12 135%)`,
              }}
            >
              {initials}
            </div>

            <div className="min-w-0 flex-1">
              {!editing ? (
                <>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h1 className="font-display m-0 truncate text-[1.45rem] font-extrabold tracking-[-0.025em] text-white sm:text-[1.85rem]">
                      {displayName}
                    </h1>
                    <button
                      type="button"
                      onClick={openEditor}
                      className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-2.5 text-[0.7rem] font-semibold text-zinc-200 transition-colors hover:border-white/40 hover:bg-white/12 hover:text-white"
                    >
                      <Pencil className="h-3 w-3" />
                      <span>{p.editName}</span>
                    </button>
                  </div>
                  <p className="m-0 mt-1 text-[0.8rem] text-zinc-400">{p.subtitle}</p>
                </>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={draftName}
                      maxLength={32}
                      onChange={(e) => setDraftName(e.target.value)}
                      placeholder={p.namePlaceholder}
                      autoFocus
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleSaveProfile();
                        if (e.key === "Escape") setEditing(false);
                      }}
                      className="h-9 min-w-[180px] rounded-lg border border-white/25 bg-[#0b0b0f] px-3 text-[0.86rem] font-semibold text-white outline-none focus:border-[#e50914]"
                    />
                    <button
                      type="button"
                      onClick={handleSaveProfile}
                      className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-lg border-0 bg-[#e50914] px-3.5 text-[0.78rem] font-bold text-white hover:bg-[#c90812]"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>{p.save}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditing(false)}
                      className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-lg border border-white/15 bg-white/[0.05] px-3 text-[0.78rem] font-semibold text-zinc-300 hover:border-white/35 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>{p.cancel}</span>
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    {PROFILE_ACCENT_OPTIONS.map((col) => (
                      <button
                        key={col}
                        type="button"
                        aria-label={col}
                        onClick={() => setDraftColor(col)}
                        className={`h-6 w-6 cursor-pointer rounded-full border-2 transition-transform hover:scale-110 ${
                          draftColor === col ? "scale-110 border-white" : "border-transparent"
                        }`}
                        style={{ backgroundColor: col }}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Profile Stats Pills */}
          <div className="grid grid-cols-4 gap-2 sm:flex sm:gap-2.5">
            <div className="rounded-xl border border-white/[0.09] bg-black/40 px-3 py-2 text-center sm:min-w-[82px]">
              <div className="text-[1.05rem] font-black text-white tabular-nums sm:text-[1.2rem]">
                {stats.total}
              </div>
              <div className="text-[0.65rem] font-semibold uppercase tracking-[0.06em] text-zinc-400">
                {p.statsWatched}
              </div>
            </div>
            <div className="rounded-xl border border-white/[0.09] bg-black/40 px-3 py-2 text-center sm:min-w-[82px]">
              <div className="text-[1.05rem] font-black text-white tabular-nums sm:text-[1.2rem]">
                {stats.movies}
              </div>
              <div className="text-[0.65rem] font-semibold uppercase tracking-[0.06em] text-zinc-400">
                {p.statsMovies}
              </div>
            </div>
            <div className="rounded-xl border border-white/[0.09] bg-black/40 px-3 py-2 text-center sm:min-w-[82px]">
              <div className="text-[1.05rem] font-black text-white tabular-nums sm:text-[1.2rem]">
                {stats.series}
              </div>
              <div className="text-[0.65rem] font-semibold uppercase tracking-[0.06em] text-zinc-400">
                {p.statsSeries}
              </div>
            </div>
            <div className="rounded-xl border border-white/[0.09] bg-black/40 px-3 py-2 text-center sm:min-w-[82px]">
              <div className="text-[1.05rem] font-black text-[#ff4d57] tabular-nums sm:text-[1.2rem]">
                {stats.saved}
              </div>
              <div className="text-[0.65rem] font-semibold uppercase tracking-[0.06em] text-zinc-400">
                {p.statsSaved}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs + Clear History */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("history")}
            className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-3.5 text-[0.82rem] font-bold transition-colors ${
              activeTab === "history"
                ? "border-[#e50914] bg-[#e50914] text-white"
                : "border-white/12 bg-[#14141b] text-zinc-300 hover:border-white/30 hover:text-white"
            }`}
          >
            <History className="h-4 w-4" />
            <span>{p.tabHistory}</span>
            <span className="rounded bg-black/25 px-1.5 py-0.5 text-[0.68rem] tabular-nums">
              {stats.total}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("list")}
            className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-3.5 text-[0.82rem] font-bold transition-colors ${
              activeTab === "list"
                ? "border-[#e50914] bg-[#e50914] text-white"
                : "border-white/12 bg-[#14141b] text-zinc-300 hover:border-white/30 hover:text-white"
            }`}
          >
            <Bookmark className="h-4 w-4" />
            <span>{p.tabList}</span>
            <span className="rounded bg-black/25 px-1.5 py-0.5 text-[0.68rem] tabular-nums">
              {stats.saved}
            </span>
          </button>
        </div>

        {activeTab === "history" && historyRecords.length > 0 && (
          <div className="flex items-center gap-2">
            {confirmClear ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onClearHistory();
                    setConfirmClear(false);
                  }}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[#e50914] bg-[#e50914] px-3 text-[0.76rem] font-bold text-white"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{p.confirmClear}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-white/15 bg-white/[0.06] px-2.5 text-[0.76rem] font-semibold text-zinc-300 hover:text-white"
                >
                  {p.cancel}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-[#15151c] px-3 text-[0.76rem] font-semibold text-zinc-300 transition-colors hover:border-[#e50914]/60 hover:text-[#ff4d57]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{p.clearHistory}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* History Timeline Tab */}
      {activeTab === "history" ? (
        historyRecords.length === 0 ? (
          <div className="my-8 flex flex-col items-center justify-center rounded-2xl border border-white/[0.08] bg-[#121217] px-6 py-14 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/12 bg-white/[0.05] text-zinc-400">
              <Clock className="h-6 w-6" />
            </div>
            <h2 className="font-display m-0 text-[1.08rem] font-bold text-white">
              {p.emptyHistory}
            </h2>
            <p className="m-0 mt-1.5 max-w-[44ch] text-[0.84rem] text-zinc-400">
              {p.emptyHistoryHint}
            </p>
            <button
              type="button"
              onClick={onBrowseHome}
              className="mt-5 inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border-0 bg-[#e50914] px-5 text-[0.84rem] font-bold text-white hover:bg-[#c90812]"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>{p.browseCatalog}</span>
            </button>
          </div>
        ) : (
          <div className="mt-6 space-y-8">
            {groupedTimeline.map((group) => (
              <div key={group.id}>
                <div className="mb-3 flex items-center gap-2.5">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: profile.accentColor }}
                  />
                  <h2 className="font-display m-0 text-[1rem] font-extrabold tracking-[-0.01em] text-white sm:text-[1.1rem]">
                    {group.label}
                  </h2>
                  <span className="text-[0.74rem] font-semibold text-zinc-500 tabular-nums">
                    ({group.items.length})
                  </span>
                </div>

                {/* Vertical timeline rail */}
                <div className="relative space-y-3 border-white/12 ltr:border-l-2 ltr:pl-4 rtl:border-r-2 rtl:pr-4 sm:ltr:pl-6 sm:rtl:pr-6">
                  {group.items.map(({ key, item, entry }) => {
                    const pct = Math.max(6, Math.min(100, Math.round(entry.progress * 100)));
                    const resumeSeason = item.type === "tv" ? entry.season ?? 1 : 1;
                    const resumeEpisode = item.type === "tv" ? entry.episode ?? 1 : 1;
                    const posterBroken = Boolean(brokenPosters[key]);
                    const hasPoster = Boolean(item.posterUrl && !posterBroken);

                    return (
                      <article
                        key={key}
                        className="group relative flex flex-col gap-3 overflow-hidden rounded-xl border border-white/[0.1] bg-[#121218] p-2.5 transition-colors hover:border-white/25 sm:flex-row sm:items-center sm:gap-4 sm:p-3"
                      >
                        {/* Timeline node dot */}
                        <span
                          aria-hidden="true"
                          className="absolute top-1/2 hidden h-2.5 w-2.5 -translate-y-1/2 rounded-full border-2 border-[#0b0b0e] sm:block ltr:-left-[30px] rtl:-right-[30px]"
                          style={{ backgroundColor: profile.accentColor }}
                        />

                        {/* Cover thumbnail with progress timeline bar */}
                        <button
                          type="button"
                          onClick={() => onPlay(item, resumeSeason, resumeEpisode)}
                          className="relative aspect-[16/9] w-full shrink-0 cursor-pointer overflow-hidden rounded-lg border border-white/12 bg-black p-0 sm:w-[210px]"
                        >
                          <div
                            className="absolute inset-0 z-0"
                            style={{ background: fallbackGradient(item) }}
                          />
                          {hasPoster && (
                            <img
                              src={item.posterUrl}
                              alt={item.title}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setBrokenPosters((prev) => ({ ...prev, [key]: true }))
                              }
                              className="relative z-[1] h-full w-full object-cover object-[center_22%] transition-transform duration-300 group-hover:scale-105"
                            />
                          )}
                          <div className="absolute inset-0 z-[2] flex items-center justify-center bg-black/25 opacity-0 transition-opacity group-hover:opacity-100">
                            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#e50914] text-white shadow-lg">
                              <Play className="h-4 w-4 fill-current" />
                            </span>
                          </div>
                          {/* Progress timeline bar */}
                          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[3] h-[4px] bg-white/25">
                            <div
                              className="h-full bg-[#e50914]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </button>

                        {/* Details & Timeline info */}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5 text-[0.68rem] font-semibold">
                            <span className="inline-flex items-center gap-1 rounded bg-white/10 px-1.5 py-0.5 text-zinc-200">
                              {item.type === "tv" ? (
                                <Tv className="h-3 w-3 text-[#ff4d57]" />
                              ) : (
                                <Film className="h-3 w-3 text-[#ff4d57]" />
                              )}
                              <span>
                                {item.type === "tv" ? t.seriesSingular : t.movieSingular}
                              </span>
                            </span>
                            {item.type === "tv" && (
                              <span className="rounded bg-[#e50914]/20 px-1.5 py-0.5 text-[#ff868c] tabular-nums">
                                S{resumeSeason} {p.episodeShort} {resumeEpisode}
                              </span>
                            )}
                            <span className="text-zinc-400 tabular-nums">{item.year}</span>
                            <span className="text-zinc-600">·</span>
                            <span className="text-zinc-400">
                              {translateGenre(item.genre, lang)}
                            </span>
                            <span className="text-zinc-600">·</span>
                            <span className="font-bold text-amber-400 tabular-nums">
                              ★ {item.rating}
                            </span>
                          </div>

                          <h3
                            dir="auto"
                            className="font-display m-0 mt-1.5 truncate text-[1rem] font-extrabold text-white sm:text-[1.12rem]"
                          >
                            {item.title}
                          </h3>

                          {item.synopsis && (
                            <p
                              dir="auto"
                              className="m-0 mt-1 line-clamp-1 text-[0.76rem] text-zinc-400 sm:line-clamp-2"
                            >
                              {item.synopsis}
                            </p>
                          )}

                          {/* Timeline bar + time */}
                          <div className="mt-2.5 flex items-center gap-2.5">
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-[#ff2a36] to-[#e50914]"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span className="shrink-0 text-[0.7rem] font-bold text-zinc-200 tabular-nums">
                              {pct}% {p.watchedPct}
                            </span>
                            <span className="hidden shrink-0 text-[0.7rem] text-zinc-500 sm:inline">
                              · {formatRelativeTime(entry.updatedAt || Date.now(), lang)}
                            </span>
                          </div>
                        </div>

                        {/* Quick actions */}
                        <div className="flex shrink-0 items-center gap-1.5 sm:flex-col sm:items-stretch">
                          <button
                            type="button"
                            onClick={() => onPlay(item, resumeSeason, resumeEpisode)}
                            className="inline-flex h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border-0 bg-[#e50914] px-3.5 text-[0.76rem] font-bold text-white transition-colors hover:bg-[#c90812] sm:flex-none"
                          >
                            <Play className="h-3.5 w-3.5 fill-current" />
                            <span>{p.resume}</span>
                          </button>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onInfo(item)}
                              aria-label={p.details}
                              className="inline-flex h-9 cursor-pointer items-center justify-center gap-1 rounded-lg border border-white/15 bg-white/[0.05] px-2.5 text-[0.74rem] font-semibold text-zinc-200 hover:border-white/35 hover:text-white"
                            >
                              <Info className="h-3.5 w-3.5" />
                              <span className="hidden sm:inline">{p.details}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onRemoveHistory(item.type, item.id)}
                              aria-label={p.remove}
                              title={p.remove}
                              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-white/[0.05] text-zinc-400 transition-colors hover:border-[#e50914]/60 hover:text-[#ff4d57]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )
      ) : savedItems.length === 0 ? (
        <p className="py-14 text-center text-[0.9rem] text-zinc-400">{t.emptySaved}</p>
      ) : (
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {savedItems.map((item) => {
            const key = `${item.type}:${item.id}`;
            return (
              <LandscapeCard
                key={key}
                item={item}
                isTop10={top10Keys.has(key) || parseFloat(item.rating) >= 8.6}
                isRecent={item.year >= 2022}
                isSaved={watchlist.includes(item.id)}
                lang={lang}
                progressEntry={progressMap[key]}
                onPlay={onPlay}
                onInfo={onInfo}
                onToggleSave={onToggleSave}
                onDownload={onDownload}
              />
            );
          })}
        </div>
      )}
    </section>
  );
}
