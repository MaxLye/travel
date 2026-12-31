<script setup lang="ts">
import { useRoute } from 'vue-router';
import { tr } from '../lib/i18n.ts';
import GroupDialog from '../dialogs/GroupDialog.vue';
import JoinDialog from '../dialogs/JoinDialog.vue';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
import Avatar from './Avatar.vue';
import Badge from './Badge.vue';
import Brand from './Brand.vue';
import Extra from './Extra.vue';
import TalkFace from './TalkFace.vue';
const session = useSession(), ui = useUi(), route = useRoute();
const at = (u: string) => ({ on: route.path === u || route.path.startsWith(u + '/') });
</script>

<template>
  <aside class="side">
    <RouterLink to="/"><Brand /></RouterLink>
    <div class="acts"><button type="button" class="btn sm" @click="ui.open(JoinDialog)">{{ tr('Join') }}</button><button type="button" class="btn sm main" @click="ui.open(GroupDialog)">{{ tr('New trip') }}</button></div>
    <nav v-if="session.me!.groups.length" :aria-label="tr('My trips')">
      <div class="cap">{{ tr('My trips') }}</div>
      <RouterLink v-for="g in session.me!.groups" :key="g.id" :to="`/g/${g.id}`" :class="at(`/g/${g.id}`)"><span class="grow">{{ g.name }}</span><Badge :n="g.unread" :at="!!g.called" /></RouterLink>
    </nav>
    <nav v-if="session.talks.length" :aria-label="tr('Direct messages and groups')">
      <div class="cap">{{ tr('Direct messages and groups') }}</div>
      <RouterLink v-for="t in session.talks" :key="t.to" :to="t.to" :class="at(t.to)"><TalkFace :t="t" /><span class="grow clip">{{ t.name }}</span><Badge :n="t.n" :at="t.called" /></RouterLink>
    </nav>
    <div class="foot"><Extra at="side" /><RouterLink to="/me" :class="at('/me')"><Avatar :id="session.me!.user.id" :name="session.me!.user.name" /><span class="grow">{{ session.me!.user.name }}<div class="small mute">{{ tr('Profile and notifications') }}</div></span></RouterLink></div>
  </aside>
</template>
