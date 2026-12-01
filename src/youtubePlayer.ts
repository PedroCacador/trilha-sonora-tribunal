import { clamp01 } from "./playlistLogic";

type YTPlayerInstance = {
  loadVideoById(videoId: string): void;
  playVideo(): void;
  pauseVideo(): void;
  stopVideo(): void;
  seekTo(seconds: number, allowSeekAhead?: boolean): void;
  setVolume(volume: number): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  destroy(): void;
};

type YTNamespace = {
  Player: new (
    element: HTMLElement,
    options: {
      width?: string | number;
      height?: string | number;
      videoId?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: () => void;
        onStateChange?: (event: { data: number }) => void;
        onError?: (event: { data: number }) => void;
      };
    },
  ) => YTPlayerInstance;
};

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const YT_STATE_ENDED = 0;
const YT_STATE_PLAYING = 1;
const YT_STATE_PAUSED = 2;
const YT_STATE_BUFFERING = 3;

let apiPromise: Promise<YTNamespace> | null = null;

function loadYouTubeApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (apiPromise) return apiPromise;

  apiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevReady?.();
      if (window.YT?.Player) resolve(window.YT);
      else reject(new Error("API do YouTube indisponível."));
    };

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]',
    );
    if (!existing) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = () => {
        apiPromise = null;
        reject(new Error("Não foi possível carregar o player do YouTube. Verifique sua conexão."));
      };
      document.head.appendChild(script);
    }
  });

  return apiPromise;
}

function errorMessage(code: number): string {
  switch (code) {
    case 2:
      return "Link do YouTube inválido.";
    case 5:
      return "O navegador não conseguiu reproduzir este vídeo do YouTube.";
    case 100:
      return "Vídeo não encontrado ou privado no YouTube.";
    case 101:
    case 150:
      return "O criador bloqueou a reprodução deste vídeo fora do YouTube.";
    default:
      return "Não foi possível reproduzir este áudio do YouTube.";
  }
}

export class YouTubeEngine {
  onState: (playing: boolean, loading: boolean) => void = () => {};
  onEnded: () => void = () => {};
  onDuration: (duration: number) => void = () => {};
  onError: (message: string) => void = () => {};

  private yt: YTPlayerInstance | null = null;
  private host: HTMLDivElement | null = null;
  private initPromise: Promise<YTPlayerInstance> | null = null;
  private loadedVideoId: string | null = null;
  private token = 0;
  private fadeFrame = 0;
  private masterVolume = 1;
  private currentLevel = 0;
  private pendingFadeInMs = 0;
  private isPlaying = false;
  private isLoading = false;

  get playing(): boolean {
    return this.isPlaying;
  }

  get loading(): boolean {
    return this.isLoading;
  }

  get effectiveLevel(): number {
    return this.isPlaying ? this.currentLevel : 0;
  }

  get currentTime(): number {
    if (!this.yt || !this.loadedVideoId) return 0;
    try {
      const value = this.yt.getCurrentTime();
      return Number.isFinite(value) ? value : 0;
    } catch {
      return 0;
    }
  }

  get duration(): number {
    if (!this.yt || !this.loadedVideoId) return 0;
    try {
      const value = this.yt.getDuration();
      return Number.isFinite(value) && value > 0 ? value : 0;
    } catch {
      return 0;
    }
  }

  private cancelFade() {
    if (this.fadeFrame) {
      cancelAnimationFrame(this.fadeFrame);
      this.fadeFrame = 0;
    }
  }

  private applyLevel(level: number) {
    this.currentLevel = clamp01(level);
    try {
      this.yt?.setVolume(Math.round(this.currentLevel * 100));
    } catch {
      /* ignore */
    }
  }

