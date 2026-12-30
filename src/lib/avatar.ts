// Avatar colours and initials, the same in lists and on the map
const HUES = ['#a2502b', '#28708c', '#7a4e9e', '#4b7a2b', '#a83a62', '#3b5ba9', '#8a6a12', '#1c7a6b'];
export const hue = (id: number) => HUES[id % HUES.length];
export const initials = (n: string) => { const w = n.trim().split(/\s+/); return /[\u4e00-\u9fff]/.test(n) ? n.slice(-2) : (w[1] ? [...w[0]].slice(0, 2).join('') : [...n].slice(0, 2).join('')).toUpperCase(); };
export const faceUrl = (id: number, ver: string) => `/api/avatar/${id}/${ver}`;
