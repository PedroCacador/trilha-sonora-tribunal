import type { Scene } from "../types";
import { PlusIcon } from "./icons";

type Props = {
  scenes: Scene[];
  activeId: string;
  onSelect: (id: string) => void;
  onAdd: (name: string) => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
};

export function Scenes({ scenes, activeId, onSelect, onAdd, onRename, onDelete }: Props) {
  const active = scenes.find((scene) => scene.id === activeId);

  return (
    <section className="card" aria-labelledby="scenes-title">
      <div className="list-head">
        <h2 id="scenes-title">Cenas</h2>
        <button
          onClick={() => {
            const name = window.prompt("Nome da nova cena:");
            if (name) onAdd(name);
          }}
        >
          <PlusIcon size={16} /> Nova cena
        </button>
      </div>
      <div className="seg" role="group" aria-label="Cenas">
        {scenes.map((scene) => (
          <button
            key={scene.id}
            className={scene.id === activeId ? "on" : ""}
            aria-pressed={scene.id === activeId}
            onClick={() => onSelect(scene.id)}
          >
            {scene.name} <small>({scene.trackIds.length})</small>
          </button>
        ))}
      </div>
      {active && (
        <div className="scene-actions">
          <button
            onClick={() => {
              const name = window.prompt("Novo nome da cena:", active.name);
              if (name) onRename(active.id, name);
            }}
          >
            Renomear
          </button>
          <button
            disabled={scenes.length <= 1}
            onClick={() => {
              if (
                window.confirm(
                  `Excluir a cena "${active.name}"? As músicas só dela serão removidas.`,
                )
              ) {
                onDelete(active.id);
              }
            }}
          >
            Excluir cena
          </button>
        </div>
      )}
    </section>
  );
}
