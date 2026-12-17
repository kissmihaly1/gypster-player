import { TRACK_COUNT } from './core.js';

const END = 0x06054b50;
const CENTRAL = 0x02014b50;
const ENTRY = 0x04034b50;
const text = new TextDecoder();
const type = 'audio/mp4';

function check(valid) {
  if (!valid) throw new Error('Choose the complete Gypster offline ZIP from Files.');
}

async function view(file, start, end) {
  return new DataView(await file.slice(start, end).arrayBuffer());
}

// Our release pack uses plain ZIP entries, so the app imports one audio slice at a time.
export async function readOfflinePack(file) {
  check(file.size >= 22);
  const endOffset = file.size - 22;
  const footer = await view(file, endOffset, file.size);
  check(footer.getUint32(0, true) === END && footer.getUint32(4, true) === 0 && footer.getUint16(20, true) === 0);
  check(footer.getUint16(8, true) === TRACK_COUNT && footer.getUint16(10, true) === TRACK_COUNT);
  const centralSize = footer.getUint32(12, true);
  const centralOffset = footer.getUint32(16, true);
  check(centralSize <= 128 * TRACK_COUNT && centralOffset + centralSize === endOffset);
  const index = await view(file, centralOffset, endOffset);
  const tracks = new Map();
  let pos = 0;
  for (let i = 0; i < TRACK_COUNT; i += 1) {
    check(pos + 46 <= centralSize && index.getUint32(pos, true) === CENTRAL);
    check(index.getUint16(pos + 8, true) === 0 && index.getUint16(pos + 10, true) === 0);
    const bytes = index.getUint32(pos + 24, true);
    const size = index.getUint16(pos + 28, true);
    const next = pos + 46 + size + index.getUint16(pos + 30, true) + index.getUint16(pos + 32, true);
    check(next <= centralSize && bytes >= 16 && bytes === index.getUint32(pos + 20, true));
    const name = text.decode(new Uint8Array(index.buffer, pos + 46, size));
    const match = /^Gypster\/(\d{3})\.m4a$/.exec(name);
    const id = match ? Number(match[1]) : 0;
    check(id >= 1 && id <= TRACK_COUNT && !tracks.has(id));
    const offset = index.getUint32(pos + 42, true);
    check(offset + 30 + size + bytes <= centralOffset);
    const header = await view(file, offset, offset + 30 + size);
    check(header.getUint32(0, true) === ENTRY && header.getUint32(6, true) === 0);
    check(header.getUint32(14, true) === index.getUint32(pos + 16, true));
    check(header.getUint32(18, true) === bytes && header.getUint32(22, true) === bytes && header.getUint16(26, true) === size);
    check(text.decode(new Uint8Array(header.buffer, 30, size)) === name);
    const audioOffset = offset + 30 + size + header.getUint16(28, true);
    check(audioOffset + bytes <= centralOffset && await file.slice(audioOffset + 4, audioOffset + 8).text() === 'ftyp');
    tracks.set(id, { id, start: audioOffset, end: audioOffset + bytes });
    pos = next;
  }
  check(pos === centralSize && tracks.size === TRACK_COUNT);
  const ordered = [...tracks.values()].sort((a, b) => a.start - b.start);
  check(ordered.every((track, i) => !i || track.start >= ordered[i - 1].end));
  return [...tracks.values()].sort((a, b) => a.id - b.id);
}

export async function packedAudio(file, track) {
  return new Blob([await file.slice(track.start, track.end).arrayBuffer()], { type });
}
