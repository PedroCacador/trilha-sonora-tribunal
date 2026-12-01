import { useState } from "react";
import { formatTime } from "../playlistLogic";
import type { PlayerSnapshot } from "../player";
import type { YouTubeTrack } from "../types";
import {
  CloseIcon,
  DownIcon,
  EditIcon,
  GripIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  UpIcon,
  YouTubeIcon,
} from "./icons";

type Props = {
  tracks: YouTubeTrack[];
  snap: PlayerSnapshot;
  onPlay: (id: string) => void;
  onAdd: (url: string) => Promise<boolean>;
  onRemove: (id: string) => void;
  onMove: (id: string, delta: number) => void;
  onPreview: (ids: string[]) => void;
  onCommit: () => void;
  onRename: (id: string, name: string) => void;
};

export function YouTubePlaylist({
  tracks,
  snap,
  onPlay,
  onAdd,
  onRemove,
  onMove,
  onPreview,
  onCommit,
  onRename,
}: Props) {
  const [url, setUrl] = useState("");
  const [adding, setAdding] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!url.trim() || adding) return;
    setAdding(true);
    try {
      const ok = await onAdd(url);
      if (ok) setUrl("");
    } finally {
      setAdding(false);
    }
  };

  return (
    <section className="card" aria-labelledby="youtube-title">
      <div className="list-head">
        <h2 id="youtube-title" className="yt-heading">
          <YouTubeIcon size={18} /> Playlist do YouTube
        </h2>
      </div>

      <form className="yt-form" onSubmit={(event) => void handleSubmit(event)}>
        <input
          type="url"
          className="yt-input"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          placeholder="Cole o link do vídeo do YouTube..."
          aria-label="Link do vídeo do YouTube"
          disabled={adding}
        />
        <button type="submit" disabled={adding || !url.trim()}>
          <PlusIcon size={16} /> {adding ? "Buscando..." : "Adicionar"}
        </button>
      </form>

      <ul className="tracklist">
        {tracks.map((track, index) => {
          const isCurrent = track.id === snap.currentId && snap.activeSource === "youtube";
          return (
            <li
              key={track.id}
              draggable
              className={`${isCurrent ? "current" : ""} ${track.id === dragId ? "dragging" : ""}`}
              onDragStart={(event) => {
                setDragId(track.id);
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", track.id);
              }}
              onDragOver={(event) => {
                event.preventDefault();
                if (!dragId || dragId === track.id) return;
                const from = tracks.findIndex((item) => item.id === dragId);
                if (from < 0) return;
                const ids = tracks.map((item) => item.id);
                const [moved] = ids.splice(from, 1);
                ids.splice(index, 0, moved);
                onPreview(ids);
              }}
              onDrop={(event) => event.preventDefault()}
              onDragEnd={() => {
                setDragId(null);
                onCommit();
              }}
            >
              <span className="grip" aria-hidden="true">
                <GripIcon />
              </span>
              <button
                type="button"
                className="track-main"
                aria-current={isCurrent ? "true" : undefined}
                onClick={() => onPlay(track.id)}
              >
                <span className="num">
                  {isCurrent ? (
                    snap.playing ? (
                      <PlayIcon size={14} />
                    ) : (
                      <PauseIcon size={14} />
                    )
                  ) : (
                    String(index + 1).padStart(2, "0")
                  )}
                </span>
                <span className="name">
                  {track.name}
                  {track.author && <small> — {track.author}</small>}
                </span>
                <span className="dur">{track.duration ? formatTime(track.duration) : ""}</span>
              </button>
              <button
                type="button"
                className="icon"
                aria-label={`Renomear ${track.name}`}
                onClick={() => {
                  const next = window.prompt("Novo nome do áudio:", track.name);
                  if (next) onRename(track.id, next);
                }}
              >
                <EditIcon size={16} />
              </button>
              <button
                type="button"
                className="icon"
                aria-label={`Mover ${track.name} para cima`}
                disabled={index === 0}
                onClick={() => onMove(track.id, -1)}
              >
                <UpIcon />
              </button>
              <button
                type="button"
                className="icon"
                aria-label={`Mover ${track.name} para baixo`}
                disabled={index === tracks.length - 1}
                onClick={() => onMove(track.id, 1)}
              >
                <DownIcon />
              </button>
              <button
                type="button"
                className="icon x"
                aria-label={`Remover ${track.name} da playlist do YouTube`}
                onClick={() => onRemove(track.id)}
              >
                <CloseIcon />
              </button>
            </li>
          );
        })}
        {!tracks.length && (
          <li className="empty">
            Cole um link de vídeo do YouTube acima para montar sua playlist de áudios.
          </li>
        )}
      </ul>
    </section>
  );
}
