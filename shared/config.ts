// Settings the person hosting it can change: the server reads them from environment variables (see worker/config.ts) and passes them to the page as they are, so both sides get the same results
// Built-in currencies: [symbol, name, decimal places]
export const CUR: Record<string, [sign: string, name: string, dec: number]> = { MYR: ['RM', 'Malaysian ringgit', 2], THB: ['฿', 'Thai baht', 2], SGD: ['S$', 'Singapore dollar', 2], CNY: ['¥', 'Chinese yuan', 2], TWD: ['NT$', 'Taiwan dollar', 0], HKD: ['HK$', 'Hong Kong dollar', 2], USD: ['US$', 'US dollar', 2], JPY: ['JP¥', 'Japanese yen', 0], KRW: ['₩', 'Korean won', 0], VND: ['₫', 'Vietnamese dong', 0], IDR: ['Rp', 'Indonesian rupiah', 0], PHP: ['₱', 'Philippine peso', 2], EUR: ['€', 'Euro', 2], GBP: ['£', 'British pound', 2], AUD: ['A$', 'Australian dollar', 2], MOP: ['MOP$', 'Macau pataca', 2], KHR: ['KHR', 'Cambodian riel', 2], LAK: ['₭', 'Lao kip', 2], MMK: ['Ks', 'Myanmar kyat', 2], INR: ['₹', 'Indian rupee', 2], NZD: ['NZ$', 'New Zealand dollar', 2], CHF: ['CHF', 'Swiss franc', 2], CAD: ['C$', 'Canadian dollar', 2] };
export type Unit = 'd' | 'm' | 'y';
export interface Keep { n: number; unit: Unit }
export interface Config {
  zone: string; // Time zone: which day "today" is, and when an expiry day begins
  photos: Keep | null; chat: Keep | null; // How long photos and chat are kept; null keeps them forever
  currencies: Record<string, { sign: string; dec: number }>; // Currencies added on top of the built-in ones
  currency: string | null; // The currency selected first for a new trip; null follows the page language
}
export const DEFAULTS: Config = { zone: 'Asia/Kuala_Lumpur', photos: { n: 1, unit: 'y' }, chat: { n: 3, unit: 'y' }, currencies: {}, currency: null };
export let config = DEFAULTS;
export const setConfig = (c: Config) => { config = c; };
