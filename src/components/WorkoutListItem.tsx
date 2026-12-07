import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { fmtDuration, fmtShortDate, fmtTime, fmtVolume } from '../lib/format';
import type { WorkoutSummary } from '../lib/stats';
import { C, routineColor } from '../lib/theme';

/** One finished workout in a list; opens its detail screen. */
export function WorkoutListItem({ w }: { w: WorkoutSummary }) {
  return (
    <Pressable
      onPress={() => router.push(`/workout/${w.id}`)}
      style={({ pressed }) => [styles.item, { borderLeftColor: routineColor(w.routine_position), opacity: pressed ? 0.7 : 1 }]}
    >
      <View style={styles.top}>
        <Text style={styles.name}>{w.name}</Text>
        <Text style={styles.date}>
          {fmtShortDate(w.started_at)} · {fmtTime(w.started_at)}
        </Text>
      </View>
      <Text style={styles.meta}>
        {fmtDuration(w.ended_at - w.started_at)} · {w.exercises} esercizi · {w.sets} serie
        {w.volume > 0 ? ` · ${fmtVolume(w.volume)}` : ''}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  item: {
    backgroundColor: C.card,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: C.border,
    borderLeftWidth: 4,
  },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 },
  name: { color: C.text, fontSize: 16, fontWeight: '800', flexShrink: 1 },
  date: { color: C.muted, fontSize: 13 },
  meta: { color: C.muted, fontSize: 13, marginTop: 4 },
});
