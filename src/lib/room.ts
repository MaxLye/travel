// 私讯与小群页面共用：返回时回到点进来的地方（首页、团的成员页），直接打开网址的就回首页
import { computed } from 'vue';
import { useRoute } from 'vue-router';
export function useBack() { const route = useRoute(); return computed(() => { const from = route.fullPath && history.state?.back; return /^\/g\/\d+\/members$/.test(from || '') ? from : '/'; }); }
