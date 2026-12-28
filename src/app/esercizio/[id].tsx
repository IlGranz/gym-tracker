import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useActiveBarSpace } from '../../components/ActiveWorkoutBar';
import { GymEmpty } from '../../components/GymMascot';
import { LineChart } from '../../components/LineChart';
import { Card, Muted, Placeholder, SectionTitle, valueText } from '../../components/ui';
import { fmtNum, fmtSet, fmtShortDate } from '../../lib/format';
import { getExercise, updateExercise } from '../../lib/repo';
import { computeRecords, exerciseSessions, exerciseSets, type RecordEntry } from '../../lib/stats';
import { C, clay, clayInset, R, S, themed } from '../../lib/theme';
import { QClayInset, qFont, QSwitch, qText } from 'quiete';
import { useTopBarSpace } from '../../components/AppHeader';

/** Records, progress chart and full history of one exercise. */
export default function ExerciseScreen() {
  const insets = useSafeAreaInsets();
  const topSpace = useTopBarSpace();
  const barSpace = useActiveBarSpace();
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
    <ScrollView contentContainerStyle={[styles.content, { paddingTop: topSpace, paddingBottom: insets.bottom + S[6] + barSpace }]}>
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
        <Muted style={{ marginTop: S[2] }}>
          1RM stimato = peso × (1 + (reps + RIR) / 30). Il RIR conta: 100 × 5 @2 vale come 7 reps a cedimento.
        </Muted>
      )}

      <SectionTitle>Storico</SectionTitle>
      {sessions.length === 0 ? (
        <GymEmpty variant="pose" title="Nessuna serie completata" text="Quando ne completi una la trovi qui." />
      ) : (
        <View style={{ gap: S[4] }}>
          {[...sessions].reverse().map((s) => (
            <Card key={s.workout_id} onPress={() => router.push(`/workout/${s.workout_id}`)}>
                <View style={styles.sessionTop}>
                  <Text style={styles.sessionDate}>{fmtShortDate(s.started_at)}</Text>
                  {s.bestE1rm != null && <Text style={styles.sessionE1rm}>1RM ≈ {fmtNum(Math.round(s.bestE1rm))} kg</Text>}
                </View>
                <Text style={styles.sessionSets}>{s.sets.map((x) => fmtSet(x.weight, x.reps, x.rir)).join('   ')}</Text>
            </Card>
          ))}
        </View>
      )}

      <SectionTitle>Impostazioni</SectionTitle>
      <Card style={styles.settingRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.settingTitle}>Corpo libero</Text>
          <Muted>Il peso inserito conta come zavorra (es. trazioni, dip)</Muted>
        </View>
        <QSwitch value={exercise.bodyweight === 1} onValueChange={toggleBodyweight} label="Corpo libero" />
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
      <QClayInset shadow={clayInset.base} radius={R.lg} />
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

const styles = themed(() => StyleSheet.create({
  content: { padding: S[4], paddingBottom: S[6] },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: S[4] },
  tile: {
    width: '45%',
    flexGrow: 1,
    backgroundColor: C.surface,
    borderRadius: R.lg,
    paddingVertical: S[3],
    paddingHorizontal: S[4],
    ...clay.base,
  },
  tileLabel: { ...qText.caption, ...qFont('700'), color: C.inkMuted },
  tileValue: { ...valueText, color: C.accentInk, marginTop: S[1] - 3, fontVariant: ['tabular-nums'] },
  tileUnit: { ...qText.callout, ...qFont('600'), color: C.inkMuted },
  tileSub: { ...qText.caption, fontSize: 11, lineHeight: 14, color: C.inkMuted, marginTop: 2 },
  sessionTop: { flexDirection: 'row', justifyContent: 'space-between' },
  sessionDate: { ...qText.headline, color: C.ink },
  sessionE1rm: { ...qText.caption, ...qFont('700'), color: C.accentInk, fontVariant: ['tabular-nums'] },
  sessionSets: { ...qText.callout, color: C.inkMuted, marginTop: S[2], fontVariant: ['tabular-nums'] },
  settingRow: { flexDirection: 'row', alignItems: 'center', gap: S[3], minHeight: 56 },
  settingTitle: { ...qText.headline, color: C.ink },
}));
