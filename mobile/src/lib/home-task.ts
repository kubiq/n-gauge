// The home server sync in the background (asked 2026-11-06): with the app
// closed, every hour by default (Settings: 1, 2 or 4 h) but not at night -
// and not at all with Settings' switch off - Android's WorkManager runs it
// (expo-background-task; 15 minutes is the shortest it allows, and it waits
// for a network). The same sync as the app's (home-sync.ts), into the same
// inbox - so a drive the gauge uploaded as the car started is on the phone
// by the time it is opened.
//
// Android runs a rarely opened app's background work about once a day
// (standby bucket "rare", seen 2026-12-09: "it pulls almost never") - unless
// its battery use is "unrestricted", which Settings offers.
//
// Defined at module scope, as TaskManager wants: imported by the root layout,
// so it is there however the JS starts - the app opened or the task woken.

import PodWifi from '@modules/pod-wifi';
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { AppState } from 'react-native';

import { updateKnownBeacons } from './beacon';
import { loadHome } from './home';
import { syncFromHome } from './home-sync';
import { saveNewLogs } from './share';
import {
  type HomeTaskRun,
  loadAutoSave,
  loadHomeBackground,
  loadHomeEvery,
  loadHomeMobileData,
  loadHomeTaskEvery,
  saveHomeTaskEvery,
  saveHomeTaskRun,
} from './store';

const TASK = 'home-server-sync';
// Not at night, phone time (asked 2026-11-06: no drives then, so nothing
// new to pull). WorkManager has no time windows: it still wakes the task
// at night, and the task goes back to sleep at once - no network, no work.
const NIGHT_FROM_H = 23;
const NIGHT_TO_H = 6;

async function look(): Promise<Omit<HomeTaskRun, 'at'>> {
  const h = new Date().getHours();
  if (h >= NIGHT_FROM_H || h < NIGHT_TO_H) return { said: 'night' };
  // Open in front, the app syncs by itself (use-sync.tsx) and shows it.
  if (AppState.currentState === 'active') return { said: 'open' };
  if (!loadHomeMobileData() && PodWifi.onMobileData()) return { said: 'mobile' };
  const r = await syncFromHome();
  if (r.state !== 'done') return { said: r.state };
  if (r.files) {
    // The beacon's "a drive is waiting" note goes, now it is here.
    await updateKnownBeacons().catch(() => undefined);
    if (loadAutoSave()) await saveNewLogs().catch(() => undefined);
  }
  return { said: 'done', files: r.files };
}

TaskManager.defineTask(TASK, async () => {
  try {
    const r = await look();
    if (r.said !== 'night') saveHomeTaskRun({ at: Date.now(), ...r });
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch (e) {
    console.warn('background home sync', e);
    saveHomeTaskRun({ at: Date.now(), said: 'failed' });
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

/**
 * Every loadHomeEvery() minutes while a home server is set up (the gauge's
 * Upload card) and the Settings switch is on; off otherwise. Registered
 * again when the interval changed: WorkManager keeps the one it was given.
 */
export async function scheduleHomeTask(): Promise<void> {
  const on = !!(await loadHome()) && loadHomeBackground();
  const registered = await TaskManager.isTaskRegisteredAsync(TASK);
  if (!on) {
    if (registered) await BackgroundTask.unregisterTaskAsync(TASK);
    return;
  }
  const every = loadHomeEvery();
  if (registered && loadHomeTaskEvery() === every) return;
  if (registered) await BackgroundTask.unregisterTaskAsync(TASK);
  await BackgroundTask.registerTaskAsync(TASK, { minimumInterval: every });
  saveHomeTaskEvery(every);
}
