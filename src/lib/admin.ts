// Turns an admin history entry into readable text
import { tr } from './i18n.ts';
import type { AdminNote } from '../../shared/types.ts';
export interface Line { label: string; before: string; after: string }
export function story({ data: d, who = '' }: AdminNote): { text: string; lines: Line[] } {
  switch (d.act) {
    case 'pass': return { text: tr('reset {name}’s password', { name: who }), lines: [] };
    case 'contact': return { text: tr('changed the public contact'), lines: [{ label: tr('Public contact'), before: d.was || tr('Blank'), after: d.is || tr('Blank') }] };
  }
}
