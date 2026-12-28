export interface ArabicSubtitleFile {
  id: string;
  url: string;
  fileName: string;
  releaseName: string;
  encoding: string;
  isUtf8: boolean;
}

interface RawStremioSubtitle {
  id?: string;
  url?: string;
  lang?: string;
  SubEncoding?: string;
  subtitleFileName?: string;
  movieReleaseName?: string;
}

const arabicSubsCache = new Map<string, ArabicSubtitleFile[]>();

export async function fetchArabicSubtitleList(
  type: "movie" | "tv",
  imdbId: string,
  season = 1,
  episode = 1
): Promise<ArabicSubtitleFile[]> {
  if (!imdbId || !/^tt\d+$/i.test(imdbId)) return [];
  const key = type === "tv" ? `tv:${imdbId}:${season}:${episode}` : `movie:${imdbId}`;
  if (arabicSubsCache.has(key)) {
    return arabicSubsCache.get(key) ?? [];
  }

  const endpoint =
    type === "tv"
      ? `https://opensubtitles-v3.strem.io/subtitles/series/${encodeURIComponent(imdbId)}:${encodeURIComponent(season)}:${encodeURIComponent(episode)}.json`
      : `https://opensubtitles-v3.strem.io/subtitles/movie/${encodeURIComponent(imdbId)}.json`;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(endpoint, {
      method: "GET",
      mode: "cors",
      cache: "default",
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { subtitles?: RawStremioSubtitle[] };
    const rawList = Array.isArray(data?.subtitles) ? data.subtitles : [];

    const seen = new Set<string>();
    const results: ArabicSubtitleFile[] = [];

    for (const s of rawList) {
      const lang = String(s.lang ?? "").toLowerCase();
      const url = String(s.url ?? "").trim();
      if (
        !(lang === "ara" || lang === "ar" || lang === "arabic") ||
        !/^https?:\/\//i.test(url) ||
        seen.has(url)
      ) {
        continue;
      }
      seen.add(url);
      const encoding = String(s.SubEncoding ?? "UTF-8").trim();
      const isUtf8 = encoding.toLowerCase().includes("utf");
      const fileName =
        String(s.subtitleFileName ?? "").trim() ||
        String(s.movieReleaseName ?? "").trim() ||
        "Sous-titre Arabe.srt";
      const releaseName = String(s.movieReleaseName ?? "")
        .replace(/\r?\n/g, " · ")
        .trim();

      results.push({
        id: String(s.id ?? url),
        url,
        fileName,
        releaseName,
        encoding,
        isUtf8,
      });
    }

    // UTF-8 Arabic files first for crisp rendering on every player (VLC, MX Player, Nova, MPV)
    results.sort((a, b) => Number(b.isUtf8) - Number(a.isUtf8));
    arabicSubsCache.set(key, results);
    return results;
  } finally {
    window.clearTimeout(timer);
  }
}

export interface DetectedLangBadge {
  label: string;
  tone: "ar" | "multi" | "fr" | "en" | "hi";
}

export function detectLanguageBadges(text: string): DetectedLangBadge[] {
  const s = String(text ?? "");
  const badges: DetectedLangBadge[] = [];
  if (/(\barab(ic)?\b|\bمترجم\b|\bعربي\b|\bمدبلج\b|[\s._\-[,(]ara[\s._\-\],)]|sub[^\w]?ar|ar[^\w]?sub)/i.test(s)) {
    badges.push({ label: "العربية AR", tone: "ar" });
  }
  if (/\bmulti\b|multi[\s._-]?audio/i.test(s)) {
    badges.push({ label: "Multi", tone: "multi" });
  }
  if (/\b(french|truefrench|vff|vfq|vfi|vostfr|fre|fra)\b/i.test(s)) {
    badges.push({ label: "FR", tone: "fr" });
  }
  if (/\b(english|eng)\b/i.test(s)) {
    badges.push({ label: "EN", tone: "en" });
  }
  if (/\b(hindi|hin)\b/i.test(s)) {
    badges.push({ label: "HIN", tone: "hi" });
  }
  return badges;
}