  private rampLevel(from: number, to: number, ms: number, onDone?: () => void) {
    this.cancelFade();
    if (!this.yt || ms <= 0) {
      this.applyLevel(to);
      onDone?.();
      return;
    }
    const start = performance.now();
    this.applyLevel(from);
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      this.applyLevel(from + (to - from) * t);
      if (t < 1) {
        this.fadeFrame = requestAnimationFrame(step);
      } else {
        this.fadeFrame = 0;
        onDone?.();
      }
    };
    this.fadeFrame = requestAnimationFrame(step);
  }

  private ensurePlayer(initialVideoId: string): Promise<YTPlayerInstance> {
    if (this.yt) return Promise.resolve(this.yt);
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      const YT = await loadYouTubeApi();
      if (!this.host) {
        const container = document.createElement("div");
        container.setAttribute("aria-hidden", "true");
        container.style.position = "fixed";
        container.style.left = "-9999px";
        container.style.top = "0";
        container.style.width = "200px";
        container.style.height = "200px";
        container.style.opacity = "0";
        container.style.pointerEvents = "none";
        container.style.overflow = "hidden";
        const target = document.createElement("div");
        container.appendChild(target);
        document.body.appendChild(container);
        this.host = container;
      }

      const mount = this.host.firstElementChild as HTMLElement;

      return await new Promise<YTPlayerInstance>((resolve) => {
        const instance = new YT.Player(mount, {
          width: 200,
          height: 200,
          videoId: initialVideoId,
          playerVars: {
            autoplay: 1,
            controls: 0,
            disablekb: 1,
            fs: 0,
            modestbranding: 1,
            playsinline: 1,
            rel: 0,
            origin: window.location.origin,
          },
          events: {
            onReady: () => {
              this.yt = instance;
              this.loadedVideoId = initialVideoId;
              this.applyLevel(this.pendingFadeInMs > 0 ? 0 : this.masterVolume);
              resolve(instance);
            },
            onStateChange: (event) => this.handleStateChange(event.data),
            onError: (event) => {
              this.isLoading = false;
              this.isPlaying = false;
              this.onState(false, false);
              this.onError(errorMessage(event.data));
            },
          },
        });
      });
    })().catch((error: unknown) => {
      this.initPromise = null;
      throw error;
    });

    return this.initPromise;
  }

  private handleStateChange(state: number) {
    if (state === YT_STATE_PLAYING) {
      this.isLoading = false;
      this.isPlaying = true;
      if (this.pendingFadeInMs > 0) {
        const ms = this.pendingFadeInMs;
        this.pendingFadeInMs = 0;
        this.rampLevel(0, this.masterVolume, ms);
      } else if (!this.fadeFrame) {
        this.applyLevel(this.masterVolume);
      }
      const dur = this.duration;
      if (dur > 0) this.onDuration(dur);
      this.onState(true, false);
    } else if (state === YT_STATE_BUFFERING) {
      this.isLoading = true;
      this.onState(this.isPlaying, true);
    } else if (state === YT_STATE_PAUSED) {
      this.isLoading = false;
      this.isPlaying = false;
      this.onState(false, false);
    } else if (state === YT_STATE_ENDED) {
      this.isLoading = false;
      this.isPlaying = false;
      this.onState(false, false);
      this.onEnded();
    }
  }

  async play(videoId: string, fadeInMs: number): Promise<void> {
    const token = ++this.token;
    this.cancelFade();
    this.pendingFadeInMs = fadeInMs;
    this.isLoading = true;
    this.onState(false, true);

    try {
      const yt = await this.ensurePlayer(videoId);
      if (token !== this.token) return;
      this.applyLevel(fadeInMs > 0 ? 0 : this.masterVolume);
      if (this.loadedVideoId === videoId) {
        yt.seekTo(0, true);
        yt.playVideo();
      } else {
        this.loadedVideoId = videoId;
        yt.loadVideoById(videoId);
      }
    } catch (error) {
      if (token !== this.token) return;
      this.isLoading = false;
      this.isPlaying = false;
      this.onState(false, false);
      this.onError(
        error instanceof Error ? error.message : "Não foi possível iniciar o player do YouTube.",
      );
    }
  }

  pause(fadeMs: number) {
    if (!this.yt || !this.isPlaying) return;
    this.token++;
    this.pendingFadeInMs = 0;
    if (fadeMs > 0) {
      this.isPlaying = false;
      this.onState(false, false);
      this.rampLevel(this.currentLevel, 0, fadeMs, () => {
        try {
          this.yt?.pauseVideo();
          this.applyLevel(this.masterVolume);
        } catch {
          /* ignore */
        }
      });
    } else {
      this.cancelFade();
      try {
        this.yt.pauseVideo();
        this.applyLevel(this.masterVolume);
      } catch {
        /* ignore */
      }
      this.isPlaying = false;
      this.onState(false, false);
    }
  }

  resume(fadeMs: number) {
    if (!this.yt || !this.loadedVideoId) return;
    this.token++;
    this.cancelFade();
    this.pendingFadeInMs = fadeMs;
    try {
      this.applyLevel(fadeMs > 0 ? 0 : this.masterVolume);
      this.yt.playVideo();
    } catch {
      this.onError("Não foi possível retomar o áudio do YouTube.");
    }
  }

  fadeOutAndStop(fadeMs: number, onDone?: () => void) {
    this.token++;
    this.pendingFadeInMs = 0;
    if (!this.yt || !this.isPlaying || fadeMs <= 0) {
      this.stopImmediate();
      onDone?.();
      return;
    }
    this.isPlaying = false;
    this.isLoading = false;
    this.rampLevel(this.currentLevel, 0, fadeMs, () => {
      try {
        this.yt?.stopVideo();
        this.applyLevel(this.masterVolume);
      } catch {
        /* ignore */
      }
      this.loadedVideoId = null;
      onDone?.();
    });
  }

  stopImmediate() {
    this.token++;
    this.cancelFade();
    this.pendingFadeInMs = 0;
    try {
      this.yt?.stopVideo();
    } catch {
      /* ignore */
    }
    this.loadedVideoId = null;
    this.isPlaying = false;
    this.isLoading = false;
    this.currentLevel = 0;
  }

  seek(seconds: number) {
    if (!this.yt || !this.loadedVideoId) return;
    try {
      this.yt.seekTo(seconds, true);
    } catch {
      /* ignore */
    }
  }

  setMasterVolume(volume: number) {
    this.masterVolume = clamp01(volume);
    if (!this.fadeFrame) {
      this.applyLevel(this.masterVolume);
    }
  }
}
