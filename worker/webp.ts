// Where chat files go: photos and recordings are separate
export const fileKey = (m: { kind: string; file?: string | null }) => (m.kind === 'image' ? 'chat/' : 'voice/') + m.file;
// Checks that it really is WebP and reads its size; null if not
export function webpSize(b: Buffer): { w: number; h: number } | null {
  if (b.length < 30 || b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WEBP' || b.readUInt32LE(4) + 8 > b.length + 1) return null;
  const t = b.toString('latin1', 12, 16); let w, h;
  if (t === 'VP8X') { w = b.readUIntLE(24, 3) + 1; h = b.readUIntLE(27, 3) + 1; }
  else if (t === 'VP8L' && b[20] === 0x2f) { const n = b.readUInt32LE(21); w = (n & 0x3fff) + 1; h = (n >>> 14 & 0x3fff) + 1; }
  else if (t === 'VP8 ' && b[23] === 0x9d && b[24] === 1 && b[25] === 0x2a) { w = b.readUInt16LE(26) & 0x3fff; h = b.readUInt16LE(28) & 0x3fff; }
  return w && h ? { w, h } : null;
}
