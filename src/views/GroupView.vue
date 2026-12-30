<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import Badge from '../components/Badge.vue';
import Btn from '../components/Btn.vue';
import ErrorPage from '../components/ErrorPage.vue';
import Icon from '../components/Icon.vue';
import TopBar from '../components/TopBar.vue';
import { api } from '../lib/api.ts';
import { tr } from '../lib/i18n.ts';
import { now } from '../lib/now.ts';
import SettingsDialog from '../dialogs/SettingsDialog.vue';
import { useGroup } from '../stores/group.ts';
import { useSession } from '../stores/session.ts';
import { useUi } from '../stores/ui.ts';
const route = useRoute(), group = useGroup(), session = useSession(), ui = useUi(), error = ref(''), gid = computed(() => Number(route.params.gid));
const TABS = [['expenses', '账目', 'bill'], ['settle', '结算', 'settle'], ['chat', '聊天', 'chat'], ['plan', '行程', 'plan'], ['map', '地图', 'map'], ['members', '成员', 'people'], ['activity', '记录', 'time']];
const here = computed(() => session.me!.groups.find(g => g.id === gid.value));
const unlock = async () => { await api('PUT', `/groups/${gid.value}/lock`, { on: false }); await group.refresh(); ui.toast(tr('已解锁')); };
async function load() { error.value = ''; try { await group.load(gid.value); if (!session.me!.groups.some(g => g.id === gid.value)) await session.load(); } catch (x) { const e = x as Error; if (!group.data) error.value = e.message; else ui.toast(e.message); } }
watch(gid, g => { if (g) load(); }, { immediate: true });
</script>

<template>
  <ErrorPage v-if="error" :message="error" @retry="load" />
  <template v-else-if="group.data && group.id === gid">
    <TopBar :title="group.data.group.name" back="/" :mail="session.unread"><RouterLink v-if="route.meta.cls === 'chatting'" class="btn sm" :to="`/g/${gid}/album`"><Icon n="album" />{{ tr('相簿') }}</RouterLink><button type="button" class="icon" :aria-label="tr('团的设定')" @click="ui.open(SettingsDialog)"><Icon n="gear" /></button></TopBar>
    <nav class="tabs" :aria-label="tr('团内页面')">
      <RouterLink v-for="[k, t, i] in TABS" :key="k" :to="`/g/${gid}/${k}`" :class="{ on: route.meta.tab === k }" :aria-current="route.meta.tab === k ? 'page' : undefined"><Icon :n="i" />{{ tr(t) }}<Badge v-if="k === 'chat'" :n="here?.unread" :at="!!here?.called" /><Badge v-if="k === 'settle'" :n="group.asks" :label="tr('{n} 笔还款等你确认', { n: group.asks })" /><i v-if="k === 'map' && group.data.group.live_until! > now" class="live" role="img" :aria-label="tr('有人在分享位置')"></i></RouterLink>
    </nav>
    <div v-if="group.locked && route.meta.tab !== 'chat'" class="keepbar row between locked"><span><Icon n="lock" />{{ group.data.me.owner ? tr('已锁团，整个团只能看。还款到「结算」登记，聊天照常。') : tr('团主已锁团，整个团只能看。还款到「结算」登记，聊天照常。') }}</span><Btn v-if="group.data.me.owner" class="sm" :action="unlock">{{ tr('解锁') }}</Btn></div>
    <p v-if="group.data.group.photos_soon && !route.meta.album" class="keepbar">{{ tr('这个团的图片会在 {date} 自动删除，想保留的请先下载。', { date: group.data.group.photos_until! }) }} <RouterLink :to="`/g/${gid}/album`">{{ tr('去相簿') }}</RouterLink></p>
    <RouterView :key="gid" />
  </template>
</template>
