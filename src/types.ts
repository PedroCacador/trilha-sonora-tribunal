export type LoopMode = "off" | "playlist" | "track";

export type Transition =
  "linear" | "equal" | "smooth" | "swell" | "quick" | "sequential" | "gap" | "cut";

export type Track = {
  id: string;
  name: string;
  fileName: string;
  artist?: string;
  duration?: number;
  gain: number;
  blob: Blob;
};

export type Scene = {
  id: string;
  name: string;
  trackIds: string[];
};

export type Sfx = {
  id: string;
  name: string;
  gain: number;
  blob: Blob;
};

export type YouTubeTrack = {
  id: string;
  videoId: string;
  url: string;
  name: string;
  author?: string;
  duration?: number;
};

export type Settings = {
  loop: LoopMode;
  transition: Transition;
  fadeMs: number;
  pauseFadeMs: number;
  volume: number;
  shuffle: boolean;
  sfxVolume: number;
  activeSceneId: string | null;
  lastTrackId: string | null;
};
