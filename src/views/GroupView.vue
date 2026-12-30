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
const TABS = [['expenses', 'Expenses', 'bill'], ['settle', 'Settle up', 'settle'], ['chat', 'Chat', 'chat'], ['plan', 'Plan', 'plan'], ['map', 'Map', 'map'], ['members', 'Members', 'people'], ['activity', 'History', 'time']];
const here = computed(() => session.me!.groups.find(g => g.id === gid.value));
const unlock = async () => { await api('PUT', `/groups/${gid.value}/lock`, { on: false }); await group.refresh(); ui.toast(tr('Trip unlocked')); };
async function load() { error.value = ''; try { await group.load(gid.value); if (!session.me!.groups.some(g => g.id === gid.value)) await session.load(); } catch (x) { const e = x as Error; if (!group.data) error.value = e.message; else ui.toast(e.message); } }
watch(gid, g => { if (g) load(); }, { immediate: true });
</script>

<template>
  <ErrorPage v-if="error" :message="error" @retry="load" />
  <template v-else-if="group.data && group.id === gid">
    <TopBar :title="group.data.group.name" back="/" :mail="session.unread"><RouterLink v-if="route.meta.cls === 'chatting'" class="btn sm" :to="`/g/${gid}/album`" :aria-label="tr('Album')"><Icon n="album" /><span>{{ tr('Album') }}</span></RouterLink><button type="button" class="icon" :aria-label="tr('Trip settings')" @click="ui.open(SettingsDialog)"><Icon n="gear" /></button></TopBar>
    <nav class="tabs" :aria-label="tr('Trip pages')">
      <RouterLink v-for="[k, t, i] in TABS" :key="k" :to="`/g/${gid}/${k}`" :class="{ on: route.meta.tab === k }" :aria-current="route.meta.tab === k ? 'page' : undefined"><Icon :n="i" />{{ tr(t) }}<Badge v-if="k === 'chat'" :n="here?.unread" :at="!!here?.called" /><Badge v-if="k === 'settle'" :n="group.asks" :label="tr('{n} to confirm', { n: group.asks })" /><i v-if="k === 'map' && group.data.group.live_until! > now" class="live" role="img" :aria-label="tr('Someone is sharing their location')"></i></RouterLink>
    </nav>
    <div v-if="group.locked && route.meta.tab !== 'chat'" class="keepbar row between locked"><span><Icon n="lock" />{{ group.data.me.owner ? tr('The trip is locked, so it’s view-only. Record payments in “Settle up”. Chat still works.') : tr('The owner locked this trip, so it’s view-only. Record payments in “Settle up”. Chat still works.') }}</span><Btn v-if="group.data.me.owner" class="sm" :action="unlock">{{ tr('Unlock') }}</Btn></div>
    <p v-if="group.data.group.photos_soon && !route.meta.album" class="keepbar">{{ tr('This trip’s photos will be deleted automatically on {date}. Download any you want to keep.', { date: group.data.group.photos_until! }) }} <RouterLink :to="`/g/${gid}/album`">{{ tr('Open album') }}</RouterLink></p>
    <RouterView :key="gid" />
  </template>
</template>
