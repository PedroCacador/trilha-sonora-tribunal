import { describe, expect, it } from "vitest";
import { crc32, createZip, readZip } from "./zip";

async function bytesOf(blob: Blob) {
  return new Uint8Array(await blob.arrayBuffer());
}

describe("zip", () => {
  it("crc32 bate com o valor de referência", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });

  it("grava e lê de volta nomes UTF-8 e conteúdo binário idênticos", async () => {
    const binary = new Uint8Array([0, 1, 2, 250, 251, 252, 253, 254, 255]);
    const zip = await createZip([
      { name: "manifest.json", blob: new Blob(['{"ok":true}']) },
      { name: "audio/Abertura é ação.mp3", blob: new Blob([binary]) },
      { name: "vazio.txt", blob: new Blob([]) },
    ]);

    const entries = await readZip(zip);
    expect(entries.map((entry) => entry.name)).toEqual([
      "manifest.json",
      "audio/Abertura é ação.mp3",
      "vazio.txt",
    ]);
    expect(await entries[0].blob.text()).toBe('{"ok":true}');
    expect(await bytesOf(entries[1].blob)).toEqual(binary);
    expect(entries[2].blob.size).toBe(0);
  });

  it("recusa arquivos que não são ZIP", async () => {
    await expect(readZip(new Blob(["isto não é um zip"]))).rejects.toThrow("ZIP inválido");
  });
});
