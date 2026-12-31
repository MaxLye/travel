<script setup lang="ts">
import { reactive, ref } from 'vue';
import ActForm from '../components/ActForm.vue';
import AvatarCard from '../components/AvatarCard.vue';
import Btn from '../components/Btn.vue';
import ClockCard from '../components/ClockCard.vue';
import Extra from '../components/Extra.vue';
import Icon from '../components/Icon.vue';
import InfoLinks from '../components/InfoLinks.vue';
import LangCard from '../components/LangCard.vue';
import MapPick from '../components/MapPick.vue';
import PushCard from '../components/PushCard.vue';
import SecurityCard from '../components/SecurityCard.vue';
import ThemeCard from '../components/ThemeCard.vue';
import TopBar from '../components/TopBar.vue';
import CloseDialog from '../dialogs/CloseDialog.vue';
import { getSub } from '../lib/device.ts';
import { api } from '../lib/api.ts';
import { CT } from '../lib/contacts.ts';
import { tr } from '../lib/i18n.ts';
import { useSession } from '../stores/session.ts';
import { useSync } from '../stores/sync.ts';
import { useUi } from '../stores/ui.ts';
const session = useSession(), sync = useSync(), ui = useUi(), name = ref(session.me!.user.name), pw = reactive({ old: '', password: '' });
let seq = 0;
const row = (c = { type: 'phone', label: '', value: '' }) => ({ id: ++seq, ...c }), rows = ref(session.me!.contacts.length ? session.me!.contacts.map(row) : [row()]);
async function save() {
  await api('PUT', '/me', { name: name.value, contacts: rows.value.filter(c => c.value.trim()).map(c => ({ type: c.type, label: c.type === 'other' ? c.label : '', value: c.value })) });
  await session.load(); ui.toast(tr('Saved'));
}
async function changePw() { const s = await getSub().catch(() => null); await api('PUT', '/me/password', { ...pw, endpoint: s?.endpoint }); pw.old = pw.password = ''; ui.toast(tr('Password updated. Other devices have been signed out.')); }
// Ask first if there are unsynced changes, because signing out clears the data on this device
const logout = async () => { const n = sync.left.length; if (n) ui.confirm(tr('{n} change isn’t synced yet || {n} changes aren’t synced yet', { n }), tr('If you sign out now, they will be lost.'), tr('Sign out'), session.logout); else await session.logout(); };
</script>

<template>
  <TopBar :title="tr('My profile')" back="/" />
  <div class="stack lg">
    <AvatarCard />
    <ActForm class="card" :action="save" :submit="tr('Save')">
      <label class="f">{{ tr('Name') }}<input v-model="name" required maxlength="40" autocomplete="name"></label>
      <div><h2>{{ tr('Contact details') }}</h2><p class="small mute">{{ tr('People in your trips can see these and save them to their contacts.') }}</p></div>
      <div class="stack">
        <div v-for="c in rows" :key="c.id" class="row" style="gap:8px;align-items:flex-start">
          <div class="grow" style="display:grid;gap:8px;grid-template-columns:minmax(104px,2fr) 3fr">
            <select v-model="c.type" class="t" :aria-label="tr('Type')"><option v-for="([t], k) in CT" :key="k" :value="k">{{ tr(t) }}</option></select>
            <input v-model="c.value" class="v" maxlength="200" :aria-label="tr('Number, ID or link')" :placeholder="tr('Number, ID or link')">
            <input v-if="c.type === 'other'" v-model="c.label" class="l" maxlength="30" :aria-label="tr('Name#thing')" :placeholder="tr('Name, e.g. Zalo')">
          </div>
          <button type="button" class="icon" :aria-label="tr('Remove')" @click="rows = rows.filter(x => x !== c)"><Icon n="x" /></button>
        </div>
      </div>
      <div><button type="button" class="btn sm" @click="rows.push(row())">{{ tr('Add contact detail') }}</button></div>
    </ActForm>
    <RouterLink v-if="session.me!.user.admin" class="card row" to="/admin" style="text-decoration:none;color:inherit"><div class="grow"><h2>{{ tr('Site admin#page') }}</h2><p class="small mute">{{ tr('Password resets, public contact and change log.') }}</p></div><Icon n="people" /></RouterLink>
    <Extra at="me" />
    <LangCard /><ClockCard /><section class="card stack"><h2>{{ tr('Map') }}</h2><MapPick /></section><ThemeCard /><PushCard /><SecurityCard />
    <ActForm class="card" :action="changePw">
      <h2>{{ tr('Change password') }}</h2>
      <label class="f">{{ tr('Current password') }}<input v-model="pw.old" name="old" type="password" required autocomplete="current-password"></label>
      <label class="f">{{ tr('New password (at least 8 characters)') }}<input v-model="pw.password" name="password" type="password" required minlength="8" autocomplete="new-password"></label>
      <div><button class="btn">{{ tr('Update password') }}</button></div>
    </ActForm>
    <div class="row between"><span class="mute small">{{ tr('Signed in as {login}', { login: session.me!.user.login }) }}</span><Btn class="bad" :action="logout">{{ tr('Sign out') }}</Btn></div>
    <div class="row between endrow"><span class="mute small">{{ tr('Done with the app? A deleted account can’t be restored.') }}</span><button type="button" class="btn bad" @click="ui.open(CloseDialog)">{{ tr('Delete account') }}</button></div>
    <InfoLinks />
  </div>
</template>
