<script setup lang="ts">
import { tr } from '../lib/i18n.ts';
</script>

<template><nav class="links" :aria-label="tr('About Easy Travel')"><RouterLink to="/about">{{ tr('About Easy Travel') }}</RouterLink><RouterLink to="/privacy">{{ tr('Privacy') }}</RouterLink><RouterLink to="/terms">{{ tr('Terms of use') }}</RouterLink></nav></template>
