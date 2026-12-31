<script setup lang="ts">
import { onMounted } from 'vue';
import Avatar from '../components/Avatar.vue';
import Badge from '../components/Badge.vue';
import Extra from '../components/Extra.vue';
import InfoLinks from '../components/InfoLinks.vue';
import TalkList from '../components/TalkList.vue';
import TopBar from '../components/TopBar.vue';
import { tr } from '../lib/i18n.ts';
import GroupDialog from '../dialogs/GroupDialog.vue';
import JoinDialog from '../dialogs/JoinDialog.vue';
import PeopleDialog from '../dialogs/PeopleDialog.vue';
import { dayText } from '../lib/format.ts';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
import type { GroupItem } from '../../shared/types.ts';
const session = useSession(), ui = useUi();
onMounted(session.refreshSoon);
const sub = (g: GroupItem) => [g.start_date && dayText(g.start_date) + (g.end_date ? ` – ${dayText(g.end_date)}` : ''), tr('{n} person || {n} people', { n: g.members })].filter(Boolean).join(' · ');
</script>

<template>
  <TopBar><RouterLink class="icon back" to="/me" :aria-label="tr('Profile and notifications')"><Avatar :id="session.me!.user.id" :name="session.me!.user.name" /></RouterLink></TopBar>
  <div class="stack lg">
    <section class="stack">
      <div class="row between"><h2>{{ tr('My trips') }}</h2><div class="row" style="gap:8px"><button type="button" class="btn sm" @click="ui.open(JoinDialog)">{{ tr('Join') }}</button><button type="button" class="btn sm main" @click="ui.open(GroupDialog)">{{ tr('New trip') }}</button></div></div>
      <div v-if="session.me!.groups.length" class="list"><RouterLink v-for="g in session.me!.groups" :key="g.id" :to="`/g/${g.id}`"><div class="grow"><h3>{{ g.name }}</h3><div class="small mute">{{ sub(g) }}</div><div v-if="g.photos_due" class="small out">{{ tr('Photos will be deleted on {date}', { date: g.photos_due }) }}</div></div><Badge :n="g.unread" :at="!!g.called" /></RouterLink></div>
      <div v-else class="card empty">{{ tr('No trips yet. Create one, or join with an invitation from a friend.') }}</div>
    </section>
    <Extra at="home" />
    <section class="stack">
      <div class="row between"><h2>{{ tr('Direct messages and groups') }}</h2><button v-if="session.me!.groups.length || session.talks.length" type="button" class="btn sm" @click="ui.open(PeopleDialog)">{{ tr('New group') }}</button></div>
      <TalkList v-if="session.talks.length" />
      <p v-else class="card mute">{{ session.me!.groups.length ? tr('No messages yet. Pick someone in a trip’s “Members” to talk one to one, or tap “New group” to talk with a few people.') : tr('No direct messages yet. Join or create a trip to talk one to one.') }}</p>
    </section>
    <InfoLinks />
  </div>
</template>
