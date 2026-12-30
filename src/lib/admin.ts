// 把站长的改动记录变成看得懂的文字
import { tr } from './i18n.ts';
import type { AdminNote } from '../../shared/types.ts';
export interface Line { label: string; before: string; after: string }
export function story({ data: d, who = '' }: AdminNote): { text: string; lines: Line[] } {
  switch (d.act) {
    case 'pass': return { text: tr('重设了 {name} 的密码', { name: who }), lines: [] };
    case 'contact': return { text: tr('改了对外联络方式'), lines: [{ label: tr('对外联络方式'), before: d.was || tr('空白'), after: d.is || tr('空白') }] };
  }
}
