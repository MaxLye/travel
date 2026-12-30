// 聊天里的投票：上限与怎么算
import type { Poll } from './types.ts';
export const MIN_OPTS = 2, MAX_OPTS = 10, MAX_ASK = 200, MAX_OPT = 80, MAX_DAYS = 366;
export const isOver = (p: Pick<Poll, 'ends_at' | 'closed_at'>, now: number) => !!p.closed_at || p.ends_at <= now;
export const picksOf = (p: Poll, uid: number) => p.options.flatMap((o, i) => o.by.some(v => v.id === uid) ? [i] : []);
export const voters = (p: Poll) => new Set(p.options.flatMap(o => o.by.map(v => v.id))).size; // 几个人投了票；可以选多个时，票数会比人数多
// 目前选了 mine，再按下第 i 个：单选换成它，多选加上去；按已经选的就是收回
export const toggle = (mine: number[], i: number, multi: boolean): number[] => mine.includes(i) ? mine.filter(x => x !== i) : multi ? [...mine, i].sort((a, b) => a - b) : [i];
