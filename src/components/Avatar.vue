<script setup lang="ts">
import { computed, ref } from 'vue';
import { faceUrl, hue, initials } from '../lib/avatar.ts';
import { tr } from '../lib/i18n.ts';
import { useViewer } from '../lib/viewer.ts';
import { useSession } from '../stores/session.ts';
// own: the avatar id that came with the list (when choosing people, some are not in the current trip). Shows the photo if there is one; otherwise, or if it cannot be loaded (offline and never seen), the initials
// open: tap to see it large; only does something when there is a photo. Do not use it inside another button or link, where the two would clash
const p = withDefaults(defineProps<{ id: number; name?: string; own?: string | null; open?: boolean }>(), { name: '', own: undefined }), session = useSession(), ver = computed(() => p.own ?? session.face(p.id)), bad = ref<string | null>(null);
const src = computed(() => ver.value && bad.value !== ver.value ? faceUrl(p.id, ver.value) : ''), title = computed(() => tr('{name}’s profile photo', { name: p.name }));
const view = useViewer(() => src.value ? [{ key: src.value, url: src.value, title: title.value }] : []), tap = computed(() => p.open && src.value ? { type: 'button', 'aria-label': title.value, onClick: () => view(src.value) } : { 'aria-hidden': true });
</script>

<template><component :is="open && src ? 'button' : 'span'" class="av" :style="{ background: hue(id) }" v-bind="tap"><img v-if="src" :src="src" alt="" draggable="false" @error="bad = ver"><template v-else>{{ initials(name) }}</template></component></template>
