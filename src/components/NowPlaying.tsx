import { player } from "../player";
import type { PlayerSnapshot } from "../player";
import type { Track, YouTubeTrack } from "../types";
import { NextIcon, PauseIcon, PlayIcon, PrevIcon } from "./icons";
import { ProgressBar } from "./ProgressBar";
import { SoundWave } from "./SoundWave";

type Props = {
  track: Track | undefined;
  youtubeTrack: YouTubeTrack | undefined;
  queued: boolean;
  snap: PlayerSnapshot;
  onGain: (id: string, gain: number) => void;
};

export function NowPlaying({ track, youtubeTrack, queued, snap, onGain }: Props) {
  const isYouTube = snap.activeSource === "youtube" && youtubeTrack !== undefined;

  let title = "Nenhuma faixa tocando";
  let subtitle: string | undefined;

  if (isYouTube) {
    title = youtubeTrack.name;
    subtitle = snap.loading
      ? "Carregando áudio do YouTube..."
      : youtubeTrack.author
        ? `YouTube · ${youtubeTrack.author}`
        : "YouTube";
  } else if (track) {
    title = `${queued ? "Pronta: " : ""}${track.name}`;
    subtitle = track.artist;
  }

  return (
    <section className="now card" aria-label="Tocando agora">
      <div className="now-title" aria-live="polite">
        {title}
      </div>
      {subtitle && <div className="now-artist">{subtitle}</div>}
      <SoundWave playing={snap.playing} source={snap.activeSource} />
      <ProgressBar />
      <div className="controls">
        <button className="round" aria-label="Faixa anterior" onClick={() => player.prev()}>
          <PrevIcon />
        </button>
        <button
          className="round big"
          aria-label={snap.playing ? "Pausar com fade" : "Tocar"}
          onClick={() => player.toggle()}
        >
          {snap.playing ? <PauseIcon size={26} /> : <PlayIcon size={26} />}
        </button>
        <button className="round" aria-label="Próxima faixa" onClick={() => player.next()}>
          <NextIcon />
        </button>
        <button
          className="ghost"
          title="Pausa imediata, sem fade"
          disabled={!snap.playing}
          onClick={() => player.pause(false)}
        >
          Pausar direto
        </button>
      </div>
      {!isYouTube && (
        <label className="slider track-gain">
          <span>Volume desta faixa: {track ? Math.round(track.gain * 100) : 100}%</span>
          <input
            type="range"
            min={0}
            max={1.5}
            step={0.05}
            disabled={!track}
            value={track?.gain ?? 1}
            style={{ ["--pct" as string]: `${((track?.gain ?? 1) / 1.5) * 100}%` }}
            onChange={(event) => track && onGain(track.id, Number(event.target.value))}
          />
        </label>
      )}
    </section>
  );
}
