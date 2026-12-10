import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { fmtDuration, fmtShortDate, fmtTime, fmtVolume } from '../lib/format';
import type { WorkoutSummary } from '../lib/stats';
import { C, routineColor, S, themed } from '../lib/theme';
import { QCard, qText } from 'quiete';

/** One finished workout in a list; opens its detail screen. */
export function WorkoutListItem({ w }: { w: WorkoutSummary }) {
  return (
    <QCard onPress={() => router.push(`/workout/${w.id}`)}>
      <View style={styles.top}>
        <View style={styles.nameRow}>
          <View style={[styles.dot, { backgroundColor: routineColor(w.routine_position) }]} />
          <Text style={styles.name}>{w.name}</Text>
        </View>
        <Text style={styles.date}>
          {fmtShortDate(w.started_at)} · {fmtTime(w.started_at)}
        </Text>
      </View>
      <Text style={styles.meta}>
        {fmtDuration(w.ended_at - w.started_at)} · {w.exercises} esercizi · {w.sets} serie
        {w.volume > 0 ? ` · ${fmtVolume(w.volume)}` : ''}
      </Text>
    </QCard>
  );
}

const styles = themed(() => StyleSheet.create({
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: S[2] },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: S[2], flexShrink: 1 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  name: { ...qText.headline, color: C.ink, flexShrink: 1 },
  date: { ...qText.caption, color: C.inkMuted },
  meta: { ...qText.caption, color: C.inkMuted, marginTop: S[1] },
}));
