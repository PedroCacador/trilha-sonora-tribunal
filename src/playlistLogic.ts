import type { LoopMode, Transition } from "./types";

export const TRANSITIONS: { id: Transition; label: string; hint: string }[] = [
  { id: "linear", label: "Crossfade", hint: "Uma sobe enquanto a outra desce (linear)" },
  { id: "equal", label: "Suave", hint: "Crossfade de potência constante, sem 'buraco' de volume" },
  { id: "smooth", label: "Curva S", hint: "Começa e termina devagar, com o meio mais rápido" },
  {
    id: "swell",
    label: "Crescendo",
    hint: "A atual some rápido e a próxima cresce lentamente até o fim",
  },
  {
    id: "quick",
    label: "Rápido-lento",
    hint: "A próxima entra quase de imediato e a atual se despede devagar",
  },
  {
    id: "sequential",
    label: "Fade out → in",
    hint: "A atual some por completo, depois a próxima entra",
  },
  {
    id: "gap",
    label: "Respiro",
    hint: "Fade out, 1 s de silêncio e então a próxima entra com fade in",
  },
  { id: "cut", label: "Corte seco", hint: "Troca imediata, sem fade" },
];

export const CURVE_POINTS = 128;

export function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/** Ganhos [saindo, entrando] para o instante t (0 a 1) da transição. */
export function gains(mode: Transition, t: number): [number, number] {
  switch (mode) {
    case "equal":
      return [Math.cos((t * Math.PI) / 2), Math.sin((t * Math.PI) / 2)];
    case "smooth": {
      const s = t * t * (3 - 2 * t);
      return [1 - s, s];
    }
    case "swell":
      return [Math.pow(1 - t, 3), t * t];
    case "quick":
      return [1 - t * t, 1 - Math.pow(1 - t, 3)];
    default:
      return [1 - t, t];
  }
}

export function curveFrom(
  from: number,
  to: number,
  shape: (t: number) => number = (t) => t,
  points = CURVE_POINTS,
): Float32Array {
  const values = new Float32Array(points);
  for (let i = 0; i < points; i++) {
    values[i] = from + (to - from) * shape(i / (points - 1));
  }
  return values;
}

export function transitionCurves(
  mode: Transition,
  startOut: number,
  points = CURVE_POINTS,
): [Float32Array, Float32Array] {
  const out = new Float32Array(points);
  const incoming = new Float32Array(points);
  for (let i = 0; i < points; i++) {
    const [gainOut, gainIn] = gains(mode, i / (points - 1));
    out[i] = clamp01(startOut * gainOut);
    incoming[i] = clamp01(gainIn);
  }
  return [out, incoming];
}

export function nextTrackId(
  order: string[],
  currentId: string | null,
  loop: LoopMode,
  auto: boolean,
): string | null {
  if (!order.length) return null;
  const index = currentId === null ? -1 : order.indexOf(currentId);
  if (auto && loop === "track" && index >= 0) return order[index];
  if (index < 0) return order[0];
  if (index + 1 < order.length) return order[index + 1];
  if (!auto || loop === "playlist") return order[0];
  return null;
}

export function prevTrackId(order: string[], currentId: string | null): string | null {
  if (!order.length) return null;
  const index = currentId === null ? -1 : order.indexOf(currentId);
  if (index <= 0) return order[order.length - 1];
  return order[index - 1];
}

export function shuffled<T>(items: T[], random: () => number = Math.random): T[] {
  const list = [...items];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/** Nova ordem aleatória, com a faixa atual (se existir) na frente. */
export function shuffleOrder(
  ids: string[],
  currentId: string | null,
  random: () => number = Math.random,
): string[] {
  const rest = shuffled(
    ids.filter((id) => id !== currentId),
    random,
  );
  return currentId !== null && ids.includes(currentId) ? [currentId, ...rest] : rest;
}

/** Mantém a ordem aleatória já sorteada, tira o que saiu e acrescenta o que entrou. */
export function reconcileOrder(
  previous: string[],
  ids: string[],
  random: () => number = Math.random,
): string[] {
  const valid = new Set(ids);
  const kept = previous.filter((id, index) => valid.has(id) && previous.indexOf(id) === index);
  const keptSet = new Set(kept);
  const missing = shuffled(
    ids.filter((id) => !keptSet.has(id)),
    random,
  );
  return [...kept, ...missing];
}

export function moveBy(ids: string[], id: string, delta: number): string[] {
  const from = ids.indexOf(id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= ids.length) return ids;
  const list = [...ids];
  const [item] = list.splice(from, 1);
  list.splice(to, 0, item);
  return list;
}

export function formatTime(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const minutes = Math.floor(safe / 60);
  const rest = Math.floor(safe % 60);
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}
