<script setup lang="ts">
// Start sharing my location: first explain who can see it and when it stops; the browser only asks for permission after the button is pressed
import { computed, ref } from 'vue';
import { MINUTES, USING } from '../../shared/place.ts';
import ActForm from '../components/ActForm.vue';
import BaseModal from '../components/BaseModal.vue';
import { tr } from '../lib/i18n.ts';
import { span } from '../lib/now.ts';
import { useGroup } from '../stores/group.ts';
import { usePlaces } from '../stores/places.ts';
import { useUi } from '../stores/ui.ts';
const emit = defineEmits<{ close: [] }>(), group = useGroup(), places = usePlaces(), ui = useUi(), id = group.id!, mine = places.live.find(s => s.id === id), minutes = ref(mine?.using ? USING : MINUTES[1]);
const others = computed(() => group.members.filter(m => m.status === 'active' && !m.is_ward).length - 1), was = !!mine;
async function save() { await places.share(id, minutes.value); emit('close'); ui.toast(was ? tr('Time updated') : tr('You’re now sharing your location')); }
</script>

<template>
  <BaseModal help="map" :title="was ? tr('Change how long you share') : tr('Share my location')" @close="emit('close')">
    <ActForm class="stack lg" :action="save">
      <div class="stack"><h3 id="howlong">{{ was ? tr('Keep sharing from now for') : tr('Share for how long') }}</h3>
        <div class="seg" role="radiogroup" aria-labelledby="howlong"><button v-for="m in MINUTES" :key="m" type="button" role="radio" :aria-checked="minutes === m" :class="{ on: minutes === m }" @click="minutes = m">{{ span(m) }}</button><button type="button" role="radio" class="whole" :aria-checked="minutes === USING" :class="{ on: minutes === USING }" @click="minutes = USING">{{ tr('While I’m using the app') }}</button></div></div>
      <ul class="plain small">
        <li>{{ tr('{n} other member of “{group}” can see where you are, and so can anyone who joins while you’re sharing. || All {n} other members of “{group}” can see where you are, and so can anyone who joins while you’re sharing.', { group: group.data!.group.name, n: others }) }}</li>
        <li>{{ tr('Only you can start sharing. Not even the owner can turn it on for you.') }}</li>
        <template v-if="minutes === USING"><li>{{ tr('Others see you only while the app is open. It stops when you close it, switch apps or lock the screen, and picks up again when you’re back.') }}</li>
          <li>{{ tr('It stays on until you tap Stop, log out or leave the trip. Phones sometimes can’t signal in time, so you may stay visible for a minute or two after closing.') }}</li>
          <li>{{ tr('Only your latest location is kept, never your route, and it’s cleared whenever sharing pauses.') }}</li></template>
        <template v-else><li>{{ tr('Only your latest position is kept, never your route. It disappears when time runs out, or when you stop, sign out or leave the trip.') }}</li>
          <li>{{ tr('It only updates while this page is open. If your phone is locked or you switch apps, others see your last position.') }}</li></template>
      </ul>
      <button class="btn main">{{ was ? tr('Update') : tr('Start sharing') }}</button>
    </ActForm>
  </BaseModal>
</template>
