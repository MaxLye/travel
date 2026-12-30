// 保存期限的说明。留多久由架设的人设定（shared/config.ts），所以一律从这里拿文字，不要自己写「1 年」
import { config, type Keep } from '../../shared/config.ts';
import { noticeDays } from '../../shared/keep.ts';
import { lang, tr } from './i18n.ts';
const span = (k: Keep) => tr(({ d: '{n} 天', m: '{n} 个月', y: '{n} 年' } as const)[k.unit], { n: k.n }), say = (...l: string[]) => l.join(lang.value === 'en' ? ' ' : '');
const chats = () => config.chat ? tr('聊天记录保留 {time}。', { time: span(config.chat) }) : tr('聊天记录会一直保留。');
export const tripKeep = () => say(config.photos ? tr('图片在行程结束满 {time}后自动删除，{n} 天前会先通知。', { time: span(config.photos), n: noticeDays() }) : tr('图片会一直保留。'), chats(), tr('账目不会删除。'));
export const talkKeep = () => say(config.photos ? tr('每张图片从传出那天起保留 {time}，删除前会先通知。', { time: span(config.photos) }) : tr('图片会一直保留。'), chats());
export const albumKeep = (date: string | null) => config.photos && date ? tr('每张图片从传出那天起保留 {time}，之后自动删除；最早的一张到 {date}。', { time: span(config.photos), date }) : '';
export const tripAlbum = (date: string | null) => !config.photos ? tr('图片会一直保留。') : date ? tr('图片会保留到 {date}（行程结束满 {time}），之后自动删除。', { time: span(config.photos), date }) : tr('这个团还没有填回程日期，图片会一直保留。');
// 删除讯息之前的说明；team 是团的聊天，要等行程结束才开始算
export const eraseText = (team: boolean) => { const c = config.chat; return say(tr('大家都会看不到内容，只显示「讯息已删除」，不能恢复。'), !c ? tr('系统的资料库会保留一份。') : team ? tr('系统的资料库会保留一份，行程结束满 {time}后才清除。', { time: span(c) }) : tr('系统的资料库会保留一份，满 {time}后才清除。', { time: span(c) })); };
// 隐私说明里的那一段
export const privacyKeep = () => say(config.photos ? tr('团里的图片在行程结束满 {time}后删除，私讯和小群的图片在传出满 {time}后删除，删除前会先通知。', { time: span(config.photos) }) : tr('图片会一直保留。'), config.chat ? tr('聊天记录满 {time}后删除（团里的要等行程结束也满 {time}），自己删掉的讯息也是到那时才完全清除。', { time: span(config.chat) }) : tr('聊天记录会一直保留，自己删掉的讯息也会留在资料库里，只是不再给任何人看。'));
