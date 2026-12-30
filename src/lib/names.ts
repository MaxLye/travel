// 讯息里 @ 到的人显示成什么名字；不在这个团、也不在自己的小群里的就不认得
import { useGroup } from '../stores/group.ts';
import { useSession } from '../stores/session.ts';
import { tr } from './i18n.ts';
import type { Who } from '../../shared/mention.ts';
export function useNames() { const group = useGroup(), session = useSession(); return (k: Who) => { if (k === 'all') return tr('所有人'); const m = group.member(k); return (m.status && m.name) || session.known(k); }; }
