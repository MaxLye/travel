<script setup lang="ts">
import { computed, ref } from 'vue';
import { faceUrl, hue, initials } from '../lib/avatar.ts';
import { tr } from '../lib/i18n.ts';
import { useViewer } from '../lib/viewer.ts';
import { useSession } from '../stores/session.ts';
// own：名单自己带来的头像编号（例如选人时，有些人不在目前的团）。有上传头像就用照片；没有、或读不到（没网络而且没看过）就用名字缩写
// open：按了看大图，只有上传过头像的才有反应。头像在另一个按钮或链接里面时不要用，会跟原本的动作打架
const p = withDefaults(defineProps<{ id: number; name?: string; own?: string | null; open?: boolean }>(), { name: '', own: undefined }), session = useSession(), ver = computed(() => p.own ?? session.face(p.id)), bad = ref<string | null>(null);
const src = computed(() => ver.value && bad.value !== ver.value ? faceUrl(p.id, ver.value) : ''), title = computed(() => tr('{name} 的头像', { name: p.name }));
const view = useViewer(() => src.value ? [{ key: src.value, url: src.value, title: title.value }] : []), tap = computed(() => p.open && src.value ? { type: 'button', 'aria-label': title.value, onClick: () => view(src.value) } : { 'aria-hidden': true });
</script>

<template><component :is="open && src ? 'button' : 'span'" class="av" :style="{ background: hue(id) }" v-bind="tap"><img v-if="src" :src="src" alt="" draggable="false" @error="bad = ver"><template v-else>{{ initials(name) }}</template></component></template>
