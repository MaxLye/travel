// Turns an admin history entry into readable text
import { ext } from '../extend.ts';
import { tr } from './i18n.ts';
import type { AdminNote } from '../../shared/types.ts';
export interface Line { label: string; before: string; after: string }
export interface Story { text: string; lines: (Line | string)[] } // What the person did, and the details below it
export function story(n: AdminNote): Story {
  const { data: d, who = '' } = n;
  switch (d.act) {
    case 'pass': return { text: d.clear ? tr('reset {name}’s password and removed their two-step verification and passkeys', { name: who }) : tr('reset {name}’s password', { name: who }), lines: [] };
    case 'contact': return { text: tr('changed the public contact'), lines: [{ label: tr('Public contact'), before: d.was || tr('Blank'), after: d.is || tr('Blank') }] };
    default: for (const e of ext) { const s = e.story?.(n); if (s) return s; } return { text: '', lines: [] };
  }
}
