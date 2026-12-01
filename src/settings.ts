import { TRANSITIONS } from "./playlistLogic";
import type { PlayerSnapshot } from "./player";
import type { LoopMode, Scene, Settings, Sfx, Track, YouTubeTrack } from "./types";
import { canonicalYouTubeUrl, extractYouTubeVideoId } from "./youtube";

export const DEFAULT_SETTINGS: Settings = {
  loop: "off",
  transition: "linear",
  fadeMs: 3000,
  pauseFadeMs: 1500,
  volume: 1,
  shuffle: false,
  sfxVolume: 1,
  activeSceneId: null,
  lastTrackId: null,
};

const LOOPS: LoopMode[] = ["off", "playlist", "track"];

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function bounded(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;
}

function text(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

export function normalizeSettings(raw: unknown): Settings {
  const r = isRecord(raw) ? raw : {};
  return {
    loop: LOOPS.find((loop) => loop === r.loop) ?? DEFAULT_SETTINGS.loop,
    transition:
      TRANSITIONS.find((transition) => transition.id === r.transition)?.id ??
      DEFAULT_SETTINGS.transition,
    fadeMs: bounded(r.fadeMs, 0, 10000, DEFAULT_SETTINGS.fadeMs),
    pauseFadeMs: bounded(r.pauseFadeMs, 0, 5000, DEFAULT_SETTINGS.pauseFadeMs),
    volume: bounded(r.volume, 0, 1, DEFAULT_SETTINGS.volume),
    shuffle: r.shuffle === true,
    sfxVolume: bounded(r.sfxVolume, 0, 1, DEFAULT_SETTINGS.sfxVolume),
    activeSceneId: text(r.activeSceneId),
    lastTrackId: text(r.lastTrackId),
  };
}

export function settingsFromSnapshot(
  snapshot: PlayerSnapshot,
  activeSceneId: string | null,
): Settings {
  return {
    loop: snapshot.loop,
    transition: snapshot.transition,
    fadeMs: snapshot.fadeMs,
    pauseFadeMs: snapshot.pauseFadeMs,
    volume: snapshot.volume,
    shuffle: snapshot.shuffle,
    sfxVolume: snapshot.sfxVolume,
    activeSceneId,
    lastTrackId: snapshot.currentId ?? snapshot.queuedId,
  };
}

export function normalizeTrack(raw: unknown): Track | null {
  if (!isRecord(raw)) return null;
  const id = text(raw.id);
  if (!id || !(raw.blob instanceof Blob)) return null;
  const name = text(raw.name) ?? "Faixa";
  const artist = text(raw.artist);
  return {
    id,
    name,
    fileName: text(raw.fileName) ?? name,
    artist: artist || undefined,
    duration:
      typeof raw.duration === "number" && Number.isFinite(raw.duration) ? raw.duration : undefined,
    gain: bounded(raw.gain, 0, 1.5, 1),
    blob: raw.blob,
  };
}

export function normalizeSfx(raw: unknown): Sfx | null {
  if (!isRecord(raw)) return null;
  const id = text(raw.id);
  if (!id || !(raw.blob instanceof Blob)) return null;
  return {
    id,
    name: text(raw.name) ?? "Efeito",
    gain: bounded(raw.gain, 0, 1.5, 1),
    blob: raw.blob,
  };
}

export function normalizeScenes(raw: unknown, trackIds: Set<string>): Scene[] {
  if (!Array.isArray(raw)) return [];
  const scenes: Scene[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const id = text(item.id);
    if (!id) continue;
    const ids = Array.isArray(item.trackIds)
      ? item.trackIds.filter(
          (trackId, index, all): trackId is string =>
            typeof trackId === "string" && trackIds.has(trackId) && all.indexOf(trackId) === index,
        )
      : [];
    scenes.push({ id, name: text(item.name) ?? "Cena", trackIds: ids });
  }
  return scenes;
}

export function normalizeYouTubeTracks(raw: unknown): YouTubeTrack[] {
  if (!Array.isArray(raw)) return [];
  const list: YouTubeTrack[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const id = text(item.id);
    if (!id || seen.has(id)) continue;
    const rawVideoId = text(item.videoId);
    const rawUrl = text(item.url);
    const videoId =
      (rawVideoId && /^[A-Za-z0-9_-]{11}$/.test(rawVideoId) ? rawVideoId : null) ??
      (rawUrl ? extractYouTubeVideoId(rawUrl) : null);
    if (!videoId) continue;
    seen.add(id);
    const author = text(item.author);
    list.push({
      id,
      videoId,
      url: canonicalYouTubeUrl(videoId),
      name: text(item.name)?.trim() || `YouTube (${videoId})`,
      author: author || undefined,
      duration:
        typeof item.duration === "number" && Number.isFinite(item.duration) && item.duration > 0
          ? item.duration
          : undefined,
    });
  }
  return list;
}
