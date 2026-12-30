<script setup lang="ts">
import { tr } from '../lib/i18n.ts';
</script>

<template><nav class="links" :aria-label="tr('关于同行账')"><RouterLink to="/about">{{ tr('关于同行账') }}</RouterLink><RouterLink to="/privacy">{{ tr('隐私说明') }}</RouterLink><RouterLink to="/terms">{{ tr('使用条款') }}</RouterLink></nav></template>
