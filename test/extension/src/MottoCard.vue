<script setup lang="ts">
import Icon from '../../../src/components/Icon.vue';
import { tr } from '../../../src/lib/i18n.ts';
import { useSession } from '../../../src/stores/session.ts';
const session = useSession();
</script>

<template><RouterLink class="card row motto" to="/motto"><div class="grow"><h2>{{ tr('My motto') }}</h2><p class="small mute">{{ session.me!.user.motto || '–' }}</p></div><Icon n="star" /></RouterLink></template>
