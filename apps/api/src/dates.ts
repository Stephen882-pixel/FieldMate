import { TIME_ZONE } from './config.ts';

/** Today in Nairobi as YYYY-MM-DD (the format the Swedish locale uses). */
export const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: TIME_ZONE });
