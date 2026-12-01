import type { Sfx } from "../types";
import { CloseIcon, PlusIcon, StopIcon } from "./icons";

type Props = {
  sfx: Sfx[];
  onPlay: (sfx: Sfx) => void;
  onStop: () => void;
  onAdd: (files: File[]) => void;
  onRemove: (id: string) => void;
};

export function Soundboard({ sfx, onPlay, onStop, onAdd, onRemove }: Props) {
  return (
    <section className="card" aria-labelledby="sfx-title">
      <div className="list-head">
        <h2 id="sfx-title">Efeitos sonoros</h2>
        <div className="head-actions">
          <button onClick={onStop} disabled={!sfx.length}>
            <StopIcon size={14} /> Parar efeitos
          </button>
          <label className="btn">
            <PlusIcon size={16} /> Adicionar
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
      </div>
      <div className="sfx-grid">
        {sfx.map((item, index) => (
          <div className="sfx" key={item.id}>
            <button className="sfx-play" onClick={() => onPlay(item)}>
              {index < 9 && <kbd>{index + 1}</kbd>}
              <span>{item.name}</span>
            </button>
            <button
              className="icon x"
              aria-label={`Remover o efeito ${item.name}`}
              onClick={() => {
                if (window.confirm(`Remover o efeito "${item.name}"?`)) onRemove(item.id);
              }}
            >
              <CloseIcon size={14} />
            </button>
          </div>
        ))}
        {!sfx.length && (
          <p className="hint-empty">
            Adicione sons curtos (martelo, sino, aplausos) para disparar por cima da trilha.
          </p>
        )}
      </div>
    </section>
  );
}
