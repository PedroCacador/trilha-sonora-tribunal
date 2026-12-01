import { TRANSITIONS } from "../playlistLogic";
import { player } from "../player";
import type { PlayerSnapshot } from "../player";
import type { LoopMode } from "../types";
import { DownloadIcon, UploadIcon } from "./icons";

type Props = {
  snap: PlayerSnapshot;
  onExport: () => void;
  onImport: (file: File) => void;
};

const LOOPS: [LoopMode, string][] = [
  ["off", "Desligado"],
  ["playlist", "Playlist"],
  ["track", "Faixa"],
];

export function Settings({ snap, onExport, onImport }: Props) {
  const hint = TRANSITIONS.find((item) => item.id === snap.transition)?.hint;

  return (
    <section className="card settings" aria-labelledby="settings-title">
      <h2 id="settings-title">Ajustes</h2>

      <div className="row">
        <span className="label" id="loop-label">
          Loop
        </span>
        <div className="seg" role="group" aria-labelledby="loop-label">
          {LOOPS.map(([mode, label]) => (
            <button
              key={mode}
              className={snap.loop === mode ? "on" : ""}
              aria-pressed={snap.loop === mode}
              onClick={() => player.setLoop(mode)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="row">
        <span className="label" id="shuffle-label">
          Ordem
        </span>
        <div className="seg" role="group" aria-labelledby="shuffle-label">
          <button
            className={!snap.shuffle ? "on" : ""}
            aria-pressed={!snap.shuffle}
            onClick={() => player.setShuffle(false)}
          >
            Sequencial
          </button>
          <button
            className={snap.shuffle ? "on" : ""}
            aria-pressed={snap.shuffle}
            onClick={() => player.setShuffle(true)}
          >
            Aleatória
          </button>
        </div>
      </div>

      <div className="row">
        <span className="label" id="transition-label">
          Transição
        </span>
        <div className="seg" role="group" aria-labelledby="transition-label">
          {TRANSITIONS.map((item) => (
            <button
              key={item.id}
              className={snap.transition === item.id ? "on" : ""}
              aria-pressed={snap.transition === item.id}
              title={item.hint}
              onClick={() => player.setTransition(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>
      <p className="hint">{hint}</p>

      <label className="slider">
        <span>Duração da transição: {snap.fadeMs / 1000}s</span>
        <input
          type="range"
          min={0}
          max={10}
          step={0.5}
          value={snap.fadeMs / 1000}
          style={{ ["--pct" as string]: `${snap.fadeMs / 100}%` }}
          onChange={(event) => player.setFadeMs(Number(event.target.value) * 1000)}
        />
      </label>
      <label className="slider">
        <span>Fade ao pausar/retomar: {snap.pauseFadeMs / 1000}s</span>
        <input
          type="range"
          min={0}
          max={5}
          step={0.5}
          value={snap.pauseFadeMs / 1000}
          style={{ ["--pct" as string]: `${snap.pauseFadeMs / 50}%` }}
          onChange={(event) => player.setPauseFadeMs(Number(event.target.value) * 1000)}
        />
      </label>
      <label className="slider">
        <span>Volume: {Math.round(snap.volume * 100)}%</span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={snap.volume}
          style={{ ["--pct" as string]: `${snap.volume * 100}%` }}
          onChange={(event) => player.setVolume(Number(event.target.value))}
        />
      </label>
      <label className="slider">
        <span>Volume dos efeitos: {Math.round(snap.sfxVolume * 100)}%</span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={snap.sfxVolume}
          style={{ ["--pct" as string]: `${snap.sfxVolume * 100}%` }}
          onChange={(event) => player.setSfxVolume(Number(event.target.value))}
        />
      </label>

      <h3 className="subhead">Backup</h3>
      <p className="hint backup-hint">
        Exporta músicas, efeitos, cenas e ajustes em um arquivo ZIP. Importar substitui tudo o que
        está salvo hoje.
      </p>
      <div className="backup">
        <button onClick={onExport}>
          <DownloadIcon size={16} /> Exportar backup
        </button>
        <label className="btn">
          <UploadIcon size={16} /> Importar backup
          <input
            type="file"
            accept=".zip,application/zip"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (
                file &&
                window.confirm(
                  "Importar o backup vai substituir toda a biblioteca atual. Continuar?",
                )
              ) {
                onImport(file);
              }
            }}
          />
        </label>
      </div>

      <p className="hint shortcuts">
        Atalhos: <kbd>Espaço</kbd> tocar/pausar · <kbd>←</kbd> <kbd>→</kbd> faixa anterior/próxima ·{" "}
        <kbd>↑</kbd> <kbd>↓</kbd> volume · <kbd>1</kbd>–<kbd>9</kbd> efeitos · <kbd>Esc</kbd> para
        os efeitos
      </p>
    </section>
  );
}
