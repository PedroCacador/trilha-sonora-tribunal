import { del, delMany, get, getMany, keys, set } from "idb-keyval";
import {
  normalizeScenes,
  normalizeSettings,
  normalizeSfx,
  normalizeTrack,
  normalizeYouTubeTracks,
} from "./settings";
import type { Scene, Settings, Sfx, Track, YouTubeTrack } from "./types";

const SCENES_KEY = "scenes";
const SETTINGS_KEY = "settings";
const LEGACY_ORDER_KEY = "order";
const SFX_ORDER_KEY = "sfxorder";
const YOUTUBE_KEY = "youtubeTracks";
const TRACK_PREFIX = "track:";
const SFX_PREFIX = "sfx:";

export type Library = {
  tracks: Track[];
  scenes: Scene[];
  sfx: Sfx[];
  youtubeTracks: YouTubeTrack[];
};

function notNull<T>(value: T | null): value is T {
  return value !== null;
}

function keysWithPrefix(all: IDBValidKey[], prefix: string): string[] {
  return all.filter((key): key is string => typeof key === "string" && key.startsWith(prefix));
}

export async function requestPersist() {
  try {
    await navigator.storage?.persist?.();
  } catch {
    /* o navegador pode negar; o app funciona igual */
  }
}

export async function loadLibrary(): Promise<Library> {
  const [allKeys, rawScenes, legacyOrder, sfxOrder, rawYouTube] = await Promise.all([
    keys(),
    get<unknown>(SCENES_KEY),
    get<unknown>(LEGACY_ORDER_KEY),
    get<unknown>(SFX_ORDER_KEY),
    get<unknown>(YOUTUBE_KEY),
  ]);

  const rawTracks = await getMany<unknown>(keysWithPrefix(allKeys, TRACK_PREFIX));
  const tracks = rawTracks.map(normalizeTrack).filter(notNull);
  const trackIds = new Set(tracks.map((track) => track.id));

  let scenes = normalizeScenes(rawScenes, trackIds);
  if (!scenes.length) {
    const legacy = Array.isArray(legacyOrder)
      ? legacyOrder.filter((id): id is string => typeof id === "string" && trackIds.has(id))
      : tracks.map((track) => track.id);
    scenes = [{ id: crypto.randomUUID(), name: "Playlist", trackIds: legacy }];
    await set(SCENES_KEY, scenes);
    if (legacyOrder !== undefined) await del(LEGACY_ORDER_KEY);
  }

  const rawSfx = await getMany<unknown>(keysWithPrefix(allKeys, SFX_PREFIX));
  const sfxList = rawSfx.map(normalizeSfx).filter(notNull);
  const order = Array.isArray(sfxOrder)
    ? sfxOrder.filter((id): id is string => typeof id === "string")
    : [];
  const sfx = [...sfxList].sort((a, b) => {
    const ia = order.indexOf(a.id);
    const ib = order.indexOf(b.id);
    return (ia < 0 ? Infinity : ia) - (ib < 0 ? Infinity : ib);
  });

  const youtubeTracks = normalizeYouTubeTracks(rawYouTube);

  return { tracks, scenes, sfx, youtubeTracks };
}

export async function putTrack(track: Track): Promise<void> {
  await set(`${TRACK_PREFIX}${track.id}`, track);
}

export async function deleteTracks(ids: string[]): Promise<void> {
  await delMany(ids.map((id) => `${TRACK_PREFIX}${id}`));
}

export async function saveScenes(scenes: Scene[]): Promise<void> {
  await set(SCENES_KEY, scenes);
}

export async function putSfx(sfx: Sfx): Promise<void> {
  await set(`${SFX_PREFIX}${sfx.id}`, sfx);
}

export async function deleteSfx(id: string): Promise<void> {
  await del(`${SFX_PREFIX}${id}`);
}

export async function saveSfxOrder(ids: string[]): Promise<void> {
  await set(SFX_ORDER_KEY, ids);
}

export async function saveYouTubeTracks(tracks: YouTubeTrack[]): Promise<void> {
  await set(YOUTUBE_KEY, tracks);
}

export async function loadSettings(): Promise<Settings> {
  return normalizeSettings(await get<unknown>(SETTINGS_KEY));
}

export async function saveSettings(settings: Settings): Promise<void> {
  await set(SETTINGS_KEY, settings);
}

export async function replaceAll(library: Library, settings: Settings): Promise<void> {
  const all = await keys();
  await delMany([...keysWithPrefix(all, TRACK_PREFIX), ...keysWithPrefix(all, SFX_PREFIX)]);
  for (const track of library.tracks) await putTrack(track);
  for (const sfx of library.sfx) await putSfx(sfx);
  await saveSfxOrder(library.sfx.map((sfx) => sfx.id));
  await saveScenes(library.scenes);
  await saveYouTubeTracks(library.youtubeTracks);
  await saveSettings(settings);
}
