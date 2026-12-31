import { mergeConfig } from 'vite';
import core from '../../vite.config.ts';
export default mergeConfig(core, { root: import.meta.dirname, publicDir: '../../public' });
