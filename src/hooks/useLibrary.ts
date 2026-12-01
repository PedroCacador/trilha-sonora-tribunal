import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buildBackup, parseBackup } from "../backup";
import { readId3 } from "../id3";
import { downloadBlob, isAudioFile, readDuration, stripExtension } from "../media";
import { moveBy } from "../playlistLogic";
import { player } from "../player";
import { settingsFromSnapshot } from "../settings";
import {
  deleteSfx,
  deleteTracks,
  loadLibrary,
  loadSettings,
  putSfx,
  putTrack,
  replaceAll,
  requestPersist,
  saveScenes,
  saveSfxOrder,
  saveYouTubeTracks,
} from "../storage";
import type { Scene, Sfx, Track, YouTubeTrack } from "../types";
import { canonicalYouTubeUrl, extractYouTubeVideoId, fetchYouTubeMetadata } from "../youtube";
import type { Notify } from "./useToasts";

const UNDO_MS = 8000;
const GAIN_SAVE_DELAY_MS = 400;

type LibraryState = {
  ready: boolean;
  tracks: Track[];
  scenes: Scene[];
  sfx: Sfx[];
  youtubeTracks: YouTubeTrack[];
  activeSceneId: string;
};

const EMPTY: LibraryState = {
  ready: false,
  tracks: [],
  scenes: [],
  sfx: [],
  youtubeTracks: [],
  activeSceneId: "",
};

function summarize(added: number, duplicates: number, invalid: number): string {
  const parts = [`${added} adicionada${added === 1 ? "" : "s"}`];
  if (duplicates) parts.push(`${duplicates} já existia${duplicates === 1 ? "" : "m"}`);
  if (invalid) parts.push(`${invalid} ignorada${invalid === 1 ? "" : "s"} (formato não suportado)`);
  return parts.join(", ") + ".";
}

