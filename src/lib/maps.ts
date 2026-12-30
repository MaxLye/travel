import { computed, ref } from 'vue';
import { MAPS, baseOf, isMap, type MapId } from '../../shared/maps.ts';
import { useGroup } from '../stores/group.ts';
import { useSession } from '../stores/session.ts';
import { tr } from './i18n.ts';
// 现在用哪一家地图：自己选的优先，没选就跟着这个团。base 是直接显示在页面里的，pick 是点地点时打开的
const mq = matchMedia('(prefers-color-scheme: dark)'), night = ref(mq.matches); mq.addEventListener('change', () => { night.value = mq.matches; });
export const mapName = (m: unknown) => tr(MAPS[isMap(m) ? m : 'osm'].name);
export function useMaps() {
  const session = useSession(), group = useGroup(), mine = computed(() => session.me?.user.map || null), team = computed(() => group.data?.group.map || 'osm');
  const pick = computed<MapId>(() => [mine.value, team.value].find(isMap) || 'osm'), key = computed(() => session.me?.gmap || null), base = computed(() => baseOf(pick.value, key.value));
  const look = computed(() => session.me?.user.look || null), dark = computed(() => look.value ? look.value === 'dark' : night.value); // 自己没设定就跟随系统，系统换了马上跟着换
  return { mine, team, pick, key, base, look, dark };
}
