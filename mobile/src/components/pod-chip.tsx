import { router } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { type MenuItem, OverflowMenu } from '@/components/overflow-menu';
import { usePod } from '@/hooks/use-pod';
import { useSync } from '@/hooks/use-sync';
import { t } from '@/i18n';
import { shortWhen } from '@/lib/format';
import { type Colors, S, themed, useColors } from '@/theme';

// The gauge in the header of Trips and Settings, the way Garmin Connect shows its watch:
// the connection and the sync at a glance, from any screen. The ring is the
// gauge's round face, its colour the state; a spinner while something is
// going on. A tap syncs - see onPress.
type Status = { title: string; detail: string | null; ring: string; busy: boolean; bad?: boolean };

function status(pod: ReturnType<typeof usePod>, sync: ReturnType<typeof useSync>, C: Colors): Status {
  const synced = sync.lastSync ? t('Synced {when}', { when: shortWhen(sync.lastSync) }) : null;
  if (!pod.creds) return { title: t('Set up the gauge'), detail: null, ring: C.dim, busy: false };
  if (pod.state === 'connecting') return { title: t('Connecting…'), detail: synced, ring: C.dim, busy: true };
  // Why the last connect failed, until the next one: WiFi off, not found.
  if (pod.state === 'idle' && pod.error)
    return { title: t('Not connected'), detail: pod.error, ring: C.bad, busy: false, bad: true };
  if (pod.state === 'idle') return { title: t('Not connected'), detail: synced, ring: C.dim, busy: false };
  if (sync.progress) {
    const p = sync.progress;
    // Of the whole pull, not the file: what is left of the sync.
    const pct = p.total > 0 ? Math.min(99, Math.floor((p.got / p.total) * 100)) : 0;
    // The word up as the title, the figures alone below: "Synchronizace
    // 15/16 · 43 %" was wider than the chip, and lost its "%" (2026-11-08).
    // Connected goes without saying while it syncs.
    return {
      title: t('Syncing'),
      detail: `${p.at}/${p.of} · ${pct} %`,
      ring: C.good,
      busy: true,
    };
  }
  if (sync.phase !== 'idle') return { title: t('Connected'), detail: t('Checking…'), ring: C.good, busy: true };
  if (sync.err) return { title: t('Connected'), detail: t('Sync failed'), ring: C.bad, busy: false, bad: true };
  return { title: t('Connected'), detail: synced, ring: C.good, busy: false };
}

// `compact`: the ring alone, for a header whose title needs the room (a
// drive's date); the words stay in the accessibility label.
// `statusOnly`: no tap, for Gauge settings - that screen holds the
// connection itself, and a sync started there dropped it at its end.
export function PodChip({ compact = false, statusOnly = false }: { compact?: boolean; statusOnly?: boolean }) {
  const pod = usePod();
  const C = useColors();
  const styles = useStyles();
  const sync = useSync();
  const { title, detail, ring, busy, bad } = status(pod, sync, C);

  // A tap syncs, where it is: connecting starts the sync, and the phone
  // leaves the gauge's WiFi once it is done (use-sync.tsx). So:
  // - no gauge yet: Gauge settings, which sets one up;
  // - not connected: connect;
  // - connected, the last sync failed: try it again;
  // - connected and synced (staying on, "Disconnect after syncing" off):
  //   Gauge settings, the gauge's own screen;
  // - connecting or syncing: nothing - the spinner says it is on its way.
  const onPress = () => {
    if (!pod.creds) router.push('/gauge-settings');
    else if (pod.state === 'idle') pod.connect();
    else if (pod.state !== 'connected' || sync.phase !== 'idle') return;
    else if (sync.err) sync.sync();
    else router.push('/gauge-settings');
  };

  return (
    <Pressable
      onPress={onPress}
      disabled={statusOnly}
      hitSlop={8}
      accessibilityRole={statusOnly ? 'text' : 'button'}
      accessibilityLabel={t('Gauge: {status}', { status: `${title}${detail ? `, ${detail}` : ''}` })}
      style={({ pressed }) => [styles.chip, pressed && { opacity: 0.6 }]}>
      <View style={styles.face}>
        {busy ? <ActivityIndicator size="small" color={C.accent} /> : <View style={[styles.ring, { borderColor: ring }]} />}
      </View>
      {compact ? null : (
        <View>
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          {detail ? (
            <Text style={[styles.detail, bad && { color: C.bad }]} numberOfLines={1}>
              {detail}
            </Text>
          ) : null}
        </View>
      )}
    </Pressable>
  );
}

/** A header's right side: the gauge, then the ⋮ menu if there is one. */
export function HeaderActions({
  items = [],
  compact = false,
  statusOnly = false,
}: {
  items?: MenuItem[];
  compact?: boolean;
  statusOnly?: boolean;
}) {
  const styles = useStyles();
  return (
    <View style={styles.actions}>
      <PodChip compact={compact} statusOnly={statusOnly} />
      <OverflowMenu items={items} />
    </View>
  );
}

const useStyles = themed((C) =>
  StyleSheet.create({
    actions: { flexDirection: 'row', alignItems: 'center', gap: S.xs, marginRight: S.xs },
    chip: { flexDirection: 'row', alignItems: 'center', gap: S.sm, paddingHorizontal: S.sm, maxWidth: 170 },
    face: { width: 22, height: 22, alignItems: 'center', justifyContent: 'center' },
    ring: { width: 18, height: 18, borderRadius: 9, borderWidth: 3 },
    title: { color: C.text, fontSize: 13, fontWeight: '600' },
    detail: { color: C.dim, fontSize: 11 },
  }),
);
