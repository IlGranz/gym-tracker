import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RestTimerBar } from '../components/RestTimerBar';
import { Button, Placeholder } from '../components/ui';
import { WorkoutEditor } from '../components/WorkoutEditor';
import { fmtClock } from '../lib/format';
import { activeWorkout, deleteWorkout, finishWorkout, workoutSets } from '../lib/repo';
import { C } from '../lib/theme';
import { startRest, stopRest, useNow } from '../lib/timer';

/** The workout in progress. */
export default function WorkoutScreen() {
  const [workout] = useState(activeWorkout);
  const now = useNow(1000, workout != null);
  const insets = useSafeAreaInsets();

  if (!workout) {
    return <Placeholder title="Nessun allenamento in corso" text="Inizia una scheda dalla schermata Allenamento." />;
  }

  const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const finish = () => {
    const done = workoutSets(workout.id).filter((s) => s.done).length;
    if (done === 0) {
      Alert.alert('Nessuna serie completata', 'Vuoi scartare questo allenamento?', [
        { text: 'Annulla', style: 'cancel' },
        { text: 'Scarta', style: 'destructive', onPress: discardNow },
      ]);
      return;
    }
    Alert.alert('Terminare l’allenamento?', 'Le serie non completate verranno eliminate.', [
      { text: 'Annulla', style: 'cancel' },
      {
        text: 'Termina',
        onPress: () => {
          finishWorkout(workout.id);
          stopRest();
          leave();
        },
      },
    ]);
  };

  const discardNow = () => {
    deleteWorkout(workout.id);
    stopRest();
    leave();
  };

  const discard = () =>
    Alert.alert('Scartare l’allenamento?', 'Tutte le serie di questa sessione verranno eliminate.', [
      { text: 'Annulla', style: 'cancel' },
      { text: 'Scarta', style: 'destructive', onPress: discardNow },
    ]);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={insets.top + 56}>
      <Stack.Screen
        options={{
          title: workout.name,
          headerRight: () => <Button title="Fine" small onPress={finish} />,
        }}
      />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <WorkoutEditor
          workoutId={workout.id}
          onSetCompleted={({ item, nextLabel }) => startRest(item.rest_sec, nextLabel)}
          header={(stats) => (
            <View style={styles.stats}>
              <Stat label="Durata" value={fmtClock((now - workout.started_at) / 1000)} />
              <Stat label="Serie" value={`${stats.done}/${stats.total}`} />
              {workout.block ? <Stat label="Blocco" value={workout.block} /> : null}
            </View>
          )}
          footer={<Button title="Scarta allenamento" variant="danger" onPress={discard} />}
        />
      </ScrollView>
      <View style={{ paddingBottom: insets.bottom }}>
        <RestTimerBar />
      </View>
    </KeyboardAvoidingView>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 12, paddingBottom: 40 },
  stats: { flexDirection: 'row', gap: 10 },
  stat: { flex: 1, backgroundColor: C.card, borderRadius: 12, padding: 10, borderWidth: 1, borderColor: C.border },
  statValue: { color: C.text, fontSize: 18, fontWeight: '800', fontVariant: ['tabular-nums'] },
  statLabel: { color: C.muted, fontSize: 12, marginTop: 2 },
});
