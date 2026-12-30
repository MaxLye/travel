// 把几个档案包成一个 zip。照片本身已经压缩过，这里只装在一起，不再压缩
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ n >>> 1 : n >>> 1; return n >>> 0; });
export function crc32(b: Uint8Array) { let c = ~0; for (const x of b) c = TABLE[(c ^ x) & 255] ^ c >>> 8; return ~c >>> 0; }
// files：[{ name, blob, at }]，at 是档案时间
type Part = Blob | Uint8Array<ArrayBuffer> | DataView<ArrayBuffer>;
export async function zip(files: { name: string; blob: Blob; at: number }[]) {
  const parts: Part[] = [], dir: Part[] = []; let pos = 0, size = 0;
  for (const { name, blob, at } of files) {
    const n = new TextEncoder().encode(name), d = new Date(at), crc = crc32(new Uint8Array(await blob.arrayBuffer()));
    const time = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, day = Math.max(0, d.getFullYear() - 1980) << 9 | d.getMonth() + 1 << 5 | d.getDate();
    const head = (sig: number, extra?: boolean) => { // 两种标头前面的栏位一样；0x800 表示档名是 UTF-8
      const v = new DataView(new ArrayBuffer(extra ? 46 : 30)), o = extra ? 2 : 0; v.setUint32(0, sig, true); if (extra) v.setUint16(4, 20, true);
      [20, 0x800, 0, time, day].forEach((x, i) => v.setUint16(4 + o + i * 2, x, true)); [crc, blob.size, blob.size].forEach((x, i) => v.setUint32(14 + o + i * 4, x, true)); v.setUint16(26 + o, n.length, true);
      if (extra) v.setUint32(42, pos, true); return v;
    };
    const local = head(0x04034b50), central = head(0x02014b50, true);
    parts.push(local, n, blob); dir.push(central, n); pos += 30 + n.length + blob.size; size += 46 + n.length;
  }
  const end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, pos, true);
  return new Blob([...parts, ...dir, end], { type: 'application/zip' });
}
