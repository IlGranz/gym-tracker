import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack } from 'expo-router';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { ReactNode, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { showAlert } from '../lib/alert';
import Animated, { FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RestTimerBar } from '../components/RestTimerBar';
import { breath, Button, Placeholder } from '../components/ui';
import { WorkoutEditor, type SetCompletedInfo, type WorkoutStats } from '../components/WorkoutEditor';
import { fmtClock, fmtDuration, fmtVolume } from '../lib/format';
import { activeWorkout, deleteWorkout, finishWorkout, getSetting, SETTING_KEEP_AWAKE, workoutSets } from '../lib/repo';
import { syncInBackground } from '../lib/sheets';
import { detectPRs, type PRHit } from '../lib/stats';
import { C, clay, clayInset, R, S } from '../lib/theme';
import { startRest, stopRest, useNow } from '../lib/timer';
import { refreshWorkoutNotification } from '../lib/workoutLive';
import {
  QButton,
  QDeleteButton,
  QFinishBig,
  QFinishEyebrow,
  QFinishRow,
  QFinishWave,
  QClayInset,
  QTopBarAction,
  qClay,
  qText,
  qTokens,
  useQ,
  type QFinishWaveHandle,
  type QViewRef,
} from 'quiete';
import { useTopBarSpace } from '../components/AppHeader';

const KEEP_AWAKE_TAG = 'workout';

/** Current time, read in event handlers (kept out of the component for the purity lint). */
function timestamp(): number {
  return Date.now();
}

/** How long the "new record" banner stays on screen. */
const PR_BANNER_MS = 4500;

/** The workout in progress. */
export default function WorkoutScreen() {
  const [workout] = useState(activeWorkout);
  const [finished, setFinished] = useState(false);
  const [summary, setSummary] = useState<ReactNode[]>([]);
  const wave = useRef<QFinishWaveHandle>(null);
  const bottomFinish = useRef<QViewRef>(null);
  const [stats, setStats] = useState<WorkoutStats>({ done: 0, total: 0, volume: 0 });
  // Once every set is done, "Fine" leaves the header for a big button at the bottom.
  const allDone = stats.total > 0 && stats.done === stats.total;
  const now = useNow(1000, workout != null && !finished);
  const insets = useSafeAreaInsets();
  const topSpace = useTopBarSpace();
  const { haptic } = useQ();
  const { width } = useWindowDimensions();
  const [pr, setPr] = useState<{ exercise: string; hits: PRHit[] } | null>(null);
  const prTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Height of the floating bottom area (rest timer, finish button), kept clear at the end of the list.
  const [bottomSpace, setBottomSpace] = useState(0);

  // The ongoing notification follows the workout from its first screen.
  useEffect(() => {
    refreshWorkoutNotification();
  }, []);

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

  /** Shows the summary in place of the workout screen. */
  const openSummary = () => router.replace(`/workout/${workout.id}`);

  /** Saves the workout as it was when "Fine" was pressed; unfinished sets are dropped. */
  const save = (endedAt: number) => {
    finishWorkout(workout.id, endedAt);
    stopRest();
    refreshWorkoutNotification();
    syncInBackground();
    openSummary();
  };

  /** Back from the summary to the workout, with nothing saved yet. */
  const resume = () => {
    wave.current?.reset();
    setFinished(false);
  };

  /** "Fine": the finish wave rolls out of the pressed button at once; saving waits for "Salva". */
  const finish = () => {
    // Warm-ups are not counted: a workout of warm-ups only has nothing to save.
    const done = workoutSets(workout.id).filter((s) => s.done && !s.warmup);
    if (done.length === 0) {
      // No wave (and no success) here: the tap gets its own haptic.
      haptic('medium');
      showAlert('Nessuna serie completata', 'Vuoi scartare questo allenamento?', [
        { text: 'Annulla', style: 'cancel' },
        { text: 'Scarta', style: 'destructive', onPress: discardNow },
      ]);
      return;
    }
    const endedAt = timestamp();
    const volume = done.reduce((s, x) => s + (x.weight ?? 0) * (x.reps ?? 0), 0);
    setFinished(true);
    setSummary([
      <QFinishEyebrow key="name">{workout.name}</QFinishEyebrow>,
      <QFinishBig key="time">{fmtDuration(endedAt - workout.started_at)}</QFinishBig>,
      <QFinishRow key="sets" label="Serie" value={String(done.length)} />,
      <QFinishRow key="volume" label="Volume" value={fmtVolume(volume)} />,
      <View key="actions" style={styles.summaryActions}>
        <QButton label="Continua allenamento" variant="soft" style={{ flex: 1 }} onPress={resume} />
        <QButton label="Salva" style={{ minWidth: 110 }} onPress={() => save(endedAt)} />
      </View>,
    ]);
    if (allDone) wave.current?.play(bottomFinish);
    else wave.current?.play({ x: width - S[7], y: 0 });
  };

  const discardNow = () => {
    deleteWorkout(workout.id);
    stopRest();
    refreshWorkoutNotification();
    leave();
  };

  const onSetCompleted = (info: SetCompletedInfo) => {
    startRest(info.item.rest_sec, info.nextLabel);
    const hits = detectPRs(info.set.id);
    if (hits.length === 0) return;
    // The outcome of the set's tap: a record.
    haptic('success');
    setPr({ exercise: info.item.name, hits });
    if (prTimer.current) clearTimeout(prTimer.current);
    prTimer.current = setTimeout(() => setPr(null), PR_BANNER_MS);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <Stack.Screen
        options={{
          title: workout.name,
          headerRight: finished || allDone
            ? () => null
            : () => (
                // No haptic of its own: the finish wave plays success.
                <QTopBarAction label="Fine" variant="primary" haptic={null} onPress={finish} />
              ),
        }}
      />
      <QFinishWave ref={wave} summary={summary} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={[styles.content, { paddingTop: topSpace, paddingBottom: S[6] + bottomSpace }]} keyboardShouldPersistTaps="handled">
          <WorkoutEditor
            workoutId={workout.id}
            onSetCompleted={onSetCompleted}
            onStats={setStats}
            header={(stats) => (
              <View style={styles.stats}>
                <Stat label="Durata" value={fmtClock((now - workout.started_at) / 1000)} />
                <Stat label="Serie" value={`${stats.done}/${stats.total}`} />
                <Stat label="Volume" value={fmtVolume(stats.volume)} />
              </View>
            )}
            footer={
              <View style={styles.discard}>
                <QDeleteButton label="Scarta allenamento" confirmLabel="Conferma" cancelLabel="Annulla" onConfirm={discardNow} />
              </View>
            }
          />
        </ScrollView>
        {/* Floats over the list like the tab bar: the sets scroll behind and around it. */}
        <View
          pointerEvents="box-none"
          style={[styles.bottomArea, { paddingBottom: insets.bottom }]}
          onLayout={(e) => setBottomSpace(e.nativeEvent.layout.height)}
        >
          <RestTimerBar />
          {allDone ? (
            // Stays in place under the finish wave, which starts from it.
            <Animated.View entering={breath(0)} style={styles.bottomFinish}>
              <View ref={bottomFinish} collapsable={false}>
                <Button title="Termina allenamento" haptic={null} onPress={finish} />
              </View>
            </Animated.View>
          ) : null}
        </View>
        {pr && (
          <Animated.View
            style={styles.prBanner}
            entering={breath(0)}
            exiting={FadeOut.duration(qTokens.duration.base)}
          >
            <QClayInset shadow={floatClay.inset} radius={R.lg} />
            <Pressable
              style={styles.prInner}
              onPress={() => {
                haptic('light');
                setPr(null);
              }}
              accessibilityRole="button"
            >
              <Ionicons name="trophy-outline" size={22} color={C.accentInk} />
              <View style={{ flex: 1 }}>
                <Text style={styles.prTitle}>Nuovo record · {pr.exercise}</Text>
                <Text style={styles.prText}>{pr.hits.map((h) => `${h.label} ${h.value}`).join('  ·  ')}</Text>
              </View>
            </Pressable>
          </Animated.View>
        )}
      </QFinishWave>
    </KeyboardAvoidingView>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <QClayInset shadow={clayInset.base} radius={R.lg} />
      <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
        {value}
      </Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const floatClay = qClay(`${C.shadowClay}, ${C.shadowFloat}`);

const styles = StyleSheet.create({
  content: { padding: S[4], paddingBottom: S[6] },
  stats: { flexDirection: 'row', gap: S[4] },
  stat: {
    flex: 1,
    backgroundColor: C.surface,
    borderRadius: R.lg,
    paddingVertical: S[3],
    paddingHorizontal: S[4],
    ...clay.base,
  },
  statValue: { ...qText.numberMd, color: C.ink, fontVariant: ['tabular-nums'] },
  statLabel: { ...qText.caption, color: C.inkMuted, marginTop: 2 },
  discard: { alignItems: 'center', marginTop: S[4] },
  summaryActions: { flexDirection: 'row', gap: S[3], marginTop: S[5] },
  bottomArea: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  bottomFinish: { paddingHorizontal: S[4], paddingTop: S[2], paddingBottom: S[3] },
  prBanner: {
    position: 'absolute',
    top: S[3],
    left: S[4],
    right: S[4],
    backgroundColor: C.surfaceRaised,
    borderRadius: R.lg,
    ...floatClay.outer,
  },
  prInner: { flexDirection: 'row', alignItems: 'center', gap: S[3], padding: S[4] },
  prTitle: { ...qText.headline, color: C.ink },
  prText: { ...qText.callout, color: C.inkMuted, marginTop: 2, fontVariant: ['tabular-nums'] },
});
