// Polls in chat: limits and counting
import type { Poll } from './types.ts';
export const MIN_OPTS = 2, MAX_OPTS = 10, MAX_ASK = 200, MAX_OPT = 80, MAX_DAYS = 366;
export const isOver = (p: Pick<Poll, 'ends_at' | 'closed_at'>, now: number) => !!p.closed_at || p.ends_at <= now;
export const picksOf = (p: Poll, uid: number) => p.options.flatMap((o, i) => o.by.some(v => v.id === uid) ? [i] : []);
export const voters = (p: Poll) => new Set(p.options.flatMap(o => o.by.map(v => v.id))).size; // How many people voted; with multiple choice there can be more votes than people
// mine is the current choice and option i is pressed: single choice switches to it, multiple choice adds it, pressing a chosen one takes it back
export const toggle = (mine: number[], i: number, multi: boolean): number[] => mine.includes(i) ? mine.filter(x => x !== i) : multi ? [...mine, i].sort((a, b) => a - b) : [i];
