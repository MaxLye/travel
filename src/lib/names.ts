// The names for people mentioned in messages; unknown if they are not in this trip or in one of my groups
import { useGroup } from '../stores/group.ts';
import { useSession } from '../stores/session.ts';
import { tr } from './i18n.ts';
import type { Who } from '../../shared/mention.ts';
export function useNames() { const group = useGroup(), session = useSession(); return (k: Who) => { if (k === 'all') return tr('everyone'); const m = group.member(k); return (m.status && m.name) || session.known(k); }; }
