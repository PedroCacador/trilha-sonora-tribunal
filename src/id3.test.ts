import { describe, expect, it } from "vitest";
import { parseId3 } from "./id3";

function synchsafe(value: number) {
  return [(value >> 21) & 0x7f, (value >> 14) & 0x7f, (value >> 7) & 0x7f, value & 0x7f];
}

function frame(id: string, data: number[], major: 3 | 4) {
  const size =
    major === 4
      ? synchsafe(data.length)
      : [
          (data.length >> 24) & 255,
          (data.length >> 16) & 255,
          (data.length >> 8) & 255,
          data.length & 255,
        ];
  return [...Array.from(id, (c) => c.charCodeAt(0)), ...size, 0, 0, ...data];
}

function tag(major: 3 | 4, frames: number[][]) {
  const body = frames.flat();
  return new Uint8Array([0x49, 0x44, 0x33, major, 0, 0, ...synchsafe(body.length), ...body]);
}

const utf8 = (text: string) => [3, ...new TextEncoder().encode(text)];
const latin1 = (text: string) => [0, ...Array.from(text, (c) => c.charCodeAt(0))];
const utf16 = (text: string) => [
  1,
  0xff,
  0xfe,
  ...Array.from(text).flatMap((c) => [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8]),
];

describe("parseId3", () => {
  it("lê título e artista em ID3v2.4 com UTF-8", () => {
    const bytes = tag(4, [
      frame("TIT2", utf8("Veredito Final"), 4),
      frame("TPE1", utf8("Orquestra"), 4),
    ]);
    expect(parseId3(bytes)).toEqual({ title: "Veredito Final", artist: "Orquestra" });
  });

  it("lê ID3v2.3 com Latin-1 e UTF-16", () => {
    const bytes = tag(3, [frame("TIT2", latin1("Ação"), 3), frame("TPE1", utf16("Coro"), 3)]);
    expect(parseId3(bytes)).toEqual({
      title: "Ação",
      artist: "Coro",
    });
  });

  it("ignora quadros que não interessam e dados sem ID3", () => {
    const bytes = tag(4, [frame("TALB", utf8("Álbum"), 4), frame("TIT2", utf8("Só título"), 4)]);
    expect(parseId3(bytes)).toEqual({ title: "Só título" });
    expect(parseId3(new Uint8Array([1, 2, 3]))).toEqual({});
  });

  it("não quebra com tag truncada", () => {
    const bytes = tag(4, [frame("TIT2", utf8("Título longo demais"), 4)]).subarray(0, 20);
    expect(() => parseId3(bytes)).not.toThrow();
  });
});
