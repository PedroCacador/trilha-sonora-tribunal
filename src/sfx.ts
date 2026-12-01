import { getContext } from "./audioContext";
import type { Sfx } from "./types";

export class SfxBoard {
  private buffers = new Map<string, AudioBuffer>();
  private active = new Set<AudioBufferSourceNode>();
  private out: GainNode | null = null;
  private volume = 1;

  setVolume(value: number) {
    this.volume = value;
    if (this.out) this.out.gain.setTargetAtTime(value, getContext().currentTime, 0.02);
  }

  private output(): { ctx: AudioContext; out: GainNode } {
    const ctx = getContext();
    if (!this.out) {
      this.out = ctx.createGain();
      this.out.gain.value = this.volume;
      this.out.connect(ctx.destination);
    }
    return { ctx, out: this.out };
  }

  async play(sfx: Sfx): Promise<void> {
    const { ctx, out } = this.output();
    await ctx.resume();
    let buffer = this.buffers.get(sfx.id);
    if (!buffer) {
      buffer = await ctx.decodeAudioData(await sfx.blob.arrayBuffer());
      this.buffers.set(sfx.id, buffer);
    }
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    gain.gain.value = sfx.gain;
    source.connect(gain);
    gain.connect(out);
    source.onended = () => {
      this.active.delete(source);
      gain.disconnect();
    };
    this.active.add(source);
    source.start();
  }

  stopAll() {
    for (const source of this.active) {
      try {
        source.stop();
      } catch {
        /* a fonte já terminou */
      }
    }
    this.active.clear();
  }

  forget(id: string) {
    this.buffers.delete(id);
  }
}
