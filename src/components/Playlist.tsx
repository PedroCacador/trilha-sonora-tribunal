import { useState } from "react";
import { formatTime } from "../playlistLogic";
import type { PlayerSnapshot } from "../player";
import type { Track } from "../types";
import { CloseIcon, DownIcon, GripIcon, PauseIcon, PlayIcon, PlusIcon, UpIcon } from "./icons";

type Props = {
  tracks: Track[];
  snap: PlayerSnapshot;
  onPlay: (id: string) => void;
  onRemove: (id: string) => void;
  onMove: (id: string, delta: number) => void;
  onPreview: (ids: string[]) => void;
  onCommit: () => void;
  onSort: (descending: boolean) => void;
  onShuffleOrder: () => void;
  onAdd: (files: File[]) => void;
};

export function Playlist({
  tracks,
  snap,
  onPlay,
  onRemove,
  onMove,
  onPreview,
  onCommit,
  onSort,
  onShuffleOrder,
  onAdd,
}: Props) {
  const [dragId, setDragId] = useState<string | null>(null);

  return (
    <section className="card" aria-labelledby="playlist-title">
      <div className="list-head">
        <h2 id="playlist-title">Playlist</h2>
        <label className="btn">
          <PlusIcon size={16} /> Adicionar músicas
          <input
            type="file"
            multiple
            accept=".mp3,.wav,.ogg,.m4a,.aac,.flac,audio/*"
            hidden
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = "";
              if (files.length) onAdd(files);
            }}
          />
        </label>
      </div>

      <div className="sortbar">
        <span className="label">Ordenar</span>
        <button onClick={() => onSort(false)}>A → Z</button>
        <button onClick={() => onSort(true)}>Z → A</button>
        <button onClick={onShuffleOrder}>Embaralhar ordem</button>
      </div>

      <ul className="tracklist">
        {tracks.map((track, index) => {
          const isCurrent = track.id === snap.currentId && snap.activeSource === "local";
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
                  {track.artist && <small> — {track.artist}</small>}
                </span>
                <span className="dur">{track.duration ? formatTime(track.duration) : ""}</span>
              </button>
              <button
                className="icon"
                aria-label={`Mover ${track.name} para cima`}
                disabled={index === 0}
                onClick={() => onMove(track.id, -1)}
              >
                <UpIcon />
              </button>
              <button
                className="icon"
                aria-label={`Mover ${track.name} para baixo`}
                disabled={index === tracks.length - 1}
                onClick={() => onMove(track.id, 1)}
              >
                <DownIcon />
              </button>
              <button
                className="icon x"
                aria-label={`Remover ${track.name} da cena`}
                onClick={() => onRemove(track.id)}
              >
                <CloseIcon />
              </button>
            </li>
          );
        })}
        {!tracks.length && <li className="empty">Nenhuma música nesta cena ainda.</li>}
      </ul>
    </section>
  );
}
