import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { fmtClock } from '../lib/format';
import { C, clay, R, S } from '../lib/theme';
import { adjustRest, stopRest, useNow, useRestTimer } from '../lib/timer';
import { QButton, qText } from '../ui/quiete/quiete_native';

/** A light tap under the finger for the timer's buttons. */
const tap = (action: () => void) => () => {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  action();
};

/** How long the "rest finished" state stays visible before the bar hides. */
const FINISHED_LINGER_MS = 4000;

/** Countdown card shown at the bottom of the workout screen while resting. */
export function RestTimerBar() {
  const timer = useRestTimer();
  const now = useNow(250, timer != null);

  const remaining = timer ? (timer.endAt - now) / 1000 : 0;
  const finished = timer != null && remaining <= 0;

  useEffect(() => {
    if (timer && now - timer.endAt > FINISHED_LINGER_MS) stopRest();
  }, [timer, now]);

  if (!timer) return null;

  const progress = Math.min(1, Math.max(0, remaining / timer.duration));

  return (
    <View style={styles.wrap}>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${progress * 100}%` }]} />
      </View>
      <View style={styles.row}>
        <QButton label="−15" small variant="soft" onPress={tap(() => adjustRest(-15))} />
        <View style={styles.center}>
          {finished ? (
            <View style={styles.doneRow}>
              <Ionicons name="checkmark-circle-outline" size={24} color={C.success} />
              <Text style={styles.doneText}>Recupero finito</Text>
            </View>
          ) : (
            <Text style={styles.time}>{fmtClock(Math.ceil(remaining))}</Text>
          )}
          {timer.label && (
            <Text style={styles.label} numberOfLines={1}>
              Prossima: {timer.label}
            </Text>
          )}
        </View>
        <QButton label="+15" small variant="soft" onPress={tap(() => adjustRest(15))} />
        <QButton label={finished ? 'OK' : 'Salta'} small variant="ghost" onPress={tap(stopRest)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginHorizontal: S[4],
    marginBottom: S[2],
    marginTop: S[1],
    paddingHorizontal: S[3],
    paddingTop: S[3],
    paddingBottom: S[3],
    backgroundColor: C.surfaceRaised,
    borderRadius: R.lg,
    ...clay.base,
  },
  track: { height: 6, borderRadius: R.full, backgroundColor: C.surfaceSunken, overflow: 'hidden', ...clay.pressed },
  fill: { height: 6, borderRadius: R.full, backgroundColor: C.accent },
  row: { flexDirection: 'row', alignItems: 'center', paddingTop: S[3], gap: S[2] },
  center: { flex: 1, alignItems: 'center' },
  time: { ...qText.numberMd, fontSize: 32, lineHeight: 36, color: C.ink, fontVariant: ['tabular-nums'] },
  doneRow: { flexDirection: 'row', alignItems: 'center', gap: S[2], minHeight: 36 },
  doneText: { ...qText.headline, color: C.success },
  label: { ...qText.caption, color: C.inkMuted, marginTop: 2 },
});
