import { describe, expect, it } from "vitest";
import {
  curveFrom,
  formatTime,
  gains,
  moveBy,
  nextTrackId,
  prevTrackId,
  reconcileOrder,
  shuffleOrder,
  transitionCurves,
} from "./playlistLogic";
import type { Transition } from "./types";

const MODES: Transition[] = ["linear", "equal", "smooth", "swell", "quick"];

function seeded(values: number[]) {
  let i = 0;
  return () => values[i++ % values.length];
}

describe("gains", () => {
  it.each(MODES)("%s começa com a atual no máximo e termina com a próxima no máximo", (mode) => {
    const [startOut, startIn] = gains(mode, 0);
    const [endOut, endIn] = gains(mode, 1);
    expect(startOut).toBeCloseTo(1);
    expect(startIn).toBeCloseTo(0);
    expect(endOut).toBeCloseTo(0);
    expect(endIn).toBeCloseTo(1);
  });

  it("potência constante mantém a soma dos quadrados em 1", () => {
    for (const t of [0.1, 0.25, 0.5, 0.75, 0.9]) {
      const [out, incoming] = gains("equal", t);
      expect(out ** 2 + incoming ** 2).toBeCloseTo(1);
    }
  });
});

describe("curvas", () => {
  it("curveFrom vai do início ao fim com o número de pontos pedido", () => {
    const curve = curveFrom(0.5, 0, (t) => t, 5);
    expect(Array.from(curve)).toEqual([0.5, 0.375, 0.25, 0.125, 0]);
  });

  it("transitionCurves respeita o volume inicial da faixa que sai", () => {
    const [out, incoming] = transitionCurves("linear", 0.4, 3);
    expect(out[0]).toBeCloseTo(0.4);
    expect(out[2]).toBeCloseTo(0);
    expect(incoming[0]).toBeCloseTo(0);
    expect(incoming[2]).toBeCloseTo(1);
  });
});

describe("nextTrackId", () => {
  const order = ["a", "b", "c"];

  it("avança para a próxima faixa", () => {
    expect(nextTrackId(order, "a", "off", true)).toBe("b");
  });

  it("no fim, termina com loop desligado e recomeça com loop de playlist", () => {
    expect(nextTrackId(order, "c", "off", true)).toBeNull();
    expect(nextTrackId(order, "c", "playlist", true)).toBe("a");
  });

  it("pular manualmente no fim volta ao início mesmo sem loop", () => {
    expect(nextTrackId(order, "c", "off", false)).toBe("a");
  });

  it("loop de faixa repete só no avanço automático", () => {
    expect(nextTrackId(order, "b", "track", true)).toBe("b");
    expect(nextTrackId(order, "b", "track", false)).toBe("c");
  });

  it("sem faixa atual ou fora da lista, começa pela primeira", () => {
    expect(nextTrackId(order, null, "off", false)).toBe("a");
    expect(nextTrackId(order, "x", "off", true)).toBe("a");
  });

  it("lista vazia não tem próxima", () => {
    expect(nextTrackId([], null, "playlist", true)).toBeNull();
  });
});

describe("prevTrackId", () => {
  it("volta uma faixa e dá a volta no começo", () => {
    expect(prevTrackId(["a", "b", "c"], "c")).toBe("b");
    expect(prevTrackId(["a", "b", "c"], "a")).toBe("c");
    expect(prevTrackId([], "a")).toBeNull();
  });
});

describe("ordem aleatória", () => {
  const ids = ["a", "b", "c", "d", "e"];

  it("shuffleOrder mantém todos os itens e coloca a atual na frente", () => {
    const result = shuffleOrder(ids, "c", seeded([0.1, 0.9, 0.4, 0.7]));
    expect(result[0]).toBe("c");
    expect([...result].sort()).toEqual(ids);
  });

  it("reconcileOrder preserva a ordem sorteada, remove sumidos e acrescenta novos", () => {
    const result = reconcileOrder(["c", "a", "x", "b"], ["a", "b", "c", "d"], seeded([0.5]));
    expect(result.slice(0, 3)).toEqual(["c", "a", "b"]);
    expect(result).toContain("d");
    expect(result).not.toContain("x");
    expect(result).toHaveLength(4);
  });
});

describe("moveBy e formatTime", () => {
  it("move para cima e para baixo sem sair dos limites", () => {
    expect(moveBy(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
    expect(moveBy(["a", "b", "c"], "b", 1)).toEqual(["a", "c", "b"]);
    expect(moveBy(["a", "b", "c"], "a", -1)).toEqual(["a", "b", "c"]);
    expect(moveBy(["a", "b", "c"], "z", 1)).toEqual(["a", "b", "c"]);
  });

  it("formata minutos e segundos", () => {
    expect(formatTime(0)).toBe("0:00");
    expect(formatTime(65.9)).toBe("1:05");
    expect(formatTime(Number.NaN)).toBe("0:00");
    expect(formatTime(-3)).toBe("0:00");
  });
});
