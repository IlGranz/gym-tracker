import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Calendar } from '../../components/Calendar';
import { Card, Muted, SectionTitle } from '../../components/ui';
import { WorkoutListItem } from '../../components/WorkoutListItem';
import { dateKey, fmtLongDate, fmtVolume, MONTHS } from '../../lib/format';
import { listWorkoutSummaries } from '../../lib/stats';
import { C, routineColor } from '../../lib/theme';

export default function HistoryScreen() {
  const [workouts, setWorkouts] = useState(listWorkoutSummaries);
  useFocusEffect(useCallback(() => setWorkouts(listWorkoutSummaries()), []));

  const [month, setMonth] = useState(() => new Date());
  const [selected, setSelected] = useState<string | null>(null);

  const dots = useMemo(() => {
    const map = new Map<string, string[]>();
    // Oldest first, so dots appear in the order the workouts happened.
    for (const w of [...workouts].reverse()) {
      const key = dateKey(w.started_at);
      map.set(key, [...(map.get(key) ?? []), routineColor(w.routine_position)]);
    }
    return map;
  }, [workouts]);

  const inMonth = workouts.filter((w) => {
    const d = new Date(w.started_at);
    return d.getFullYear() === month.getFullYear() && d.getMonth() === month.getMonth();
  });
  const shown = selected ? workouts.filter((w) => dateKey(w.started_at) === selected) : inMonth;

  const changeMonth = (delta: -1 | 1) => {
    setMonth((m) => new Date(m.getFullYear(), m.getMonth() + delta, 1));
    setSelected(null);
  };

  const monthName = MONTHS[month.getMonth()];

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Card>
        <Calendar month={month} dots={dots} selected={selected} onSelect={setSelected} onMonthChange={changeMonth} />
      </Card>

      <View style={styles.stats}>
        <Stat value={String(inMonth.length)} label="allenamenti" />
        <Stat value={String(inMonth.reduce((s, w) => s + w.sets, 0))} label="serie" />
        <Stat value={fmtVolume(inMonth.reduce((s, w) => s + w.volume, 0))} label="volume" />
      </View>

      <SectionTitle>
        {selected ? fmtLongDate(new Date(`${selected}T12:00:00`).getTime()) : `Allenamenti di ${monthName}`}
      </SectionTitle>
      {shown.length === 0 ? (
        <Muted>{selected ? 'Nessun allenamento in questo giorno.' : 'Nessun allenamento in questo mese.'}</Muted>
      ) : (
        <View style={{ gap: 10 }}>
          {shown.map((w) => (
            <WorkoutListItem key={w.id} w={w} />
          ))}
        </View>
      )}
    </ScrollView>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 40 },
  stats: { flexDirection: 'row', gap: 10, marginTop: 12 },
  stat: { flex: 1, backgroundColor: C.card, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: C.border },
  statValue: { color: C.text, fontSize: 20, fontWeight: '800' },
  statLabel: { color: C.muted, fontSize: 12, marginTop: 2 },
});
