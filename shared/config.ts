// 架设的人可以改的设定：后端从环境变数读进来（见 worker/config.ts），也原样送给画面，两边算出来的才会一样
// 内建的币别：[符号, 中文名称, 小数位数]
export const CUR: Record<string, [sign: string, name: string, dec: number]> = { MYR: ['RM', '马币', 2], THB: ['฿', '泰铢', 2], SGD: ['S$', '新币', 2], CNY: ['¥', '人民币', 2], TWD: ['NT$', '台币', 0], HKD: ['HK$', '港币', 2], USD: ['US$', '美元', 2], JPY: ['JP¥', '日元', 0], KRW: ['₩', '韩元', 0], VND: ['₫', '越南盾', 0], IDR: ['Rp', '印尼盾', 0], PHP: ['₱', '菲律宾比索', 2], EUR: ['€', '欧元', 2], GBP: ['£', '英镑', 2], AUD: ['A$', '澳元', 2], MOP: ['MOP$', '澳门元', 2], KHR: ['KHR', '柬埔寨瑞尔', 2], LAK: ['₭', '老挝基普', 2], MMK: ['Ks', '缅甸元', 2], INR: ['₹', '印度卢比', 2], NZD: ['NZ$', '纽元', 2], CHF: ['CHF', '瑞士法郎', 2], CAD: ['C$', '加元', 2] };
export type Unit = 'd' | 'm' | 'y';
export interface Keep { n: number; unit: Unit }
export interface Config {
  zone: string; // 时区：「今天」是哪一天、到期日从几点算起
  photos: Keep | null; chat: Keep | null; // 图片与聊天记录保留多久；null 是一直留着
  currencies: Record<string, { sign: string; dec: number }>; // 内建以外多开放的币别
  currency: string | null; // 建团时先选好哪个币别；null 就照画面的语言
}
export const DEFAULTS: Config = { zone: 'Asia/Kuala_Lumpur', photos: { n: 1, unit: 'y' }, chat: { n: 3, unit: 'y' }, currencies: {}, currency: null };
export let config = DEFAULTS;
export const setConfig = (c: Config) => { config = c; };
