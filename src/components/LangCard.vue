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
    <div><h2>{{ tr('语言') }}</h2><p class="small mute">{{ tr('只影响你自己看到的画面和收到的通知，换装置登录也会跟着。') }}</p></div>
    <LangPick @pick="ui.run(session.saveLang)" />
  </section>
</template>
