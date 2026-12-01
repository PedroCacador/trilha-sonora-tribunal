export type Id3Tags = { title?: string; artist?: string };

const MAX_TAG_BYTES = 2 * 1024 * 1024;

function synchsafe(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] & 0x7f) << 21) |
    ((bytes[offset + 1] & 0x7f) << 14) |
    ((bytes[offset + 2] & 0x7f) << 7) |
    (bytes[offset + 3] & 0x7f)
  );
}

function uint32(bytes: Uint8Array, offset: number): number {
  return (
    bytes[offset] * 0x1000000 +
    ((bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3])
  );
}

function ascii(bytes: Uint8Array): string {
  return String.fromCharCode(...bytes);
}

function decodeText(data: Uint8Array): string {
  if (!data.length) return "";
  const encoding = data[0];
  const body = data.subarray(1);
  let decoded: string;
  if (encoding === 1) {
    const littleEndian = body[0] === 0xff && body[1] === 0xfe;
    const bigEndian = body[0] === 0xfe && body[1] === 0xff;
    const start = littleEndian || bigEndian ? 2 : 0;
    decoded = new TextDecoder(bigEndian ? "utf-16be" : "utf-16le").decode(body.subarray(start));
  } else if (encoding === 2) {
    decoded = new TextDecoder("utf-16be").decode(body);
  } else if (encoding === 3) {
    decoded = new TextDecoder("utf-8").decode(body);
  } else {
    decoded = new TextDecoder("iso-8859-1").decode(body);
  }
  return decoded.split("\0")[0].trim();
}

export function parseId3(bytes: Uint8Array): Id3Tags {
  if (bytes.length < 10 || ascii(bytes.subarray(0, 3)) !== "ID3") return {};
  const major = bytes[3];
  if (major < 2 || major > 4) return {};
  const flags = bytes[5];
  const end = Math.min(bytes.length, 10 + synchsafe(bytes, 6));
  let position = 10;
  if (major >= 3 && flags & 0x40) {
    position += major === 4 ? synchsafe(bytes, position) : uint32(bytes, position) + 4;
  }
  const idLength = major === 2 ? 3 : 4;
  const headerLength = major === 2 ? 6 : 10;
  const tags: Id3Tags = {};
  while (position + headerLength <= end) {
    const id = ascii(bytes.subarray(position, position + idLength));
    if (!/^[A-Z0-9]+$/.test(id)) break;
    const size =
      major === 2
        ? (bytes[position + 3] << 16) | (bytes[position + 4] << 8) | bytes[position + 5]
        : major === 4
          ? synchsafe(bytes, position + 4)
          : uint32(bytes, position + 4);
    const start = position + headerLength;
    if (size <= 0 || start + size > end) break;
    const value = decodeText(bytes.subarray(start, start + size));
    if ((id === "TIT2" || id === "TT2") && value) tags.title = value;
    if ((id === "TPE1" || id === "TP1") && value) tags.artist = value;
    position = start + size;
  }
  return tags;
}

export async function readId3(blob: Blob): Promise<Id3Tags> {
  try {
    const head = new Uint8Array(await blob.slice(0, 10).arrayBuffer());
    if (head.length < 10 || ascii(head.subarray(0, 3)) !== "ID3") return {};
    const size = Math.min(10 + synchsafe(head, 6), MAX_TAG_BYTES);
    return parseId3(new Uint8Array(await blob.slice(0, size).arrayBuffer()));
  } catch {
    return {};
  }
}
