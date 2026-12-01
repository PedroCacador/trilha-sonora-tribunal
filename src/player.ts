import { getContext } from "./audioContext";
import {
  curveFrom,
  nextTrackId,
  prevTrackId,
  reconcileOrder,
  shuffleOrder,
  transitionCurves,
} from "./playlistLogic";
import { SfxBoard } from "./sfx";
import type { LoopMode, Settings, Track, Transition, YouTubeTrack } from "./types";
import { YouTubeEngine } from "./youtubePlayer";

export type ActiveSource = "local" | "youtube";

type Slot = {
  el: HTMLAudioElement;
  url: string | null;
  trackId: string | null;
  fade: GainNode | null;
  trim: GainNode | null;
};

export type PlayerSnapshot = {
  activeSource: ActiveSource | null;
  currentId: string | null;
  queuedId: string | null;
  playing: boolean;
  loading: boolean;
  loop: LoopMode;
  shuffle: boolean;
  transition: Transition;
  fadeMs: number;
  pauseFadeMs: number;
  volume: number;
  sfxVolume: number;
};

const PRELOAD_SECONDS = 15;
const GAP_MS = 1000;
const RESTORE_MS = 300;
const RESTART_THRESHOLD_SECONDS = 3;

function makeSlot(): Slot {
  return { el: new Audio(), url: null, trackId: null, fade: null, trim: null };
}

class Player {
  readonly sfx = new SfxBoard();
  onError: (message: string) => void = () => { };
  onYouTubeDuration: (id: string, duration: number) => void = () => { };

  private slots: [Slot, Slot] = [makeSlot(), makeSlot()];
  private engine: { ctx: AudioContext; master: GainNode; analyser: AnalyserNode } | null = null;
  private yt = new YouTubeEngine();
  private active = 0;
  private token = 0;
  private timeouts = new Set<number>();
  private isFading = false;
  private pausing = false;

  private localById = new Map<string, Track>();
  private localListOrder: string[] = [];
  private localOrder: string[] = [];

  private youtubeById = new Map<string, YouTubeTrack>();
  private youtubeListOrder: string[] = [];
  private youtubeOrder: string[] = [];

  private activeSource: ActiveSource | null = null;
  private currentId: string | null = null;
  private queuedId: string | null = null;
  private loop: LoopMode = "off";
  private shuffleOn = false;
  private transition: Transition = "linear";
  private fadeMs = 3000;
  private pauseFadeMs = 1500;
  private volume = 1;
  private sfxVolume = 1;

  private listeners = new Set<() => void>();
  private snap: PlayerSnapshot;