export function useLibrary(notify: Notify) {
  const [state, setState] = useState<LibraryState>(EMPTY);
  const ref = useRef<LibraryState>(EMPTY);
  const purgeTimer = useRef<number | null>(null);
  const gainTimers = useRef(new Map<string, number>());

  const commit = useCallback((next: LibraryState) => {
    ref.current = next;
    setState(next);
  }, []);

  const persistScenes = useCallback(
    (scenes: Scene[]) => {
      saveScenes(scenes).catch(() =>
        notify("Não foi possível salvar as alterações.", { kind: "error" }),
      );
    },
    [notify],
  );

  const purgeOrphans = useCallback(async () => {
    const current = ref.current;
    const used = new Set(current.scenes.flatMap((scene) => scene.trackIds));
    const orphans = current.tracks.filter((track) => !used.has(track.id)).map((track) => track.id);
    if (!orphans.length) return;
    commit({ ...current, tracks: current.tracks.filter((track) => used.has(track.id)) });
    await deleteTracks(orphans).catch(() => undefined);
  }, [commit]);

  useEffect(() => {
    let cancelled = false;
    const timers = gainTimers.current;
    void (async () => {
      try {
        void requestPersist();
        const [library, settings] = await Promise.all([loadLibrary(), loadSettings()]);
        if (cancelled) return;
        const activeSceneId =
          library.scenes.find((scene) => scene.id === settings.activeSceneId)?.id ??
          library.scenes[0].id;
        commit({ ready: true, ...library, activeSceneId });
        player.applySettings(settings);
        void purgeOrphans();
      } catch {
        notify("Não foi possível carregar sua biblioteca.", { kind: "error" });
      }
    })();
    return () => {
      cancelled = true;
      if (purgeTimer.current !== null) window.clearTimeout(purgeTimer.current);
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [commit, notify, purgeOrphans]);

  const libraryById = useMemo(
    () => new Map(state.tracks.map((track) => [track.id, track])),
    [state.tracks],
  );

  const activeScene = useMemo(
    () => state.scenes.find((scene) => scene.id === state.activeSceneId),
    [state.scenes, state.activeSceneId],
  );

  const sceneTracks = useMemo(
    () => (activeScene ? activeScene.trackIds.flatMap((id) => libraryById.get(id) ?? []) : []),
    [activeScene, libraryById],
  );

  const youtubeById = useMemo(
    () => new Map(state.youtubeTracks.map((track) => [track.id, track])),
    [state.youtubeTracks],
  );

  useEffect(() => {
    player.setTracks(sceneTracks);
  }, [sceneTracks]);

  useEffect(() => {
    player.setYouTubeTracks(state.youtubeTracks);
  }, [state.youtubeTracks]);

  const persistYouTube = useCallback(
    (youtubeTracks: YouTubeTrack[]) => {
      saveYouTubeTracks(youtubeTracks).catch(() =>
        notify("Não foi possível salvar a playlist do YouTube.", { kind: "error" }),
      );
    },
    [notify],
  );

  const updateActiveScene = useCallback(
    (change: (scene: Scene) => Scene, save: boolean) => {
      const current = ref.current;
      const scenes = current.scenes.map((scene) =>
        scene.id === current.activeSceneId ? change(scene) : scene,
      );
      commit({ ...current, scenes });
      if (save) persistScenes(scenes);
    },
    [commit, persistScenes],
  );

  const addFiles = useCallback(
    async (files: File[]) => {
      const known = new Set(
        ref.current.tracks.map((track) => `${track.fileName}:${track.blob.size}`),
      );
      const added: Track[] = [];
      let duplicates = 0;
      let invalid = 0;
      try {
        for (const file of files) {
          if (!isAudioFile(file)) {
            invalid++;
            continue;
          }
          const key = `${file.name}:${file.size}`;
          if (known.has(key)) {
            duplicates++;
            continue;
          }
          known.add(key);
          const [tags, duration] = await Promise.all([readId3(file), readDuration(file)]);
          const track: Track = {
            id: crypto.randomUUID(),
            name: tags.title ?? stripExtension(file.name),
            fileName: file.name,
            artist: tags.artist,
            duration,
            gain: 1,
            blob: file,
          };
          await putTrack(track);
          added.push(track);
        }
      } catch {
        notify(
          "Não foi possível salvar as músicas. O armazenamento do navegador pode estar cheio.",
          {
            kind: "error",
          },
        );
      }
      if (added.length) {
        const current = ref.current;
        const scenes = current.scenes.map((scene) =>
          scene.id === current.activeSceneId
            ? { ...scene, trackIds: [...scene.trackIds, ...added.map((track) => track.id)] }
            : scene,
        );
        commit({ ...current, tracks: [...current.tracks, ...added], scenes });
        persistScenes(scenes);
      }
      if (files.length) notify(summarize(added.length, duplicates, invalid));
    },
    [commit, notify, persistScenes],
  );

  const restoreToScene = useCallback(
    (sceneId: string, trackId: string, index: number) => {
      const current = ref.current;
      if (!current.tracks.some((track) => track.id === trackId)) return;
      const scenes = current.scenes.map((scene) => {
        if (scene.id !== sceneId || scene.trackIds.includes(trackId)) return scene;
        const ids = [...scene.trackIds];
        ids.splice(Math.min(index, ids.length), 0, trackId);
        return { ...scene, trackIds: ids };
      });
      commit({ ...current, scenes });
      persistScenes(scenes);
    },
    [commit, persistScenes],
  );

  const removeFromScene = useCallback(
    (trackId: string) => {
      const current = ref.current;
      const scene = current.scenes.find((item) => item.id === current.activeSceneId);
      if (!scene) return;
      const index = scene.trackIds.indexOf(trackId);
      if (index < 0) return;
      const name = current.tracks.find((track) => track.id === trackId)?.name ?? "Faixa";
      player.stopIfCurrent(trackId);
      updateActiveScene(
        (item) => ({ ...item, trackIds: item.trackIds.filter((id) => id !== trackId) }),
        true,
      );
      if (purgeTimer.current !== null) window.clearTimeout(purgeTimer.current);
      purgeTimer.current = window.setTimeout(() => {
        purgeTimer.current = null;
        void purgeOrphans();
      }, UNDO_MS + 500);
      notify(`"${name}" removida da cena.`, {
        durationMs: UNDO_MS,
        action: { label: "Desfazer", run: () => restoreToScene(scene.id, trackId, index) },
      });
    },
    [notify, purgeOrphans, restoreToScene, updateActiveScene],
  );

  const previewOrder = useCallback(
    (ids: string[]) => updateActiveScene((scene) => ({ ...scene, trackIds: ids }), false),
    [updateActiveScene],
  );

  const commitOrder = useCallback(() => persistScenes(ref.current.scenes), [persistScenes]);

  const moveTrack = useCallback(
    (id: string, delta: number) =>
      updateActiveScene(
        (scene) => ({ ...scene, trackIds: moveBy(scene.trackIds, id, delta) }),
        true,
      ),
    [updateActiveScene],
  );

  const sortByName = useCallback(
    (descending: boolean) => {
      const byId = new Map(ref.current.tracks.map((track) => [track.id, track]));
      updateActiveScene((scene) => {
        const ids = [...scene.trackIds].sort((a, b) =>
          (byId.get(a)?.name ?? "").localeCompare(byId.get(b)?.name ?? "", "pt-BR", {
            numeric: true,
            sensitivity: "base",
          }),
        );
        return { ...scene, trackIds: descending ? ids.reverse() : ids };
      }, true);
    },
    [updateActiveScene],
  );

  const shuffleSceneOrder = useCallback(() => {
    updateActiveScene((scene) => {
      const ids = [...scene.trackIds];
      for (let i = ids.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [ids[i], ids[j]] = [ids[j], ids[i]];
      }
      return { ...scene, trackIds: ids };
    }, true);
  }, [updateActiveScene]);

  const selectScene = useCallback(
    (id: string) => {
      const current = ref.current;
      if (current.scenes.some((scene) => scene.id === id))
        commit({ ...current, activeSceneId: id });
    },
    [commit],
  );

  const addScene = useCallback(
    (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const current = ref.current;
      const scene: Scene = { id: crypto.randomUUID(), name: trimmed, trackIds: [] };
      const scenes = [...current.scenes, scene];
      commit({ ...current, scenes, activeSceneId: scene.id });
      persistScenes(scenes);
    },
    [commit, persistScenes],
  );

  const renameScene = useCallback(
    (id: string, name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const current = ref.current;
      const scenes = current.scenes.map((scene) =>
        scene.id === id ? { ...scene, name: trimmed } : scene,
      );
      commit({ ...current, scenes });
      persistScenes(scenes);
    },
    [commit, persistScenes],
  );

  const deleteScene = useCallback(
    (id: string) => {
      const current = ref.current;
      if (current.scenes.length <= 1) {
        notify("É preciso manter ao menos uma cena.", { kind: "error" });
        return;
      }
      const scenes = current.scenes.filter((scene) => scene.id !== id);
      const activeSceneId = id === current.activeSceneId ? scenes[0].id : current.activeSceneId;
      commit({ ...current, scenes, activeSceneId });
      persistScenes(scenes);
      void purgeOrphans();
    },
    [commit, notify, persistScenes, purgeOrphans],
  );

  const setTrackGain = useCallback(
    (id: string, gain: number) => {
      const current = ref.current;
      commit({
        ...current,
        tracks: current.tracks.map((track) => (track.id === id ? { ...track, gain } : track)),
      });
      const timers = gainTimers.current;
      const pending = timers.get(id);
      if (pending !== undefined) window.clearTimeout(pending);
      timers.set(
        id,
        window.setTimeout(() => {
          timers.delete(id);
          const track = ref.current.tracks.find((item) => item.id === id);
          if (track) putTrack(track).catch(() => undefined);
        }, GAIN_SAVE_DELAY_MS),
      );
    },
    [commit],
  );

  const addSfx = useCallback(
    async (files: File[]) => {
      const added: Sfx[] = [];
      let invalid = 0;
      try {
        for (const file of files) {
          if (!isAudioFile(file)) {
            invalid++;
            continue;
          }
          const sfx: Sfx = {
            id: crypto.randomUUID(),
            name: stripExtension(file.name),
            gain: 1,
            blob: file,
          };
          await putSfx(sfx);
          added.push(sfx);
        }
      } catch {
        notify("Não foi possível salvar os efeitos.", { kind: "error" });
      }
      if (added.length) {
        const current = ref.current;
        const sfx = [...current.sfx, ...added];
        commit({ ...current, sfx });
        saveSfxOrder(sfx.map((item) => item.id)).catch(() => undefined);
      }
      if (files.length) notify(summarize(added.length, 0, invalid));
    },
    [commit, notify],
  );

  const removeSfx = useCallback(
    (id: string) => {
      const current = ref.current;
      const sfx = current.sfx.filter((item) => item.id !== id);
      player.sfx.forget(id);
      commit({ ...current, sfx });
      deleteSfx(id).catch(() => undefined);
      saveSfxOrder(sfx.map((item) => item.id)).catch(() => undefined);
    },
    [commit],
  );

  const addYouTubeTrack = useCallback(
    async (rawUrl: string, customName?: string): Promise<boolean> => {
      const videoId = extractYouTubeVideoId(rawUrl);
      if (!videoId) {
        notify("Cole um link válido de vídeo do YouTube.", { kind: "error" });
        return false;
      }
      if (ref.current.youtubeTracks.some((item) => item.videoId === videoId)) {
        notify("Este vídeo já está na playlist do YouTube.");
        return false;
      }
      const meta = await fetchYouTubeMetadata(videoId);
      const trimmedCustom = customName?.trim();
      const track: YouTubeTrack = {
        id: crypto.randomUUID(),
        videoId,
        url: canonicalYouTubeUrl(videoId),
        name: trimmedCustom || meta.title || `YouTube (${videoId})`,
        author: meta.author,
      };
      const current = ref.current;
      if (current.youtubeTracks.some((item) => item.videoId === videoId)) {
        notify("Este vídeo já está na playlist do YouTube.");
        return false;
      }
      const youtubeTracks = [...current.youtubeTracks, track];
      commit({ ...current, youtubeTracks });
      persistYouTube(youtubeTracks);
      notify(`"${track.name}" adicionado à playlist do YouTube.`);
      return true;
    },
    [commit, notify, persistYouTube],
  );

  const restoreYouTubeTrack = useCallback(
    (track: YouTubeTrack, index: number) => {
      const current = ref.current;
      if (current.youtubeTracks.some((item) => item.id === track.id)) return;
      const youtubeTracks = [...current.youtubeTracks];
      youtubeTracks.splice(Math.min(index, youtubeTracks.length), 0, track);
      commit({ ...current, youtubeTracks });
      persistYouTube(youtubeTracks);
    },
    [commit, persistYouTube],
  );

  const removeYouTubeTrack = useCallback(
    (id: string) => {
      const current = ref.current;
      const index = current.youtubeTracks.findIndex((item) => item.id === id);
      if (index < 0) return;
      const removed = current.youtubeTracks[index];
      player.stopIfCurrent(id);
      const youtubeTracks = current.youtubeTracks.filter((item) => item.id !== id);
      commit({ ...current, youtubeTracks });
      persistYouTube(youtubeTracks);
      notify(`"${removed.name}" removido da playlist do YouTube.`, {
        durationMs: UNDO_MS,
        action: { label: "Desfazer", run: () => restoreYouTubeTrack(removed, index) },
      });
    },
    [commit, notify, persistYouTube, restoreYouTubeTrack],
  );

  const moveYouTubeTrack = useCallback(
    (id: string, delta: number) => {
      const current = ref.current;
      const ids = moveBy(
        current.youtubeTracks.map((item) => item.id),
        id,
        delta,
      );
      const byId = new Map(current.youtubeTracks.map((item) => [item.id, item]));
      const youtubeTracks = ids.flatMap((trackId) => byId.get(trackId) ?? []);
      commit({ ...current, youtubeTracks });
      persistYouTube(youtubeTracks);
    },
    [commit, persistYouTube],
  );

  const previewYouTubeOrder = useCallback(
    (ids: string[]) => {
      const current = ref.current;
      const byId = new Map(current.youtubeTracks.map((item) => [item.id, item]));
      const youtubeTracks = ids.flatMap((trackId) => byId.get(trackId) ?? []);
      commit({ ...current, youtubeTracks });
    },
    [commit],
  );

  const commitYouTubeOrder = useCallback(
    () => persistYouTube(ref.current.youtubeTracks),
    [persistYouTube],
  );

  const renameYouTubeTrack = useCallback(
    (id: string, name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const current = ref.current;
      const youtubeTracks = current.youtubeTracks.map((item) =>
        item.id === id ? { ...item, name: trimmed } : item,
      );
      commit({ ...current, youtubeTracks });
      persistYouTube(youtubeTracks);
    },
    [commit, persistYouTube],
  );

  const setYouTubeDuration = useCallback(
    (id: string, duration: number) => {
      const rounded = Math.round(duration);
      const current = ref.current;
      const target = current.youtubeTracks.find((item) => item.id === id);
      if (!target || (target.duration && Math.abs(target.duration - rounded) < 2)) return;
      const youtubeTracks = current.youtubeTracks.map((item) =>
        item.id === id ? { ...item, duration: rounded } : item,
      );
      commit({ ...current, youtubeTracks });
      persistYouTube(youtubeTracks);
    },
    [commit, persistYouTube],
  );

  const exportBackup = useCallback(async () => {
    const current = ref.current;
    try {
      const blob = await buildBackup({
        tracks: current.tracks,
        scenes: current.scenes,
        sfx: current.sfx,
        youtubeTracks: current.youtubeTracks,
        settings: settingsFromSnapshot(player.getSnapshot(), current.activeSceneId),
      });
      downloadBlob(blob, `trilha-tribunal-${new Date().toISOString().slice(0, 10)}.zip`);
    } catch {
      notify("Não foi possível gerar o backup.", { kind: "error" });
    }
  }, [notify]);

  const importBackup = useCallback(
    async (file: File) => {
      try {
        const backup = await parseBackup(file);
        player.stopAll();
        await replaceAll(backup, backup.settings);
        const activeSceneId =
          backup.scenes.find((scene) => scene.id === backup.settings.activeSceneId)?.id ??
          backup.scenes[0].id;
        commit({
          ready: true,
          tracks: backup.tracks,
          scenes: backup.scenes,
          sfx: backup.sfx,
          youtubeTracks: backup.youtubeTracks,
          activeSceneId,
        });
        player.applySettings(backup.settings);
        const ytPart = backup.youtubeTracks.length
          ? ` e ${backup.youtubeTracks.length} do YouTube`
          : "";
        notify(
          `Backup restaurado: ${backup.tracks.length} músicas, ${backup.sfx.length} efeitos${ytPart}.`,
        );
      } catch (error) {
        notify(error instanceof Error ? error.message : "Não foi possível importar o backup.", {
          kind: "error",
        });
      }
    },
    [commit, notify],
  );

  return {
    ready: state.ready,
    scenes: state.scenes,
    sfx: state.sfx,
    youtubeTracks: state.youtubeTracks,
    activeSceneId: state.activeSceneId,
    sceneTracks,
    libraryById,
    youtubeById,
    addFiles,
    removeFromScene,
    previewOrder,
    commitOrder,
    moveTrack,
    sortByName,
    shuffleSceneOrder,
    selectScene,
    addScene,
    renameScene,
    deleteScene,
    setTrackGain,
    addSfx,
    removeSfx,
    addYouTubeTrack,
    removeYouTubeTrack,
    moveYouTubeTrack,
    previewYouTubeOrder,
    commitYouTubeOrder,
    renameYouTubeTrack,
    setYouTubeDuration,
    exportBackup,
    importBackup,
  };
}
