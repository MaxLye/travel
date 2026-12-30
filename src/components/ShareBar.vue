<script setup lang="ts">
// 只要还在分享位置，每一页上面都看得到，也能马上停
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import Btn from './Btn.vue';
import Icon from './Icon.vue';
import { tr } from '../lib/i18n.ts';
import { left, now } from '../lib/now.ts';
import { usePlaces } from '../stores/places.ts';
import { useSession } from '../stores/session.ts';
const places = usePlaces(), session = useSession(), route = useRoute();
const list = computed(() => places.live.filter(s => s.here || s.until > now.value)), // 另一台装置暂停着的不显示
   one = computed(() => list.value.length === 1 ? list.value[0] : null), onMap = computed(() => route.meta.tab === 'map' && one.value?.id === Number(route.params.gid));
const timed = computed(() => list.value.filter(s => !s.using)), how = computed(() => timed.value.length ? left(Math.max(...timed.value.map(s => s.until))) : tr('使用同行账的时候')), name = computed(() => session.me!.groups.find(g => g.id === one.value?.id)?.name || '');
const text = computed(() => one.value ? tr('正在分享位置给「{group}」', { group: name.value }) : tr('正在分享位置给 {n} 个团', { n: list.value.length }));
</script>

<template>
  <div v-if="list.length && !onMap" class="sharebar" role="status"><Icon n="map" />
    <RouterLink :to="`/g/${list[0].id}/map`" class="grow">{{ text }}<span class="small"> · {{ how }}</span><span v-if="!places.here" class="small"> · {{ tr('由另一台装置送出') }}</span></RouterLink>
    <Btn class="sm" :action="() => places.stop()">{{ one ? tr('停止') : tr('全部停止') }}</Btn>
  </div>
</template>
