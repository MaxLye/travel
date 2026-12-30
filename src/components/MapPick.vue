<script setup lang="ts">
// 自己想用哪一家地图；没选就跟着团主的预设。只影响自己
import { computed } from 'vue';
import { MAPS } from '../../shared/maps.ts';
import { api } from '../lib/api.ts';
import { tr } from '../lib/i18n.ts';
import { mapName, useMaps } from '../lib/maps.ts';
import { useGroup } from '../stores/group.ts';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
import type { MapId } from '../../shared/maps.ts';
import type { Look } from '../../shared/types.ts';
const p = defineProps<{ here?: boolean }>(), session = useSession(), group = useGroup(), ui = useUi(), maps = useMaps(); // here：在某个团的地图页
const auto = computed(() => p.here && group.data ? tr('跟着团的预设（{map}）', { map: mapName(maps.team.value) }) : tr('跟着各团的预设'));
const now = computed(() => p.here ? maps.pick.value : maps.mine.value), only = computed(() => now.value && now.value !== 'osm' && !(now.value === 'google' && maps.key.value));
const save = (e: Event) => { const el = e.target as HTMLSelectElement, user = session.me!.user, old = user.map; return ui.run(async () => { user.map = (el.value || null) as MapId | null; try { await api('PUT', '/me/map', { map: user.map }); } catch (x) { user.map = old; el.value = old || ''; throw x; } }); };
const LOOKS = { '': '跟随系统', light: '浅色', dark: '深色' };
const setLook = (e: Event) => { const el = e.target as HTMLSelectElement, user = session.me!.user, old = user.look; return ui.run(async () => { user.look = (el.value || null) as Look | null; try { await api('PUT', '/me/map-look', { look: user.look }); } catch (x) { user.look = old; el.value = old || ''; throw x; } }); };
</script>

<template>
  <div class="stack"><label class="f">{{ tr('我用的地图') }}<select name="mymap" :value="maps.mine.value || ''" @change="save"><option value="">{{ auto }}</option><option v-for="(_, k) in MAPS" :key="k" :value="k">{{ mapName(k) }}</option></select></label>
    <p class="small mute">{{ only ? tr('页面里的地图还是 OpenStreetMap。点开地点后按「{go}」，就能接着导航。', { go: tr(MAPS[now!].go) }) : tr('地图图片和打开地点都用你选的这一家，只影响你自己。') }}</p>
    <label class="f">{{ tr('地图的深浅色') }}<select name="maplook" :value="maps.look.value || ''" @change="setLook"><option v-for="(t, k) in LOOKS" :key="k" :value="k">{{ tr(t) }}</option></select></label></div>
</template>
