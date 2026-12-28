import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card, Muted, Placeholder, valueText } from '../../components/ui';
import { useActiveBarSpace } from '../../components/ActiveWorkoutBar';
import { WorkoutEditor } from '../../components/WorkoutEditor';
import { fmtDuration, fmtLongDate, fmtSet, fmtTime, fmtVolume } from '../../lib/format';
import { deleteWorkout, getWorkout, workoutItems, workoutSets } from '../../lib/repo';
import { setsVolume } from '../../lib/stats';
import { syncInBackground } from '../../lib/sheets';
import { C, S, themed } from '../../lib/theme';
import { QDeleteButton, QTopBarAction, qFont, qText, useQ } from 'quiete';
import { useTopBarSpace } from '../../components/AppHeader';

/** A finished workout: summary, every set, edit and delete. */
export default function WorkoutDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const workoutId = Number(id);
  const insets = useSafeAreaInsets();
  const topSpace = useTopBarSpace();
  const { haptic } = useQ();
  const barSpace = useActiveBarSpace();
  const [editing, setEditing] = useState(false);
  // Bumped after editing so the read-only view re-reads the database.
  const [version, setVersion] = useState(0);

  const workout = getWorkout(workoutId);
  if (!workout || workout.ended_at == null) {
    return <Placeholder title="Allenamento non trovato" text="Potrebbe essere stato eliminato." />;
  }

  const items = workoutItems(workoutId);
  const sets = workoutSets(workoutId).filter((s) => s.done);
  // Warm-ups are listed but not counted.
  const working = sets.filter((s) => !s.warmup);
  const volume = setsVolume(working);
  void version;

  // Every change in the editor already marks the workout to be sent again.
  const stopEditing = () => {
    syncInBackground();
    setEditing(false);
    setVersion((v) => v + 1);
  };

  const remove = () => {
    deleteWorkout(workoutId);
    syncInBackground();
    router.back();
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <Stack.Screen
        options={{
          title: workout.name,
          headerRight: () =>
            editing ? (
              <QTopBarAction label="Fatto" variant="primary" onPress={stopEditing} />
            ) : (
              <QTopBarAction label="Modifica" variant="soft" onPress={() => setEditing(true)} />
            ),
        }}
      />
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: topSpace, paddingBottom: insets.bottom + S[6] + barSpace }]} keyboardShouldPersistTaps="handled">
        <Card style={{ marginBottom: S[5] }}>
          <Text style={styles.date}>{fmtLongDate(workout.started_at)}</Text>
          <Muted>
            {fmtTime(workout.started_at)} – {fmtTime(workout.ended_at)} · {fmtDuration(workout.ended_at - workout.started_at)}
            {workout.block ? ` · ${workout.block}` : ''}
          </Muted>
          <View style={styles.stats}>
            <Stat value={String(items.length)} label="esercizi" />
            <Stat value={String(working.length)} label="serie" />
            <Stat value={fmtVolume(volume)} label="volume" />
          </View>
        </Card>

        {editing ? (
          <WorkoutEditor workoutId={workoutId} />
        ) : (
          <View style={{ gap: S[4] }}>
            {items.map((item) => {
              const itemSets = sets.filter((s) => s.item_id === item.id);
              return (
                <Card key={item.id}>
                  <Pressable onPress={() => { haptic('light'); router.push(`/esercizio/${item.exercise_id}`); }} style={styles.exRow} accessibilityRole="link">
                    <Text style={styles.exName}>{item.name}</Text>
                    <Ionicons name="chevron-forward" size={18} color={C.inkMuted} />
                  </Pressable>
                  {itemSets.map((s) => (
                    <View key={s.id} style={styles.setRow}>
                      <Text style={[styles.setNum, s.warmup ? { color: C.inkMuted } : null]}>
                        {s.warmup ? 'W' : itemSets.filter((o) => !o.warmup).indexOf(s) + 1}
                      </Text>
                      <Text style={styles.setText}>{fmtSet(s.weight, s.reps, s.rir)}</Text>
                    </View>
                  ))}
                </Card>
              );
            })}
            <View style={styles.delete}>
              <QDeleteButton label="Elimina allenamento" confirmLabel="Conferma" cancelLabel="Annulla" onConfirm={remove} />
            </View>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  content: { padding: S[4] },
  date: { ...qText.headline, color: C.ink, marginBottom: 2 },
  stats: { flexDirection: 'row', marginTop: S[4] },
  statValue: { ...valueText, color: C.ink, fontVariant: ['tabular-nums'] },
  statLabel: { ...qText.caption, color: C.inkMuted },
  exRow: { flexDirection: 'row', alignItems: 'center', gap: S[1], marginBottom: S[2], minHeight: 32 },
  exName: { ...qText.headline, color: C.ink, flexShrink: 1 },
  setRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: S[1] },
  setNum: { ...qText.callout, ...qFont('700'), color: C.inkMuted, width: 26 },
  setText: { ...qText.body, color: C.ink, fontVariant: ['tabular-nums'] },
  delete: { alignItems: 'center', marginTop: S[2] },
}));
