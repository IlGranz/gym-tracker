import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { fmtClock } from '../lib/format';
import { C } from '../lib/theme';
import { adjustRest, stopRest, useNow, useRestTimer } from '../lib/timer';

/** How long the "rest finished" state stays visible before the bar hides. */
const FINISHED_LINGER_MS = 4000;

/** Countdown bar shown at the bottom of the workout screen while resting. */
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
    <View style={[styles.wrap, finished && styles.wrapDone]}>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${progress * 100}%` }]} />
      </View>
      <View style={styles.row}>
        <Pressable style={styles.adj} onPress={() => adjustRest(-15)} hitSlop={8}>
          <Text style={styles.adjText}>−15</Text>
        </Pressable>
        <View style={styles.center}>
          <Text style={[styles.time, finished && { color: C.success }]}>
            {finished ? 'Recupero finito' : fmtClock(Math.ceil(remaining))}
          </Text>
          {timer.label && <Text style={styles.label} numberOfLines={1}>Prossima: {timer.label}</Text>}
        </View>
        <Pressable style={styles.adj} onPress={() => adjustRest(15)} hitSlop={8}>
          <Text style={styles.adjText}>+15</Text>
        </Pressable>
        <Pressable style={styles.skip} onPress={stopRest} hitSlop={8}>
          <Text style={styles.skipText}>{finished ? 'OK' : 'Salta'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: C.card2,
    borderTopWidth: 1,
    borderColor: C.border,
    paddingBottom: 10,
  },
  wrapDone: { backgroundColor: C.successBg },
  track: { height: 4, backgroundColor: C.border },
  fill: { height: 4, backgroundColor: C.accent },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingTop: 10, gap: 8 },
  center: { flex: 1, alignItems: 'center' },
  time: { color: C.text, fontSize: 28, fontWeight: '800', fontVariant: ['tabular-nums'] },
  label: { color: C.muted, fontSize: 12, marginTop: 2 },
  adj: { backgroundColor: C.card, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 12 },
  adjText: { color: C.text, fontSize: 15, fontWeight: '700' },
  skip: { backgroundColor: C.accent, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 14 },
  skipText: { color: C.accentText, fontSize: 15, fontWeight: '800' },
});
