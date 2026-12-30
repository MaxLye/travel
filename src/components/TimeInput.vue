<script setup lang="ts">
// A time down to the second. The iPhone's own time picker has no seconds, so type digits instead: 234705 → 23:47:05
// v is always 24-hour HH:MM:SS (left as typed if it makes no sense, and saving will say so); in 12-hour mode there is an extra AM / PM choice
import { ref } from 'vue';
import { hour12 } from '../lib/format.ts';
import { tr } from '../lib/i18n.ts';
import { tidyTime, to12 } from '../lib/time.ts';
defineOptions({ inheritAttrs: false });
const v = defineModel<string>({ required: true }), text = ref(''), pm = ref(false);
// Put the tidied time back; keep what the user typed if it makes no sense
function show() { const x = to12(v.value); if (!hour12.value) text.value = v.value; else if (x) { text.value = x.text; pm.value = x.pm; } }
const read = () => { const s = text.value.trim(); v.value = s && tidyTime(hour12.value ? `${s} ${pm.value ? 'PM' : 'AM'}` : s); };
show();
function typed(ev: InputEvent) {
  const el = ev.target as HTMLInputElement, s = el.value;
  // Only add colons while typing at the end; leave it alone when deleting or changing digits in the middle, so the cursor does not jump
  if (!ev.inputType?.startsWith('delete') && el.selectionStart === s.length && /^(\d{3,6}|\d\d:\d{3,4}|\d\d:\d\d:\d\d)$/.test(s)) el.value = s.replace(/:/g, '').match(/\d{1,2}/g)!.join(':');
  text.value = el.value; read();
}
</script>

<template>
  <div :class="{ amt: hour12 }"><input :value="text" class="num" inputmode="numeric" autocomplete="off" maxlength="20" :placeholder="hour12 ? '11:47:05' : '23:47:05'" v-bind="$attrs" @input="typed" @focus="($event.target as HTMLInputElement).select()" @blur="show"><select v-if="hour12" v-model="pm" :aria-label="tr('AM or PM')" @change="read"><option :value="false">{{ tr('AM') }}</option><option :value="true">{{ tr('PM') }}</option></select></div>
</template>
