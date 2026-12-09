import PodWifi from '@modules/pod-wifi';
import { useEffect, useState } from 'react';
import { AppState, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { Button, Card, Note } from '@/components/ui';
import { t, tn } from '@/i18n';
import { loadBeaconAutoSync, loadBeaconNotify, setBeaconAutoSync, setBeaconNotify } from '@/lib/beacon';
import { shortWhen } from '@/lib/format';
import { scheduleHomeTask } from '@/lib/home-task';
import {
  HOME_EVERY_CHOICES,
  type HomeTaskRun,
  loadDisconnectAfterSync,
  loadHomeBackground,
  loadHomeEvery,
  loadHomeMobileData,
  loadHomeTaskRun,
  saveDisconnectAfterSync,
  saveHomeBackground,
  saveHomeEvery,
  saveHomeMobileData,
} from '@/lib/store';
import { S, themed, useColors } from '@/theme';

function lastRun(r: HomeTaskRun | null): string {
  if (!r) return t('Not run in the background yet.');
  const when = shortWhen(r.at);
  switch (r.said) {
    case 'done':
      return r.files
        ? tn(r.files, 'Last background look {when}: 1 new file.', 'Last background look {when}: {n} new files.', { when })
        : t('Last background look {when}: nothing new.', { when });
    case 'away':
      return t('Last background look {when}: the server was not reachable.', { when });
    case 'mobile':
      return t('Last background look {when}: skipped on mobile data.', { when });
    case 'failed':
      return t('Last background look {when}: it failed.', { when });
    default:
      return t('Last background look {when}.', { when });
  }
}

// Whether the phone leaves the gauge's WiFi once the new logs are on it
// (use-sync.tsx) - on by default, so the maps and place names have internet.
// And the gauge's beacon (beacon.ts): a note when it has a drive the phone
// does not, and syncing it when the app opens - both off by default, as they
// need location.
export function ConnectionCard() {
  const [on, setOn] = useState(loadDisconnectAfterSync);
  const [background, setBackground] = useState(loadHomeBackground);
  const [every, setEvery] = useState(loadHomeEvery);
  const [mobile, setMobile] = useState(loadHomeMobileData);
  const [run, setRun] = useState(loadHomeTaskRun);
  const [unrestricted, setUnrestricted] = useState(() => PodWifi.batteryUnrestricted());
  const [notify, setNotify] = useState(loadBeaconNotify);
  const [autoSync, setAutoSync] = useState(loadBeaconAutoSync);
  const C = useColors();
  const styles = useStyles();
  const change = (v: boolean) => {
    saveDisconnectAfterSync(v);
    setOn(v);
  };
  const changeNotify = async (v: boolean) => {
    if (!(await setBeaconNotify(v))) return;
    setNotify(v);
    if (!v) {
      setBeaconAutoSync(false);
      setAutoSync(false);
    }
  };
  const changeAutoSync = (v: boolean) => {
    setBeaconAutoSync(v);
    setAutoSync(v);
  };
  const changeBackground = (v: boolean) => {
    saveHomeBackground(v);
    setBackground(v);
    scheduleHomeTask().catch((e) => console.warn('home task', e));
  };
  const changeEvery = (m: number) => {
    saveHomeEvery(m);
    setEvery(m);
    scheduleHomeTask().catch((e) => console.warn('home task', e));
  };
  const changeMobile = (v: boolean) => {
    saveHomeMobileData(v);
    setMobile(v);
  };
  const askUnrestricted = () => {
    try {
      PodWifi.askBatteryUnrestricted();
    } catch (e) {
      console.warn('battery', e);
    }
  };
  // Back from Android's prompt: whether it was allowed, and a newer last run.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') return;
      setUnrestricted(PodWifi.batteryUnrestricted());
      setRun(loadHomeTaskRun());
    });
    return () => sub.remove();
  }, []);
  return (
    <Card title={t('Gauge connection')}>
      <View style={styles.row}>
        <Text style={styles.label}>{t('Disconnect after syncing')}</Text>
        <Switch value={on} onValueChange={change} trackColor={{ true: C.accent }} />
      </View>
      <Note>
        {t(
          'Once the new logs are on the phone, it leaves the gauge’s WiFi and is back on the internet. Not while the gauge’s settings or the log key are open.',
        )}
      </Note>
      <View style={styles.row}>
        <Text style={styles.label}>{t('Sync with the home server in the background')}</Text>
        <Switch value={background} onValueChange={changeBackground} trackColor={{ true: C.accent }} />
      </View>
      {background && (
        <>
          <View style={styles.chips}>
            {HOME_EVERY_CHOICES.map((m) => (
              <Pressable
                key={m}
                onPress={() => changeEvery(m)}
                hitSlop={4}
                style={[styles.chip, every === m && styles.chipOn]}>
                <Text style={[styles.chipText, every === m && styles.chipTextOn]}>{t('{n} h', { n: m / 60 })}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>{t('On mobile data too')}</Text>
            <Switch value={mobile} onValueChange={changeMobile} trackColor={{ true: C.accent }} />
          </View>
        </>
      )}
      <Note>
        {t('With the app closed, by day - a short look, and what is new. Off, the phone syncs only while the app is open.')}
      </Note>
      {background && <Note>{lastRun(run)}</Note>}
      {background && !unrestricted && (
        <>
          <Button title={t('Let it run in the background')} kind="plain" onPress={askUnrestricted} />
          <Note>
            {t(
              'Android runs a seldom opened app’s background work about once a day. With its battery use unrestricted, it runs when asked - the look itself is a few seconds an hour.',
            )}
          </Note>
        </>
      )}
      <View style={styles.row}>
        <Text style={styles.label}>{t('Tell me about new drives')}</Text>
        <Switch value={notify} onValueChange={changeNotify} trackColor={{ true: C.accent }} />
      </View>
      {notify && (
        <View style={styles.row}>
          <Text style={styles.label}>{t('Sync them when the app opens')}</Text>
          <Switch value={autoSync} onValueChange={changeAutoSync} trackColor={{ true: C.accent }} />
        </View>
      )}
      <Note>
        {t(
          'Parked, the gauge’s WiFi says which drive it has last. The phone hears it in its WiFi scans, without connecting, and tells you of a drive it does not have yet - about every 15 minutes. Needs location “all the time”: Android shows WiFi scans only with it.',
        )}
      </Note>
    </Card>
  );
}

const useStyles = themed((C) =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: S.md },
    label: { color: C.text, fontSize: 15, flexShrink: 1 },
    chips: { flexDirection: 'row', gap: S.sm },
    chip: {
      minWidth: 48,
      minHeight: 36,
      paddingHorizontal: S.sm,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: C.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    chipOn: { borderColor: C.accent },
    chipText: { color: C.dim, fontSize: 14 },
    chipTextOn: { color: C.accent, fontWeight: '700' },
  }),
);
