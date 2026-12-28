import { GymEmpty } from '../../components/GymMascot';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated from 'react-native-reanimated';
import { Calendar } from '../../components/Calendar';
import { useActiveBarSpace } from '../../components/ActiveWorkoutBar';
import { breath, Card, SectionTitle, valueText } from '../../components/ui';
import { WorkoutListItem } from '../../components/WorkoutListItem';
import { dateKey, fmtLongDate, fmtVolume, MONTHS } from '../../lib/format';
import { listWorkoutSummaries } from '../../lib/stats';
import { useFreshData } from '../../lib/useFreshData';
import { C, clay, clayInset, R, routineColor, S, themed } from '../../lib/theme';
import { QClayInset, qTabBarSpace, qText } from 'quiete';
import { useTopBarSpace } from '../../components/AppHeader';

export default function HistoryScreen() {
  const insets = useSafeAreaInsets();
  const topSpace = useTopBarSpace();
  const barSpace = useActiveBarSpace();
  // Re-read on focus only when something was written since.
  const workouts = useFreshData(listWorkoutSummaries);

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
    <ScrollView contentContainerStyle={[styles.content, { paddingTop: topSpace, paddingBottom: qTabBarSpace(insets.bottom) + barSpace }]}>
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
      {workouts.length === 0 && !selected ? (
        <GymEmpty variant="storico" title="Nessun allenamento salvato" text="Salva il tuo primo allenamento per ritrovarlo sul calendario." />
      ) : shown.length === 0 ? (
        <GymEmpty
          variant="storico"
          title={selected ? 'Nessun allenamento in questo giorno' : 'Nessun allenamento in questo mese'}
          text={selected ? 'Scegli un altro giorno sul calendario.' : 'Scorri i mesi per ritrovare gli altri.'}
        />
      ) : (
        <View style={{ gap: S[4] }}>
          {shown.map((w, i) => (
            <Animated.View key={w.id} entering={breath(i)}>
              <WorkoutListItem w={w} />
            </Animated.View>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.stat}>
      <QClayInset shadow={clayInset.base} radius={R.lg} />
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  content: { padding: S[4], paddingBottom: S[6] },
  stats: { flexDirection: 'row', gap: S[4], marginTop: S[5] },
  stat: { flex: 1, backgroundColor: C.surface, borderRadius: R.lg, paddingVertical: S[3], paddingHorizontal: S[4], ...clay.base },
  statValue: { ...valueText, color: C.ink, fontVariant: ['tabular-nums'] },
  statLabel: { ...qText.caption, color: C.inkMuted, marginTop: 2 },
}));
