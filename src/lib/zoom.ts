// 图片放大后放在哪里：s 是倍数，x、y 是移动多少（以图片左上角为准）
export interface View { s: number; x: number; y: number }
export interface Frame { W: number; H: number; l: number; t: number; w: number; h: number } // 外框的宽高，图片原本的位置与宽高
export const MAX_ZOOM = 6;
// 原本在 a 点下面的那个地方，放大成 s 倍后要在 b 点下面；图片比外框大时不留空边，比外框小时放中间
export function zoomTo(v: View, f: Frame, a: readonly [number, number], b: readonly [number, number], s: number): View {
  const n = Math.min(MAX_ZOOM, Math.max(1, s)); if (n === 1) return { s: 1, x: 0, y: 0 };
  const one = (move: number, at: number, to: number, off: number, len: number, room: number) => { const t = to - off - n * (at - off - move) / v.s, big = n * len; return big <= room ? (room - big) / 2 - off : Math.min(-off, Math.max(room - big - off, t)); };
  return { s: n, x: one(v.x, a[0], b[0], f.l, f.w, f.W), y: one(v.y, a[1], b[1], f.t, f.h, f.H) };
}
