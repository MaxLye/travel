<script setup lang="ts">
// 开始分享位置：先说清楚谁看得到、多久会停，按下去之后浏览器才会问权限
import { computed, ref } from 'vue';
import { MINUTES, USING } from '../../shared/place.ts';
import ActForm from '../components/ActForm.vue';
import BaseModal from '../components/BaseModal.vue';
import { tr } from '../lib/i18n.ts';
import { span } from '../lib/now.ts';
import { useGroup } from '../stores/group.ts';
import { usePlaces } from '../stores/places.ts';
import { useUi } from '../stores/ui.ts';
const emit = defineEmits<{ close: [] }>(), group = useGroup(), places = usePlaces(), ui = useUi(), id = group.id!, mine = places.live.find(s => s.id === id), minutes = ref(mine?.using ? USING : MINUTES[1]);
const others = computed(() => group.members.filter(m => m.status === 'active' && !m.is_ward).length - 1), was = !!mine;
async function save() { await places.share(id, minutes.value); emit('close'); ui.toast(was ? tr('已改时间') : tr('开始分享位置了')); }
</script>

<template>
  <BaseModal help="map" :title="was ? tr('改分享的时间') : tr('分享我的位置')" @close="emit('close')">
    <ActForm class="stack lg" :action="save">
      <div class="stack"><h3 id="howlong">{{ was ? tr('从现在起再分享多久') : tr('分享多久') }}</h3>
        <div class="seg" role="radiogroup" aria-labelledby="howlong"><button v-for="m in MINUTES" :key="m" type="button" role="radio" :aria-checked="minutes === m" :class="{ on: minutes === m }" @click="minutes = m">{{ span(m) }}</button><button type="button" role="radio" class="whole" :aria-checked="minutes === USING" :class="{ on: minutes === USING }" @click="minutes = USING">{{ tr('我正在使用的时候') }}</button></div></div>
      <ul class="plain small">
        <li>{{ tr('「{group}」的其他 {n} 位团员都看得到你在哪里，这段时间新加入的人也看得到。', { group: group.data!.group.name, n: others }) }}</li>
        <li>{{ tr('只有你自己能开始分享，团主也不能替你开。') }}</li>
        <template v-if="minutes === USING"><li>{{ tr('开着同行账时大家才看得到你。关掉、切到别的 app 或锁屏就停，回来会接着分享。') }}</li>
          <li>{{ tr('一直有效，直到你按停止、登出或离开团。手机有时来不及通知，大家可能晚一两分钟才看不到你。') }}</li>
          <li>{{ tr('只留最后一个位置，不留走过的路线；停下来的时候位置也会清掉。') }}</li></template>
        <template v-else><li>{{ tr('只留最后一个位置，不留走过的路线。时间到、按停止、登出或离开团，大家就看不到了。') }}</li>
          <li>{{ tr('要开着这个网页才会更新。手机锁屏或切到别的 app 时，大家看到的是你上一次的位置。') }}</li></template>
      </ul>
      <button class="btn main">{{ was ? tr('更新') : tr('开始分享') }}</button>
    </ActForm>
  </BaseModal>
</template>
