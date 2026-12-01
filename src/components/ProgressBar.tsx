import { useEffect, useState } from "react";
import { formatTime } from "../playlistLogic";
import { player } from "../player";

export function ProgressBar() {
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [seeking, setSeeking] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (!seeking) setTime(player.currentTime);
      setDuration(player.duration);
    }, 250);
    return () => window.clearInterval(id);
  }, [seeking]);

  const commitSeek = (value: number) => {
    player.seek(value);
    setSeeking(false);
  };

  return (
    <div className="seek">
      <span>{formatTime(time)}</span>
      <input
        type="range"
        aria-label="Posição da faixa"
        min={0}
        max={duration || 1}
        step={0.1}
        value={Math.min(time, duration || 1)}
        disabled={!duration}
        style={{ ["--pct" as string]: `${duration ? (time / duration) * 100 : 0}%` }}
        onPointerDown={() => setSeeking(true)}
        onChange={(event) => {
          const value = Number(event.target.value);
          setTime(value);
          if (!seeking) player.seek(value);
        }}
        onPointerUp={(event) => commitSeek(Number(event.currentTarget.value))}
        onPointerCancel={(event) => commitSeek(Number(event.currentTarget.value))}
      />
      <span>{formatTime(duration)}</span>
    </div>
  );
}
