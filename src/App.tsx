import { useCallback, useEffect } from "react";
import { NowPlaying } from "./components/NowPlaying";
import { Playlist } from "./components/Playlist";
import { Scenes } from "./components/Scenes";
import { Settings } from "./components/Settings";
import { Soundboard } from "./components/Soundboard";
import { Toasts } from "./components/Toasts";
import { YouTubePlaylist } from "./components/YouTubePlaylist";
import { useHotkeys } from "./hooks/useHotkeys";
import { useLibrary } from "./hooks/useLibrary";
import { useMediaSession } from "./hooks/useMediaSession";
import { usePlayerState } from "./hooks/usePlayerState";
import { useToasts } from "./hooks/useToasts";
import { clamp01 } from "./playlistLogic";
import { player } from "./player";
import { settingsFromSnapshot } from "./settings";
import { saveSettings } from "./storage";
import type { Sfx } from "./types";

export default function App() {
  const snap = usePlayerState();
  const { toasts, notify, dismiss } = useToasts();
  const library = useLibrary(notify);
  const { ready, activeSceneId, sfx, setYouTubeDuration } = library;

  useEffect(() => {
    player.onError = (message) => notify(message, { kind: "error" });
    player.onYouTubeDuration = setYouTubeDuration;
    return () => {
      player.onError = () => { };
      player.onYouTubeDuration = () => { };
    };
  }, [notify, setYouTubeDuration]);

  useEffect(() => {
    if (!ready) return;
    const id = window.setTimeout(() => {
      saveSettings(settingsFromSnapshot(snap, activeSceneId)).catch(() => undefined);
    }, 400);
    return () => window.clearTimeout(id);
  }, [snap, ready, activeSceneId]);

  const playEffect = useCallback(
    (effect: Sfx) => {
      player.sfx.play(effect).catch(() => {
        notify(`Não foi possível tocar o efeito "${effect.name}".`, { kind: "error" });
      });
    },
    [notify],
  );

  useHotkeys({
    toggle: () => player.toggle(),
    next: () => player.next(),
    prev: () => player.prev(),
    volumeDelta: (delta) => player.setVolume(clamp01(player.getSnapshot().volume + delta)),
    playSfx: (index) => {
      const effect = sfx[index];
      if (effect) playEffect(effect);
    },
    stopSfx: () => player.sfx.stopAll(),
  });

  const shownId = snap.currentId ?? snap.queuedId;
  const isYouTube = snap.activeSource === "youtube";
  const track = !isYouTube && shownId ? library.libraryById.get(shownId) : undefined;
  const youtubeTrack =
    isYouTube && snap.currentId ? library.youtubeById.get(snap.currentId) : undefined;

  const sessionTitle = snap.currentId
    ? isYouTube
      ? (youtubeTrack?.name ?? null)
      : (track?.name ?? null)
    : null;
  const sessionArtist = isYouTube ? youtubeTrack?.author : track?.artist;
  useMediaSession(sessionTitle, sessionArtist, snap.playing);

  return (
    <main className="app">
      <header className="header">
        <img
          className="logo"
          src="/logo.png"
          width={260}
          height={260}
          alt="O Tribunal dos Miseráveis"
          onError={(event) => (event.currentTarget.style.display = "none")}
        />
        <h1>Trilha Sonora do Tribunal</h1>
        <div className="divider" />
      </header>

      <NowPlaying
        track={track}
        youtubeTrack={youtubeTrack}
        queued={snap.currentId === null && snap.queuedId !== null}
        snap={snap}
        onGain={library.setTrackGain}
      />

      <Scenes
        scenes={library.scenes}
        activeId={library.activeSceneId}
        onSelect={library.selectScene}
        onAdd={library.addScene}
        onRename={library.renameScene}
        onDelete={library.deleteScene}
      />

      <div className="playlists-grid">
        <Playlist
          tracks={library.sceneTracks}
          snap={snap}
          onPlay={(id) => player.playTrack(id)}
          onRemove={library.removeFromScene}
          onMove={library.moveTrack}
          onPreview={library.previewOrder}
          onCommit={library.commitOrder}
          onSort={library.sortByName}
          onShuffleOrder={library.shuffleSceneOrder}
          onAdd={library.addFiles}
        />

        <YouTubePlaylist
          tracks={library.youtubeTracks}
          snap={snap}
          onPlay={(id) => void player.playYouTube(id)}
          onAdd={library.addYouTubeTrack}
          onRemove={library.removeYouTubeTrack}
          onMove={library.moveYouTubeTrack}
          onPreview={library.previewYouTubeOrder}
          onCommit={library.commitYouTubeOrder}
          onRename={library.renameYouTubeTrack}
        />
      </div>

      <Soundboard
        sfx={library.sfx}
        onPlay={playEffect}
        onStop={() => player.sfx.stopAll()}
        onAdd={library.addSfx}
        onRemove={library.removeSfx}
      />

      <Settings snap={snap} onExport={library.exportBackup} onImport={library.importBackup} />

      <Toasts toasts={toasts} onDismiss={dismiss} />
    </main>
  );
}
