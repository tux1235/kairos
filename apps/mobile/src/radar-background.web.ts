/**
 * The radar's background task in a browser: there is none (#548). A page can't run while closed,
 * and the browser target has no notifications to tell with (`notifications.web.ts`). The board's
 * count is how the radar speaks here.
 */
export const RADAR_TASK = 'kairos-radar-scan';

export async function registerRadarTask(): Promise<void> {}
