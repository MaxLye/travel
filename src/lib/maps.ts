import { computed, ref } from 'vue';
import { MAPS, baseOf, isMap, type MapId } from '../../shared/maps.ts';
import { useGroup } from '../stores/group.ts';
import { useSession } from '../stores/session.ts';
import { tr } from './i18n.ts';
// Which maps to use now: my own choice first, otherwise the trip's. base is shown inside the page, pick is what opens when a place is tapped
const mq = matchMedia('(prefers-color-scheme: dark)'), night = ref(mq.matches); mq.addEventListener('change', () => { night.value = mq.matches; });
export const mapName = (m: unknown) => tr(MAPS[isMap(m) ? m : 'osm'].name);
export function useMaps() {
  const session = useSession(), group = useGroup(), mine = computed(() => session.me?.user.map || null), team = computed(() => group.data?.group.map || 'osm');
  const pick = computed<MapId>(() => [mine.value, team.value].find(isMap) || 'osm'), key = computed(() => session.me?.gmap || null), base = computed(() => baseOf(pick.value, key.value));
  const look = computed(() => session.me?.user.look || null), dark = computed(() => look.value ? look.value === 'dark' : night.value); // Without a choice of my own, follow the system and change along with it
  return { mine, team, pick, key, base, look, dark };
}
