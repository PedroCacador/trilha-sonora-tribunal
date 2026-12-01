import { useEffect, useRef } from "react";
import { player } from "../player";
import type { ActiveSource } from "../player";

type Props = {
  playing: boolean;
  source: ActiveSource | null;
};

const BAR_COUNT = 44;

export function SoundWave({ playing, source }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const smoothedRef = useRef<Float32Array>(new Float32Array(BAR_COUNT));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const smoothed = smoothedRef.current;
    let rafId = 0;
    let bins: Uint8Array<ArrayBuffer> | null = null;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(1, Math.round(rect.width * dpr));
      const height = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
    };

    const draw = (now: number) => {
      resize();
      const width = canvas.width;
      const height = canvas.height;
      const midY = height / 2;
      ctx.clearRect(0, 0, width, height);

      const analyser = source !== "youtube" ? player.getAnalyser() : null;
      if (analyser && playing) {
        if (!bins || bins.length !== analyser.frequencyBinCount) {
          bins = new Uint8Array(analyser.frequencyBinCount);
        }
        analyser.getByteFrequencyData(bins);
      }

      const ytLevel = source === "youtube" && playing ? player.getYouTubeLevel() : 0;
      const t = now * 0.004;

      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0, "#f0d77a");
      grad.addColorStop(0.5, "#c9a227");
      grad.addColorStop(1, "#f0d77a");

      const step = width / BAR_COUNT;
      const barWidth = Math.max(2, step * 0.56);
      const radius = barWidth / 2;
      const maxBarHeight = height * 0.88;
      const minBarHeight = Math.max(3, height * 0.06);

      ctx.fillStyle = grad;

      for (let i = 0; i < BAR_COUNT; i++) {
        let target = 0;

        if (playing) {
          if (source === "youtube") {
            const center = 1 - Math.abs((i / (BAR_COUNT - 1)) * 2 - 1);
            const wave =
              0.42 +
              0.28 * Math.sin(t * 2.1 + i * 0.55) +
              0.2 * Math.sin(t * 3.7 - i * 0.32) +
              0.1 * Math.cos(t * 5.3 + i * 0.9);
            target = Math.max(0, Math.min(1, wave * (0.45 + 0.55 * center) * ytLevel));
          } else if (bins) {
            const mirrorIdx = Math.abs(i - (BAR_COUNT - 1) / 2) / ((BAR_COUNT - 1) / 2);
            const binIndex = Math.min(
              bins.length - 1,
              Math.floor(Math.pow(mirrorIdx, 1.25) * (bins.length * 0.78)),
            );
            target = bins[binIndex] / 255;
          }
        }

        const prev = smoothed[i];
        const next = target > prev ? prev + (target - prev) * 0.45 : prev + (target - prev) * 0.16;
        smoothed[i] = next < 0.004 ? 0 : next;

        const barH = minBarHeight + smoothed[i] * (maxBarHeight - minBarHeight);
        const x = i * step + (step - barWidth) / 2;
        const y = midY - barH / 2;

        ctx.globalAlpha = playing ? 0.35 + smoothed[i] * 0.65 : 0.25;
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barH, radius);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [playing, source]);

  return (
    <div className="soundwave" aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  );
}
