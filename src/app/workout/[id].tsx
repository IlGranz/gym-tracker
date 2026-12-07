import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, Muted, Placeholder } from '../../components/ui';
import { WorkoutEditor } from '../../components/WorkoutEditor';
import { fmtDuration, fmtLongDate, fmtSet, fmtTime, fmtVolume } from '../../lib/format';
import { deleteWorkout, getWorkout, markUnsynced, workoutItems, workoutSets } from '../../lib/repo';
import { syncInBackground } from '../../lib/sheets';
import { C } from '../../lib/theme';

/** A finished workout: summary, every set, edit and delete. */
export default function WorkoutDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const workoutId = Number(id);
  const insets = useSafeAreaInsets();
  const [editing, setEditing] = useState(false);
  // Bumped after editing so the read-only view re-reads the database.
  const [version, setVersion] = useState(0);

  const workout = getWorkout(workoutId);
  if (!workout || workout.ended_at == null) {
    return <Placeholder title="Allenamento non trovato" text="Potrebbe essere stato eliminato." />;
  }

  const items = workoutItems(workoutId);
  const sets = workoutSets(workoutId).filter((s) => s.done);
  const volume = sets.reduce((s, x) => s + (x.weight ?? 0) * (x.reps ?? 0), 0);
  void version;

  const stopEditing = () => {
    markUnsynced(workoutId);
    syncInBackground();
    setEditing(false);
    setVersion((v) => v + 1);
  };

  const confirmDelete = () =>
    Alert.alert('Eliminare l’allenamento?', 'L’operazione non si può annullare.', [
      { text: 'Annulla', style: 'cancel' },
      {
        text: 'Elimina',
        style: 'destructive',
        onPress: () => {
          deleteWorkout(workoutId);
          syncInBackground();
          router.back();
        },
      },
    ]);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={insets.top + 56}>
      <Stack.Screen
        options={{
          title: workout.name,
          headerRight: () =>
            editing ? (
              <Button title="Fatto" small onPress={stopEditing} />
            ) : (
              <Button title="Modifica" small variant="secondary" onPress={() => setEditing(true)} />
            ),
        }}
      />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 40 }]} keyboardShouldPersistTaps="handled">
        <Card style={{ marginBottom: 14 }}>
          <Text style={styles.date}>{fmtLongDate(workout.started_at)}</Text>
          <Muted>
            {fmtTime(workout.started_at)} – {fmtTime(workout.ended_at)} · {fmtDuration(workout.ended_at - workout.started_at)}
            {workout.block ? ` · ${workout.block}` : ''}
          </Muted>
          <View style={styles.stats}>
            <Stat value={String(items.length)} label="esercizi" />
            <Stat value={String(sets.length)} label="serie" />
            <Stat value={fmtVolume(volume)} label="volume" />
          </View>
        </Card>

        {editing ? (
          <WorkoutEditor workoutId={workoutId} />
        ) : (
          <View style={{ gap: 12 }}>
            {items.map((item) => {
              const itemSets = sets.filter((s) => s.item_id === item.id);
              return (
                <Card key={item.id}>
                  <Pressable onPress={() => router.push(`/esercizio/${item.exercise_id}`)}>
                    <Text style={styles.exName}>{item.name} ›</Text>
                  </Pressable>
                  {itemSets.map((s) => (
                    <View key={s.id} style={styles.setRow}>
                      <Text style={styles.setNum}>{s.idx + 1}</Text>
                      <Text style={styles.setText}>{fmtSet(s.weight, s.reps, s.rir)}</Text>
                    </View>
                  ))}
                </Card>
              );
            })}
            <Button title="Elimina allenamento" variant="danger" onPress={confirmDelete} />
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

const styles = StyleSheet.create({
  content: { padding: 12 },
  date: { color: C.text, fontSize: 18, fontWeight: '800', marginBottom: 2 },
  stats: { flexDirection: 'row', marginTop: 14 },
  statValue: { color: C.text, fontSize: 20, fontWeight: '800' },
  statLabel: { color: C.muted, fontSize: 12 },
  exName: { color: C.accent, fontSize: 16, fontWeight: '800', marginBottom: 8 },
  setRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4 },
  setNum: { color: C.faint, width: 26, fontSize: 14, fontWeight: '700' },
  setText: { color: C.text, fontSize: 15, fontVariant: ['tabular-nums'] },
});
