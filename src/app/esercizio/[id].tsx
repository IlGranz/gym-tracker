import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { LineChart } from '../../components/LineChart';
import { Card, Muted, Placeholder, SectionTitle } from '../../components/ui';
import { fmtNum, fmtSet, fmtShortDate } from '../../lib/format';
import { getExercise, updateExercise } from '../../lib/repo';
import { computeRecords, exerciseSessions, exerciseSets, type RecordEntry } from '../../lib/stats';
import { C } from '../../lib/theme';

/** Records, progress chart and full history of one exercise. */
export default function ExerciseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const exerciseId = Number(id);
  const [exercise, setExercise] = useState(() => getExercise(exerciseId));

  if (!exercise) return <Placeholder title="Esercizio non trovato" text="" />;

  const records = computeRecords(exerciseSets(exerciseId));
  const sessions = exerciseSessions(exerciseId);
  // Loaded lifts: track estimated 1RM. Body-weight without load: track reps.
  const useE1rm = sessions.some((s) => s.bestE1rm != null);
  const points = sessions
    .map((s) => ({ x: s.started_at, y: useE1rm ? (s.bestE1rm ?? 0) : s.maxReps }))
    .filter((p) => p.y > 0);

  const toggleBodyweight = (value: boolean) => {
    updateExercise(exerciseId, { bodyweight: value ? 1 : 0 });
    setExercise(getExercise(exerciseId));
  };

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: exercise.name }} />

      <View style={styles.grid}>
        <RecordTile label={exercise.bodyweight ? 'Zavorra max' : 'Peso max'} entry={records.maxWeight} unit="kg" />
        <RecordTile label="1RM stimato" entry={records.bestE1rm} unit="kg" round />
        <RecordTile label="Reps max" entry={records.maxReps} />
        <RecordTile label="Miglior serie" entry={records.bestSetVolume} unit="kg" sub="peso × reps" />
      </View>

      <SectionTitle>{useE1rm ? 'Andamento 1RM stimato' : 'Andamento ripetizioni'}</SectionTitle>
      <Card>
        <LineChart points={points} unit={useE1rm ? ' kg' : ''} />
      </Card>
      {useE1rm && (
        <Muted style={{ marginTop: 6, fontSize: 12 }}>
          1RM stimato = peso × (1 + (reps + RIR) / 30). Il RIR conta: 100 × 5 @2 vale come 7 reps a cedimento.
        </Muted>
      )}

      <SectionTitle>Storico</SectionTitle>
      {sessions.length === 0 ? (
        <Muted>Nessuna serie completata.</Muted>
      ) : (
        <View style={{ gap: 10 }}>
          {[...sessions].reverse().map((s) => (
            <Pressable key={s.workout_id} onPress={() => router.push(`/workout/${s.workout_id}`)}>
              <Card style={{ paddingVertical: 12 }}>
                <View style={styles.sessionTop}>
                  <Text style={styles.sessionDate}>{fmtShortDate(s.started_at)}</Text>
                  {s.bestE1rm != null && <Text style={styles.sessionE1rm}>1RM ≈ {fmtNum(Math.round(s.bestE1rm))} kg</Text>}
                </View>
                <Text style={styles.sessionSets}>{s.sets.map((x) => fmtSet(x.weight, x.reps, x.rir)).join('   ')}</Text>
              </Card>
            </Pressable>
          ))}
        </View>
      )}

      <SectionTitle>Impostazioni</SectionTitle>
      <Card style={styles.settingRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.settingTitle}>Corpo libero</Text>
          <Muted style={{ fontSize: 13 }}>Il peso inserito conta come zavorra (es. trazioni, dip)</Muted>
        </View>
        <Switch
          value={exercise.bodyweight === 1}
          onValueChange={toggleBodyweight}
          trackColor={{ true: C.accent, false: C.border }}
          thumbColor={C.text}
        />
      </Card>
    </ScrollView>
  );
}

function RecordTile({
  label,
  entry,
  unit = '',
  round,
  sub,
}: {
  label: string;
  entry: RecordEntry | undefined;
  unit?: string;
  round?: boolean;
  sub?: string;
}) {
  const value = entry ? (round ? Math.round(entry.value) : Math.round(entry.value * 10) / 10) : null;
  return (
    <View style={styles.tile}>
      <Text style={styles.tileLabel}>{label}</Text>
      <Text style={styles.tileValue}>
        {value != null ? fmtNum(value) : '—'}
        {value != null && unit ? <Text style={styles.tileUnit}> {unit}</Text> : null}
      </Text>
      <Text style={styles.tileSub} numberOfLines={1}>
        {entry ? `${fmtSet(entry.set.weight, entry.set.reps, entry.set.rir)} · ${fmtShortDate(entry.set.started_at)}` : (sub ?? '')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 48 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: {
    width: '48%',
    flexGrow: 1,
    backgroundColor: C.card,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: C.border,
  },
  tileLabel: { color: C.muted, fontSize: 12, fontWeight: '700' },
  tileValue: { color: C.gold, fontSize: 24, fontWeight: '800', marginTop: 4 },
  tileUnit: { color: C.muted, fontSize: 14, fontWeight: '600' },
  tileSub: { color: C.faint, fontSize: 11, marginTop: 2 },
  sessionTop: { flexDirection: 'row', justifyContent: 'space-between' },
  sessionDate: { color: C.text, fontSize: 15, fontWeight: '700' },
  sessionE1rm: { color: C.gold, fontSize: 13, fontWeight: '700' },
  sessionSets: { color: C.muted, fontSize: 14, marginTop: 6, lineHeight: 20 },
  settingRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  settingTitle: { color: C.text, fontSize: 15, fontWeight: '700' },
});
