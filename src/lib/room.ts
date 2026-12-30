// Shared by the direct message and group pages: go back to where we came from (home, or the trip's members), or home if the address was opened directly
import { computed } from 'vue';
import { useRoute } from 'vue-router';
export function useBack() { const route = useRoute(); return computed(() => { const from = route.fullPath && history.state?.back; return /^\/g\/\d+\/members$/.test(from || '') ? from : '/'; }); }