  constructor() {
    this.slots.forEach((slot, index) => {
      slot.el.addEventListener("timeupdate", () => this.handleTime(index));
      slot.el.addEventListener("ended", () => this.handleEnded(index));
      slot.el.addEventListener("play", () => this.handleStateEvent(index));
      slot.el.addEventListener("pause", () => this.handleStateEvent(index));
      slot.el.addEventListener("error", () => {
        if (this.activeSource !== "youtube" && index === this.active && slot.trackId !== null) {
          this.onError("Não foi possível reproduzir esta faixa.");
        }
      });
    });

    this.yt.onState = () => {
      if (this.activeSource === "youtube") this.emit();
    };
    this.yt.onDuration = (duration) => {
      if (this.activeSource === "youtube" && this.currentId) {
        this.onYouTubeDuration(this.currentId, duration);
      }
    };
    this.yt.onError = (message) => {
      if (this.activeSource === "youtube") {
        this.onError(message);
        this.emit();
      }
    };
    this.yt.onEnded = () => {
      if (this.activeSource !== "youtube") return;
      const nextId = nextTrackId(this.youtubeOrder, this.currentId, this.loop, true);
      if (nextId) void this.playYouTube(nextId);
      else this.emit();
    };

    this.snap = this.buildSnapshot();
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = () => this.snap;

  getAnalyser(): AnalyserNode | null {
    return this.engine?.analyser ?? null;
  }

  getYouTubeLevel(): number {
    return this.activeSource === "youtube" ? this.yt.effectiveLevel : 0;
  }

  get playing(): boolean {
    if (this.activeSource === "youtube") {
      return this.currentId !== null && this.yt.playing;
    }
    return (
      this.currentId !== null && this.cur.trackId !== null && !this.cur.el.paused && !this.pausing
    );
  }

  get loading(): boolean {
    return this.activeSource === "youtube" && this.yt.loading;
  }

  get currentTime(): number {
    if (this.activeSource === "youtube") return this.yt.currentTime;
    return this.currentId !== null && this.cur.trackId !== null ? this.cur.el.currentTime : 0;
  }

  get duration(): number {
    if (this.activeSource === "youtube") return this.yt.duration;
    const value = this.cur.el.duration;
    return this.currentId !== null && Number.isFinite(value) ? value : 0;
  }

  seek(seconds: number) {
    if (this.currentId === null) return;
    if (this.activeSource === "youtube") {
      this.yt.seek(seconds);
      return;
    }
    if (this.cur.trackId === null) return;
    this.cur.el.currentTime = seconds;
  }

  private get cur(): Slot {
    return this.slots[this.active];
  }

  private get other(): Slot {
    return this.slots[1 - this.active];
  }

  private activeOrder(): string[] {
    return this.activeSource === "youtube" ? this.youtubeOrder : this.localOrder;
  }

  private buildSnapshot(): PlayerSnapshot {
    return {
      activeSource: this.activeSource,
      currentId: this.currentId,
      queuedId: this.queuedId,
      playing: this.playing,
      loading: this.loading,
      loop: this.loop,
      shuffle: this.shuffleOn,
      transition: this.transition,
      fadeMs: this.fadeMs,
      pauseFadeMs: this.pauseFadeMs,
      volume: this.volume,
      sfxVolume: this.sfxVolume,
    };
  }

  private emit() {
    this.snap = this.buildSnapshot();
    this.listeners.forEach((listener) => listener());
  }

  private handleStateEvent(index: number) {
    if (this.activeSource !== "youtube" && index === this.active) this.emit();
  }

  private get eng(): { ctx: AudioContext; master: GainNode; analyser: AnalyserNode } {
    if (!this.engine) {
      const ctx = getContext();
      const master = ctx.createGain();
      master.gain.value = this.volume;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.78;
      master.connect(analyser);
      analyser.connect(ctx.destination);
      for (const slot of this.slots) {
        const source = ctx.createMediaElementSource(slot.el);
        const fade = ctx.createGain();
        const trim = ctx.createGain();
        source.connect(fade);
        fade.connect(trim);
        trim.connect(master);
        slot.fade = fade;
        slot.trim = trim;
      }
      this.engine = { ctx, master, analyser };
    }
    return this.engine;
  }

  private nodesOf(slot: Slot): { fade: GainNode; trim: GainNode } {
    void this.eng;
    if (!slot.fade || !slot.trim) throw new Error("Motor de áudio não inicializado.");
    return { fade: slot.fade, trim: slot.trim };
  }

  private hold(param: AudioParam, value: number) {
    const now = this.eng.ctx.currentTime;
    param.cancelScheduledValues(now);
    param.setValueAtTime(value, now);
  }

  private freeze(param: AudioParam): number {
    const value = param.value;
    this.hold(param, value);
    return value;
  }

  private ramp(param: AudioParam, values: Float32Array, ms: number) {
    const now = this.eng.ctx.currentTime;
    param.cancelScheduledValues(now);
    param.setValueAtTime(values[0], now);
    param.setValueCurveAtTime(values, now, Math.max(ms / 1000, 0.01));
  }

  private later(ms: number, fn: () => void | Promise<void>) {
    const id = window.setTimeout(() => {
      this.timeouts.delete(id);
      void fn();
    }, ms);
    this.timeouts.add(id);
  }

  private clearTimeouts() {
    this.timeouts.forEach((id) => window.clearTimeout(id));
    this.timeouts.clear();
  }

  private release(slot: Slot) {
    slot.trackId = null;
    slot.el.pause();
    if (slot.url) URL.revokeObjectURL(slot.url);
    slot.url = null;
    slot.el.removeAttribute("src");
    slot.el.load();
  }

  private load(slot: Slot, track: Track, fadeStart: number) {
    const { fade, trim } = this.nodesOf(slot);
    if (!(slot.trackId === track.id && slot.url)) {
      this.release(slot);
      slot.url = URL.createObjectURL(track.blob);
      slot.trackId = track.id;
      slot.el.src = slot.url;
    }
    slot.el.preload = "auto";
    slot.el.currentTime = 0;
    this.hold(fade.gain, fadeStart);
    trim.gain.value = track.gain;
  }

  private cancel() {
    this.token++;
    this.clearTimeouts();
    this.pausing = false;
    if (this.isFading) {
      this.isFading = false;
      this.release(this.other);
    }
  }

  private preloadNext() {
    if (this.activeSource !== "local") return;
    const id = nextTrackId(this.localOrder, this.currentId, this.loop, true);
    const track = id ? this.localById.get(id) : undefined;
    if (!track || this.other.trackId === track.id) return;
    this.load(this.other, track, 0);
  }

  private async startDirect(track: Track, token: number, fail: () => void) {
    const incoming = this.other;
    const outgoing = this.cur;
    this.load(incoming, track, 1);
    try {
      await incoming.el.play();
    } catch {
      fail();
      return;
    }
    if (token !== this.token) return;
    this.release(outgoing);
    this.active = 1 - this.active;
    this.emit();
  }

  private async fadeInDirect(track: Track, ms: number, token: number, fail: () => void) {
    const incoming = this.other;
    const outgoing = this.cur;
    this.load(incoming, track, 0);
    try {
      await incoming.el.play();
    } catch {
      fail();
      return;
    }
    if (token !== this.token) return;
    this.release(outgoing);
    this.active = 1 - this.active;
    const duration = incoming.el.duration;
    const fadeMs = Math.max(1, Math.min(ms, Number.isFinite(duration) ? duration * 500 : Infinity));
    this.ramp(this.nodesOf(incoming).fade.gain, curveFrom(0, 1), fadeMs);
    this.later(fadeMs, () => {
      this.isFading = false;
      this.emit();
    });
    this.emit();
  }

  private async overlap(
    track: Track,
    mode: Transition,
    token: number,
    outgoing: Slot,
    incoming: Slot,
    fail: () => void,
  ) {
    this.load(incoming, track, 0);
    try {
      await incoming.el.play();
    } catch {
      fail();
      return;
    }
    if (token !== this.token) return;

    const duration = incoming.el.duration;
    const ms = Math.max(
      1,
      Math.min(this.fadeMs, Number.isFinite(duration) ? duration * 500 : Infinity),
    );
    const outFade = this.nodesOf(outgoing).fade.gain;
    const inFade = this.nodesOf(incoming).fade.gain;
    const [outCurve, inCurve] = transitionCurves(mode, this.freeze(outFade));
    this.ramp(outFade, outCurve, ms);
    this.ramp(inFade, inCurve, ms);
    this.active = 1 - this.active;
    this.later(ms, () => {
      this.isFading = false;
      this.release(outgoing);
      this.emit();
    });
    this.emit();
  }

  private sequential(
    track: Track,
    mode: Transition,
    token: number,
    outgoing: Slot,
    incoming: Slot,
    fail: () => void,
  ) {
    const half = this.fadeMs / 2;
    const gap = mode === "gap" ? GAP_MS : 0;
    const outFade = this.nodesOf(outgoing).fade.gain;
    this.ramp(outFade, curveFrom(this.freeze(outFade), 0), half);
    this.emit();

    this.later(half + gap, async () => {
      if (token !== this.token) return;
      this.load(incoming, track, 0);
      try {
        await incoming.el.play();
      } catch {
        fail();
        return;
      }
      if (token !== this.token) return;
      this.release(outgoing);
      this.active = 1 - this.active;
      this.ramp(this.nodesOf(incoming).fade.gain, curveFrom(0, 1), half);
      this.later(half, () => {
        this.isFading = false;
        this.emit();
      });
      this.emit();
    });
  }

  async crossfadeTo(track: Track, mode: Transition = this.transition): Promise < void> {
      void this.eng.ctx.resume();
      const wasYouTube = this.activeSource === "youtube" && this.yt.playing;
      this.cancel();
      const token = this.token;
      const outgoing = this.cur;
      const incoming = this.other;
      const previousId = this.currentId;
      const previousSource = this.activeSource;
      const hasLocalCurrent =
        !wasYouTube && previousId !== null && outgoing.trackId !== null && !outgoing.el.paused;
      const smooth = (hasLocalCurrent || wasYouTube) && mode !== "cut" && this.fadeMs > 0;

      this.activeSource = "local";
      this.currentId = track.id;
      this.queuedId = null;
      this.isFading = smooth;

      const fail = () => {
        if (token !== this.token) return;
        this.isFading = false;
        this.currentId = previousId;
        this.activeSource = previousSource;
        if (hasLocalCurrent) {
          const { fade } = this.nodesOf(this.cur);
          this.ramp(fade.gain, curveFrom(fade.gain.value, 1), RESTORE_MS);
        }
        this.release(incoming);
        this.onError("Não foi possível reproduzir esta faixa.");
        this.emit();
      };

      if(wasYouTube) {
        if (!smooth) {
          this.yt.stopImmediate();
          await this.startDirect(track, token, fail);
        } else if (mode === "sequential" || mode === "gap") {
          const half = this.fadeMs / 2;
          const gap = mode === "gap" ? GAP_MS : 0;
          this.yt.fadeOutAndStop(half);
          this.emit();
          this.later(half + gap, async () => {
            if (token !== this.token) return;
            await this.fadeInDirect(track, half, token, fail);
          });
        } else {
          this.yt.fadeOutAndStop(this.fadeMs);
          await this.fadeInDirect(track, this.fadeMs, token, fail);
        }
        return;
      }

    this.yt.stopImmediate();

      if(!smooth) {
        await this.startDirect(track, token, fail);
      } else if(mode === "sequential" || mode === "gap") {
      this.sequential(track, mode, token, outgoing, incoming, fail);
    } else {
      await this.overlap(track, mode, token, outgoing, incoming, fail);
    }
  }

  async playYouTube(id: string): Promise<void> {
    const ytTrack = this.youtubeById.get(id);
    if (!ytTrack) return;

    const outgoing = this.cur;
    const wasLocal =
      this.activeSource !== "youtube" &&
      this.currentId !== null &&
      outgoing.trackId !== null &&
      !outgoing.el.paused;
    const wasYouTube = this.activeSource === "youtube" && this.yt.playing;
    const mode = this.transition;
    const smooth = (wasLocal || wasYouTube) && mode !== "cut" && this.fadeMs > 0;

    this.cancel();
    const token = this.token;
    this.activeSource = "youtube";
    this.currentId = ytTrack.id;
    this.queuedId = null;
    this.isFading = smooth;
    this.emit();

    if (wasLocal) {
      if (!smooth) {
        this.release(outgoing);
        this.release(this.other);
        await this.yt.play(ytTrack.videoId, 0);
      } else if (mode === "sequential" || mode === "gap") {
        const half = this.fadeMs / 2;
        const gap = mode === "gap" ? GAP_MS : 0;
        const outFade = this.nodesOf(outgoing).fade.gain;
        this.ramp(outFade, curveFrom(this.freeze(outFade), 0), half);
        this.later(half, () => {
          this.release(outgoing);
          this.release(this.other);
        });
        this.later(half + gap, async () => {
          if (token !== this.token) return;
          this.isFading = false;
          await this.yt.play(ytTrack.videoId, half);
        });
      } else {
        const outFade = this.nodesOf(outgoing).fade.gain;
        this.ramp(outFade, curveFrom(this.freeze(outFade), 0), this.fadeMs);
        this.later(this.fadeMs, () => {
          this.isFading = false;
          this.release(outgoing);
          this.release(this.other);
          this.emit();
        });
        await this.yt.play(ytTrack.videoId, this.fadeMs);
      }
      return;
    }

    this.release(outgoing);
    this.release(this.other);

    if (wasYouTube && smooth) {
      const half = Math.min(this.fadeMs / 2, 1200);
      const gap = mode === "gap" ? GAP_MS : 0;
      this.yt.fadeOutAndStop(half);
      this.later(half + gap, async () => {
        if (token !== this.token) return;
        this.isFading = false;
        await this.yt.play(ytTrack.videoId, half);
      });
    } else {
      this.isFading = false;
      await this.yt.play(ytTrack.videoId, 0);
    }
  }

  private handleTime(index: number) {
    if (this.activeSource === "youtube" || index !== this.active || this.pausing) return;
    const el = this.slots[index].el;
    if (this.currentId === null || el.paused || !Number.isFinite(el.duration)) return;
    const remaining = el.duration - el.currentTime;
    if (!this.isFading && remaining <= PRELOAD_SECONDS) this.preloadNext();
    if (this.isFading || this.transition === "cut" || this.fadeMs <= 0) return;
    const lead = Math.min(this.fadeMs, (el.duration * 1000) / 2) / 1000;
    if (remaining <= lead) {
      const nextId = nextTrackId(this.activeOrder(), this.currentId, this.loop, true);
      if (nextId && this.activeSource) this.playBySource(nextId, this.activeSource);
    }
  }

  private handleEnded(index: number) {
    if (this.activeSource === "youtube" || index !== this.active || this.isFading) return;
    const nextId = nextTrackId(this.activeOrder(), this.currentId, this.loop, true);
    if (nextId && this.activeSource) this.playBySource(nextId, this.activeSource);
    else this.emit();
  }

  private playBySource(id: string | null, source: ActiveSource) {
    if (!id) return;
    if (source === "youtube") {
      void this.playYouTube(id);
      return;
    }
    const track = this.localById.get(id);
    if (track) void this.crossfadeTo(track);
  }

  playTrack(id: string) {
    this.playBySource(id, "local");
  }

  pause(fade = true) {
    if (this.currentId === null) return;
    if (this.activeSource === "youtube") {
      this.cancel();
      this.yt.pause(fade ? this.pauseFadeMs : 0);
      this.emit();
      return;
    }
    const slot = this.cur;
    if (slot.trackId === null || slot.el.paused) return;
    this.cancel();
    const { fade: gain } = this.nodesOf(slot);
    if (fade && this.pauseFadeMs > 0) {
      this.pausing = true;
      this.ramp(gain.gain, curveFrom(this.freeze(gain.gain), 0), this.pauseFadeMs);
      this.later(this.pauseFadeMs, () => {
        slot.el.pause();
        this.hold(gain.gain, 1);
        this.pausing = false;
        this.emit();
      });
    } else {
      slot.el.pause();
      this.hold(gain.gain, 1);
    }
    this.emit();
  }

  resume(fade = true) {
    if (this.currentId === null) return;
    if (this.activeSource === "youtube") {
      this.cancel();
      this.yt.resume(fade ? this.pauseFadeMs : 0);
      this.emit();
      return;
    }
    const slot = this.cur;
    if (slot.trackId === null) return;
    void this.eng.ctx.resume();
    this.cancel();
    const { fade: gain } = this.nodesOf(slot);
    const startLevel = slot.el.paused ? 0 : this.freeze(gain.gain);
    const useFade = fade && this.pauseFadeMs > 0;
    if (useFade) {
      this.ramp(gain.gain, curveFrom(startLevel, 1), this.pauseFadeMs);
    } else {
      this.hold(gain.gain, 1);
    }
    slot.el.play().catch(() => this.onError("Não foi possível retomar a reprodução."));
    this.emit();
  }

  toggle() {
    if (this.currentId === null) {
      const localId = this.queuedId ?? this.localOrder[0] ?? null;
      if (localId) {
        void this.eng.ctx.resume();
        this.playBySource(localId, "local");
        return;
      }
      if (this.youtubeOrder[0]) {
        void this.playYouTube(this.youtubeOrder[0]);
      }
      return;
    }
    if (this.playing) this.pause(true);
    else this.resume(true);
  }

  next() {
    if (!this.activeSource) return;
    const id = nextTrackId(this.activeOrder(), this.currentId, this.loop, false);
    this.playBySource(id, this.activeSource);
  }

  prev() {
    if (!this.activeSource) return;
    if (this.currentId !== null && this.currentTime > RESTART_THRESHOLD_SECONDS) {
      this.seek(0);
      return;
    }
    const id = prevTrackId(this.activeOrder(), this.currentId);
    this.playBySource(id, this.activeSource);
  }

  setTracks(tracks: Track[]) {
    this.localById = new Map(tracks.map((track) => [track.id, track]));
    this.localListOrder = tracks.map((track) => track.id);
    this.rebuildOrders(false);
    this.syncCurrentGain();
    this.emit();
  }

  setYouTubeTracks(tracks: YouTubeTrack[]) {
    this.youtubeById = new Map(tracks.map((track) => [track.id, track]));
    this.youtubeListOrder = tracks.map((track) => track.id);
    this.rebuildOrders(false);
    if (
      this.activeSource === "youtube" &&
      this.currentId &&
      !this.youtubeById.has(this.currentId)
    ) {
      this.stopAll();
      return;
    }
    this.emit();
  }

  private syncCurrentGain() {
    if (this.activeSource === "youtube") return;
    const slot = this.cur;
    if (!slot.trackId || !slot.trim || !this.engine) return;
    const current = this.localById.get(slot.trackId);
    if (current) {
      slot.trim.gain.setTargetAtTime(current.gain, this.engine.ctx.currentTime, 0.03);
    }
  }

  private rebuildList(currentOrder: string[], listOrder: string[], reshuffle: boolean): string[] {
    if (!this.shuffleOn) return [...listOrder];
    if (reshuffle) return shuffleOrder(listOrder, this.currentId ?? this.queuedId);
    return reconcileOrder(currentOrder, listOrder);
  }

  private rebuildOrders(reshuffle: boolean) {
    this.localOrder = this.rebuildList(this.localOrder, this.localListOrder, reshuffle);
    this.youtubeOrder = this.rebuildList(this.youtubeOrder, this.youtubeListOrder, reshuffle);
  }

  setLoop(loop: LoopMode) {
    this.loop = loop;
    this.emit();
  }

  setShuffle(on: boolean) {
    this.shuffleOn = on;
    this.rebuildOrders(true);
    this.emit();
  }

  setTransition(transition: Transition) {
    this.transition = transition;
    this.emit();
  }

  setFadeMs(ms: number) {
    this.fadeMs = ms;
    this.emit();
  }

  setPauseFadeMs(ms: number) {
    this.pauseFadeMs = ms;
    this.emit();
  }

  setVolume(value: number) {
    this.volume = value;
    this.yt.setMasterVolume(value);
    if (this.engine)
      this.engine.master.gain.setTargetAtTime(value, this.engine.ctx.currentTime, 0.02);
    this.emit();
  }

  setSfxVolume(value: number) {
    this.sfxVolume = value;
    this.sfx.setVolume(value);
    this.emit();
  }

  applySettings(settings: Settings) {
    this.loop = settings.loop;
    this.transition = settings.transition;
    this.fadeMs = settings.fadeMs;
    this.pauseFadeMs = settings.pauseFadeMs;
    this.volume = settings.volume;
    this.sfxVolume = settings.sfxVolume;
    this.shuffleOn = settings.shuffle;
    this.queuedId = this.currentId === null ? settings.lastTrackId : null;
    this.sfx.setVolume(settings.sfxVolume);
    this.yt.setMasterVolume(settings.volume);
    if (this.engine)
      this.engine.master.gain.setTargetAtTime(settings.volume, this.engine.ctx.currentTime, 0.02);
    this.rebuildOrders(true);
    this.emit();
  }

  stopIfCurrent(id: string) {
    if (this.queuedId === id) this.queuedId = null;
    if (this.other.trackId === id && !this.isFading) this.release(this.other);
    if (this.currentId !== id) {
      this.emit();
      return;
    }
    this.token++;
    this.clearTimeouts();
    this.isFading = false;
    this.pausing = false;
    this.release(this.cur);
    this.release(this.other);
    this.yt.stopImmediate();
    this.currentId = null;
    this.activeSource = null;
    this.emit();
  }

  stopAll() {
    this.token++;
    this.clearTimeouts();
    this.isFading = false;
    this.pausing = false;
    this.release(this.cur);
    this.release(this.other);
    this.yt.stopImmediate();
    this.currentId = null;
    this.queuedId = null;
    this.activeSource = null;
    this.sfx.stopAll();
    this.emit();
  }
}

export const player = new Player();
