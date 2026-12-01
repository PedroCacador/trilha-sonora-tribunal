import { extensionOf, mimeFor } from "./media";
import {
  isRecord,
  normalizeScenes,
  normalizeSettings,
  normalizeSfx,
  normalizeTrack,
  normalizeYouTubeTracks,
} from "./settings";
import type { Library } from "./storage";
import type { Scene, Settings, Sfx, Track } from "./types";
import { createZip, readZip } from "./zip";
import type { ZipEntry } from "./zip";

const MANIFEST = "manifest.json";

export type Backup = Library & { settings: Settings };

export async function buildBackup(data: Backup): Promise<Blob> {
  const trackFile = (track: Track) => `audio/${track.id}${extensionOf(track.fileName)}`;
  const sfxFile = (sfx: Sfx) => `sfx/${sfx.id}${extensionOf(sfx.name)}`;

  const manifest = {
    version: 1,
    tracks: data.tracks.map((track) => ({
      id: track.id,
      name: track.name,
      fileName: track.fileName,
      artist: track.artist,
      duration: track.duration,
      gain: track.gain,
      file: trackFile(track),
    })),
    scenes: data.scenes,
    sfx: data.sfx.map((sfx) => ({
      id: sfx.id,
      name: sfx.name,
      gain: sfx.gain,
      file: sfxFile(sfx),
    })),
    youtubeTracks: data.youtubeTracks,
    settings: data.settings,
  };

  const entries: ZipEntry[] = [
    { name: MANIFEST, blob: new Blob([JSON.stringify(manifest, null, 2)]) },
    ...data.tracks.map((track) => ({ name: trackFile(track), blob: track.blob })),
    ...data.sfx.map((sfx) => ({ name: sfxFile(sfx), blob: sfx.blob })),
  ];
  return createZip(entries);
}

export async function parseBackup(file: Blob): Promise<Backup> {
  const entries = await readZip(file);
  const files = new Map(entries.map((entry) => [entry.name, entry.blob]));
  const manifestBlob = files.get(MANIFEST);
  if (!manifestBlob) throw new Error("Backup inválido: manifest.json ausente.");

  const manifest: unknown = JSON.parse(await manifestBlob.text());
  if (!isRecord(manifest) || manifest.version !== 1 || !Array.isArray(manifest.tracks)) {
    throw new Error("Backup inválido ou de uma versão não suportada.");
  }

  const tracks: Track[] = [];
  for (const item of manifest.tracks) {
    if (!isRecord(item) || typeof item.file !== "string") continue;
    const data = files.get(item.file);
    if (!data) continue;
    const track = normalizeTrack({ ...item, blob: new Blob([data], { type: mimeFor(item.file) }) });
    if (track) tracks.push(track);
  }

  const sfx: Sfx[] = [];
  if (Array.isArray(manifest.sfx)) {
    for (const item of manifest.sfx) {
      if (!isRecord(item) || typeof item.file !== "string") continue;
      const data = files.get(item.file);
      if (!data) continue;
      const effect = normalizeSfx({
        ...item,
        blob: new Blob([data], { type: mimeFor(item.file) }),
      });
      if (effect) sfx.push(effect);
    }
  }

  const trackIds = new Set(tracks.map((track) => track.id));
  let scenes: Scene[] = normalizeScenes(manifest.scenes, trackIds);
  if (!scenes.length) {
    scenes = [{ id: crypto.randomUUID(), name: "Playlist", trackIds: tracks.map((t) => t.id) }];
  }

  const youtubeTracks = normalizeYouTubeTracks(manifest.youtubeTracks);

  return {
    tracks,
    scenes,
    sfx,
    youtubeTracks,
    settings: normalizeSettings(manifest.settings),
  };
}
