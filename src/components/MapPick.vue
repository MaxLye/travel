<script setup lang="ts">
// Which maps I want to use; without a choice, follow the trip owner's default. Only affects me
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
const p = defineProps<{ here?: boolean }>(), session = useSession(), group = useGroup(), ui = useUi(), maps = useMaps(); // here: on the map page of a trip
const auto = computed(() => p.here && group.data ? tr('Same as the trip ({map})', { map: mapName(maps.team.value) }) : tr('Same as each trip'));
const now = computed(() => p.here ? maps.pick.value : maps.mine.value), only = computed(() => now.value && now.value !== 'osm' && !(now.value === 'google' && maps.key.value));
const save = (e: Event) => { const el = e.target as HTMLSelectElement, user = session.me!.user, old = user.map; return ui.run(async () => { user.map = (el.value || null) as MapId | null; try { await api('PUT', '/me/map', { map: user.map }); } catch (x) { user.map = old; el.value = old || ''; throw x; } }); };
const LOOKS = { '': 'Match system', light: 'Light', dark: 'Dark' };
const setLook = (e: Event) => { const el = e.target as HTMLSelectElement, user = session.me!.user, old = user.look; return ui.run(async () => { user.look = (el.value || null) as Look | null; try { await api('PUT', '/me/map-look', { look: user.look }); } catch (x) { user.look = old; el.value = old || ''; throw x; } }); };
</script>

<template>
  <div class="stack"><label class="f">{{ tr('My map') }}<select name="mymap" :value="maps.mine.value || ''" @change="save"><option value="">{{ auto }}</option><option v-for="(_, k) in MAPS" :key="k" :value="k">{{ mapName(k) }}</option></select></label>
    <p class="small mute">{{ only ? tr('The map in this app is still OpenStreetMap. Open a place and tap “{go}” to get directions.', { go: tr(MAPS[now!].go) }) : tr('Used for the map here and for opening places. Only affects you.') }}</p>
    <label class="f">{{ tr('Map appearance') }}<select name="maplook" :value="maps.look.value || ''" @change="setLook"><option v-for="(t, k) in LOOKS" :key="k" :value="k">{{ tr(t) }}</option></select></label></div>
</template>
