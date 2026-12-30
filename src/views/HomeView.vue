<script setup lang="ts">
import { onMounted } from 'vue';
import Avatar from '../components/Avatar.vue';
import Badge from '../components/Badge.vue';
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
const sub = (g: GroupItem) => [g.start_date && dayText(g.start_date) + (g.end_date ? ` – ${dayText(g.end_date)}` : ''), tr('{n} 人', { n: g.members })].filter(Boolean).join(' · ');
</script>

<template>
  <TopBar><RouterLink class="icon back" to="/me" :aria-label="tr('我的资料与通知')"><Avatar :id="session.me!.user.id" :name="session.me!.user.name" /></RouterLink></TopBar>
  <div class="stack lg">
    <section class="stack">
      <div class="row between"><h2>{{ tr('我的团') }}</h2><div class="row" style="gap:8px"><button type="button" class="btn sm" @click="ui.open(JoinDialog)">{{ tr('加入') }}</button><button type="button" class="btn sm main" @click="ui.open(GroupDialog)">{{ tr('建立团') }}</button></div></div>
      <div v-if="session.me!.groups.length" class="list"><RouterLink v-for="g in session.me!.groups" :key="g.id" :to="`/g/${g.id}`"><div class="grow"><h3>{{ g.name }}</h3><div class="small mute">{{ sub(g) }}</div><div v-if="g.photos_due" class="small out">{{ tr('图片会在 {date} 自动删除', { date: g.photos_due }) }}</div></div><Badge :n="g.unread" :at="!!g.called" /></RouterLink></div>
      <div v-else class="card empty">{{ tr('还没有团。建立一个新的，或用朋友给你的邀请加入。') }}</div>
    </section>
    <section class="stack">
      <div class="row between"><h2>{{ tr('私讯与小群') }}</h2><button v-if="session.me!.groups.length || session.talks.length" type="button" class="btn sm" @click="ui.open(PeopleDialog)">{{ tr('开小群') }}</button></div>
      <TalkList v-if="session.talks.length" />
      <p v-else class="card mute">{{ session.me!.groups.length ? tr('还没有私讯。到团的「成员」点一个人就能单独聊，也可以按「开小群」找几个人一起聊。') : tr('还没有私讯。加入或建立团之后，就能找团员单独聊。') }}</p>
    </section>
    <InfoLinks />
  </div>
</template>
