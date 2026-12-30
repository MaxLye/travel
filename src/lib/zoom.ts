// Where a zoomed picture goes: s is the scale, x and y how far it moved (from its top left corner)
export interface View { s: number; x: number; y: number }
export interface Frame { W: number; H: number; l: number; t: number; w: number; h: number } // The size of the frame, and the original position and size of the picture
export const MAX_ZOOM = 6;
// What was under point a should be under point b after scaling to s; no gaps at the edges when the picture is larger than the frame, centred when it is smaller
export function zoomTo(v: View, f: Frame, a: readonly [number, number], b: readonly [number, number], s: number): View {
  const n = Math.min(MAX_ZOOM, Math.max(1, s)); if (n === 1) return { s: 1, x: 0, y: 0 };
  const one = (move: number, at: number, to: number, off: number, len: number, room: number) => { const t = to - off - n * (at - off - move) / v.s, big = n * len; return big <= room ? (room - big) / 2 - off : Math.min(-off, Math.max(room - big - off, t)); };
  return { s: n, x: one(v.x, a[0], b[0], f.l, f.w, f.W), y: one(v.y, a[1], b[1], f.t, f.h, f.H) };
}
