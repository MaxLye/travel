<script setup lang="ts">
// 精确到秒的时间。iPhone 内建的时间选择器选不到秒，所以直接打数字：234705 → 23:47:05
// v 一直是 24 小时制的 HH:MM:SS（看不懂的就原样，保存时会提示）；使用者选 12 小时制时，画面多一个上午／下午
import { ref } from 'vue';
import { hour12 } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { tidyTime, to12 } from '../lib/time.ts';
defineOptions({ inheritAttrs: false });
const v = defineModel<string>({ required: true }), text = ref(''), pm = ref(false);
// 把整理好的时间放回画面；看不懂的保留使用者打的字
function show() { const x = to12(v.value); if (!hour12.value) text.value = v.value; else if (x) { text.value = x.text; pm.value = x.pm; } }
const read = () => { const s = text.value.trim(); v.value = s && tidyTime(hour12.value ? `${s} ${pm.value ? 'PM' : 'AM'}` : s); };
show();
function typed(ev: InputEvent) {
  const el = ev.target as HTMLInputElement, s = el.value;
  // 只在往后面打字时补冒号；删除或改中间的数字时不动，游标才不会乱跳
  if (!ev.inputType?.startsWith('delete') && el.selectionStart === s.length && /^(\d{3,6}|\d\d:\d{3,4}|\d\d:\d\d:\d\d)$/.test(s)) el.value = s.replace(/:/g, '').match(/\d{1,2}/g)!.join(':');
  text.value = el.value; read();
}
</script>

<template>
  <div :class="{ amt: hour12 }"><input :value="text" class="num" inputmode="numeric" autocomplete="off" maxlength="20" :placeholder="hour12 ? '11:47:05' : '23:47:05'" v-bind="$attrs" @input="typed" @focus="($event.target as HTMLInputElement).select()" @blur="show"><select v-if="hour12" v-model="pm" :aria-label="tr('上午或下午')" @change="read"><option :value="false">{{ tr('上午') }}</option><option :value="true">{{ tr('下午') }}</option></select></div>
</template>
