import * as Haptics from 'expo-haptics';
import { router, Stack } from 'expo-router';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RestTimerBar } from '../components/RestTimerBar';
import { Button, Placeholder } from '../components/ui';
import { WorkoutEditor, type SetCompletedInfo } from '../components/WorkoutEditor';
import { fmtClock } from '../lib/format';
import { activeWorkout, deleteWorkout, finishWorkout, getSetting, SETTING_KEEP_AWAKE, workoutSets } from '../lib/repo';
import { syncInBackground } from '../lib/sheets';
import { detectPRs, type PRHit } from '../lib/stats';
import { C } from '../lib/theme';
import { startRest, stopRest, useNow } from '../lib/timer';

const KEEP_AWAKE_TAG = 'workout';

/** How long the "new record" banner stays on screen. */
const PR_BANNER_MS = 4500;

/** The workout in progress. */
export default function WorkoutScreen() {
  const [workout] = useState(activeWorkout);
  const now = useNow(1000, workout != null);
  const insets = useSafeAreaInsets();
  const [pr, setPr] = useState<{ exercise: string; hits: PRHit[] } | null>(null);
  const prTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Optional: keep the screen on while this screen is open.
  useEffect(() => {
    if (getSetting(SETTING_KEEP_AWAKE) !== '1') return;
    activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
    return () => {
      deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
    };
  }, []);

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
          syncInBackground();
          // Show the summary in place of the workout screen.
          router.replace(`/workout/${workout.id}`);
        },
      },
    ]);
  };

  const discardNow = () => {
    deleteWorkout(workout.id);
    stopRest();
    leave();
  };

  const onSetCompleted = (info: SetCompletedInfo) => {
    startRest(info.item.rest_sec, info.nextLabel);
    const hits = detectPRs(info.set.id);
    if (hits.length === 0) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setPr({ exercise: info.item.name, hits });
    if (prTimer.current) clearTimeout(prTimer.current);
    prTimer.current = setTimeout(() => setPr(null), PR_BANNER_MS);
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
          onSetCompleted={onSetCompleted}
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
      {pr && (
        <Pressable style={styles.prBanner} onPress={() => setPr(null)}>
          <Text style={styles.prTitle}>🏆 Nuovo record · {pr.exercise}</Text>
          <Text style={styles.prText}>{pr.hits.map((h) => `${h.label} ${h.value}`).join('  ·  ')}</Text>
        </Pressable>
      )}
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
  prBanner: {
    position: 'absolute',
    top: 10,
    left: 12,
    right: 12,
    backgroundColor: '#2B240A',
    borderColor: C.gold,
    borderWidth: 1.5,
    borderRadius: 14,
    padding: 14,
    elevation: 8,
  },
  prTitle: { color: C.gold, fontSize: 16, fontWeight: '800' },
  prText: { color: C.text, fontSize: 14, marginTop: 4 },
});
