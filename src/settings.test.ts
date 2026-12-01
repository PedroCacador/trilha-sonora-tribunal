import { describe, expect, it } from "vitest";
import { buildBackup, parseBackup } from "./backup";
import { DEFAULT_SETTINGS, normalizeScenes, normalizeSettings } from "./settings";
import type { Track } from "./types";

describe("normalizeSettings", () => {
  it("usa os padrões quando o valor salvo é inválido", () => {
    expect(normalizeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings("lixo")).toEqual(DEFAULT_SETTINGS);
  });

  it("limita números e descarta enums desconhecidos", () => {
    const settings = normalizeSettings({
      loop: "pingpong",
      transition: "equal",
      fadeMs: 99999,
      pauseFadeMs: -5,
      volume: 3,
      shuffle: "sim",
      activeSceneId: 7,
    });
    expect(settings.loop).toBe("off");
    expect(settings.transition).toBe("equal");
    expect(settings.fadeMs).toBe(10000);
    expect(settings.pauseFadeMs).toBe(0);
    expect(settings.volume).toBe(1);
    expect(settings.shuffle).toBe(false);
    expect(settings.activeSceneId).toBeNull();
  });
});

describe("normalizeScenes", () => {
  it("remove faixas inexistentes e duplicadas e ignora cenas inválidas", () => {
    const scenes = normalizeScenes(
      [
        { id: "s1", name: "Abertura", trackIds: ["a", "b", "a", "fantasma"] },
        { name: "sem id" },
        "texto",
      ],
      new Set(["a", "b"]),
    );
    expect(scenes).toEqual([{ id: "s1", name: "Abertura", trackIds: ["a", "b"] }]);
  });
});

describe("backup", () => {
  it("exporta e importa a biblioteca inteira sem perder dados", async () => {
    const audio = new Uint8Array([9, 8, 7, 6, 5]);
    const track: Track = {
      id: "t1",
      name: "Abertura",
      fileName: "abertura.mp3",
      artist: "Coro",
      duration: 61.5,
      gain: 0.8,
      blob: new Blob([audio]),
    };
    const zip = await buildBackup({
      tracks: [track],
      scenes: [{ id: "s1", name: "Cena 1", trackIds: ["t1"] }],
      sfx: [{ id: "e1", name: "Martelo", gain: 1.2, blob: new Blob([new Uint8Array([1, 2])]) }],
      youtubeTracks: [
        {
          id: "yt1",
          videoId: "dQw4w9WgXcQ",
          url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
          name: "Tema do Júri",
          author: "Canal Oficial",
          duration: 212,
        },
      ],
      settings: { ...DEFAULT_SETTINGS, volume: 0.5, activeSceneId: "s1" },
    });

    const restored = await parseBackup(zip);
    expect(restored.tracks).toHaveLength(1);
    expect(restored.tracks[0]).toMatchObject({
      id: "t1",
      name: "Abertura",
      artist: "Coro",
      duration: 61.5,
      gain: 0.8,
    });
    expect(new Uint8Array(await restored.tracks[0].blob.arrayBuffer())).toEqual(audio);
    expect(restored.scenes).toEqual([{ id: "s1", name: "Cena 1", trackIds: ["t1"] }]);
    expect(restored.sfx[0]).toMatchObject({ id: "e1", name: "Martelo", gain: 1.2 });
    expect(restored.youtubeTracks).toEqual([
      {
        id: "yt1",
        videoId: "dQw4w9WgXcQ",
        url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        name: "Tema do Júri",
        author: "Canal Oficial",
        duration: 212,
      },
    ]);
    expect(restored.settings.volume).toBe(0.5);
    expect(restored.settings.activeSceneId).toBe("s1");
  });

  it("rejeita arquivos sem manifest", async () => {
    const { createZip } = await import("./zip");
    const zip = await createZip([{ name: "qualquer.txt", blob: new Blob(["x"]) }]);
    await expect(parseBackup(zip)).rejects.toThrow("manifest");
  });
});
