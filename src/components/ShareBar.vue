<script setup lang="ts">
// While sharing my location, every page shows this at the top so it can be stopped right away
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import Btn from './Btn.vue';
import Icon from './Icon.vue';
import { tr } from '../lib/i18n.ts';
import { left, now } from '../lib/now.ts';
import { usePlaces } from '../stores/places.ts';
import { useSession } from '../stores/session.ts';
const places = usePlaces(), session = useSession(), route = useRoute();
const list = computed(() => places.live.filter(s => s.here || s.until > now.value)), // Not shown when it is paused on another device
   one = computed(() => list.value.length === 1 ? list.value[0] : null), onMap = computed(() => route.meta.tab === 'map' && one.value?.id === Number(route.params.gid));
const timed = computed(() => list.value.filter(s => !s.using)), how = computed(() => timed.value.length ? left(Math.max(...timed.value.map(s => s.until))) : tr('While using the app')), name = computed(() => session.me!.groups.find(g => g.id === one.value?.id)?.name || '');
const text = computed(() => one.value ? tr('Sharing your location with “{group}”', { group: name.value }) : tr('Sharing your location with {n} trip || Sharing your location with {n} trips', { n: list.value.length }));
</script>

<template>
  <div v-if="list.length && !onMap" class="sharebar" role="status"><Icon n="map" />
    <RouterLink :to="`/g/${list[0].id}/map`" class="grow">{{ text }}<span class="small"> · {{ how }}</span><span v-if="!places.here" class="small"> · {{ tr('sent from another device') }}</span></RouterLink>
    <Btn class="sm" :action="() => places.stop()">{{ one ? tr('Stop') : tr('Stop all') }}</Btn>
  </div>
</template>
