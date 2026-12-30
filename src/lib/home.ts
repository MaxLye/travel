// Where the map starts when nobody is sharing: guess the destination from the trip's foreign currency, or use the base currency. [latitude, longitude, zoom]
import type { Group } from '../../shared/types.ts';
export type Home = [number, number, number];
const AT: Record<string, Home> = { MYR: [4.1, 102.2, 6], THB: [13.2, 101, 5], SGD: [1.352, 103.82, 11], CNY: [34, 105, 4], TWD: [23.7, 121, 7], HKD: [22.35, 114.13, 10], USD: [39, -98, 4], JPY: [36.5, 138, 5], KRW: [36.3, 127.9, 7], VND: [16.2, 107, 5], IDR: [-2.5, 118, 4], PHP: [12.5, 122.5, 5], EUR: [48, 10, 4], GBP: [54, -3, 5], AUD: [-26, 134, 4], MOP: [22.17, 113.56, 12], KHR: [12.6, 105, 7], LAK: [18.2, 103.9, 6], MMK: [19.5, 96.5, 5], INR: [22, 79, 4], NZD: [-41.2, 173, 5], CHF: [46.8, 8.2, 7], CAD: [57, -98, 3] };
export const homeOf = (g: Pick<Group, 'rates' | 'base'>): Home => AT[[...Object.keys(g.rates), g.base].find(c => AT[c])!] || [20, 60, 2];
