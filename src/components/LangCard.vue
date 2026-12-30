<script setup lang="ts">
import { api } from '../lib/api.ts';
import { tr } from '../lib/i18n.ts';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
import LangPick from './LangPick.vue';
const session = useSession(), ui = useUi();
</script>

<template>
  <section class="card stack">
    <div><h2>{{ tr('Language') }}</h2><p class="small mute">{{ tr('Only changes what you see and the notifications you get. It follows you to other devices.') }}</p></div>
    <LangPick @pick="ui.run(session.saveLang)" />
  </section>
</template>
