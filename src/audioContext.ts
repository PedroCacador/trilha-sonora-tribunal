let context: AudioContext | null = null;

export function getContext(): AudioContext {
  if (!context) context = new AudioContext();
  return context;
}
