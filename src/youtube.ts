const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
  "youtu.be",
  "www.youtu.be",
]);

export function canonicalYouTubeUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${videoId}`;
}

export function extractYouTubeVideoId(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }

  const host = url.hostname.toLowerCase();
  if (!YOUTUBE_HOSTS.has(host)) return null;

  let videoId: string | null = null;

  if (host === "youtu.be" || host === "www.youtu.be") {
    const first = url.pathname.split("/").filter(Boolean)[0] ?? null;
    videoId = first;
  } else {
    const queryId = url.searchParams.get("v");
    if (queryId) {
      videoId = queryId;
    } else {
      const segments = url.pathname.split("/").filter(Boolean);
      if (
        segments.length >= 2 &&
        (segments[0] === "embed" ||
          segments[0] === "shorts" ||
          segments[0] === "live" ||
          segments[0] === "v")
      ) {
        videoId = segments[1];
      }
    }
  }

  return videoId && VIDEO_ID_RE.test(videoId) ? videoId : null;
}

export async function fetchYouTubeMetadata(
  videoId: string,
): Promise<{ title?: string; author?: string }> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 5000);
  try {
    const endpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(
      canonicalYouTubeUrl(videoId),
    )}&format=json`;
    const response = await fetch(endpoint, { signal: controller.signal });
    if (!response.ok) return {};
    const data: unknown = await response.json();
    if (typeof data !== "object" || data === null) return {};
    const record = data as Record<string, unknown>;
    const title =
      typeof record.title === "string" && record.title.trim() ? record.title.trim() : undefined;
    const author =
      typeof record.author_name === "string" && record.author_name.trim()
        ? record.author_name.trim()
        : undefined;
    return { title, author };
  } catch {
    return {};
  } finally {
    window.clearTimeout(timeout);
  }
}
