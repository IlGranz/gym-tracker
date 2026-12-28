import { RecordBanner } from '../components/RecordBanner';
import { EXIT, LIFETIME, type RecordOrigin } from '../lib/recordMotion';
import { router, Stack } from 'expo-router';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { ReactNode, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { showAlert } from '../lib/alert';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RestTimerBar } from '../components/RestTimerBar';
import { breath, Button, Placeholder, valueText } from '../components/ui';
import { WorkoutEditor, type SetCompletedInfo, type WorkoutStats } from '../components/WorkoutEditor';
import { fmtClock, fmtDuration, fmtVolume } from '../lib/format';
import { activeWorkout, deleteWorkout, finishWorkout, getSetting, SETTING_KEEP_AWAKE, workoutSets } from '../lib/repo';
import { syncInBackground } from '../lib/sheets';
import { clearRecordMarks, markOf, setRecordMark } from '../lib/recordMarks';
import { detectPRs, setsVolume, workoutRecordExercises, type PRHit } from '../lib/stats';
import { C, clay, clayInset, R, S, themed } from '../lib/theme';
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
  qText,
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
  const insets = useSafeAreaInsets();
  const topSpace = useTopBarSpace();
  const { haptic, reduce } = useQ();
  const { width } = useWindowDimensions();
  const [pr, setPr] = useState<{ event: number; exercise: string; hits: PRHit[]; origin: RecordOrigin } | null>(null);
  const recordEvent = useRef(0);
  useEffect(() => {
    if (!pr) return;
    const timer = setTimeout(() => setPr(null), LIFETIME - (reduce ? 0 : EXIT));
    return () => clearTimeout(timer);
  }, [pr, reduce]);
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
    clearRecordMarks();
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
    const volume = setsVolume(done);
    const records = workoutRecordExercises(workout.id);
    setPr(null);
    setFinished(true);
    setSummary([
      <QFinishEyebrow key="name">{workout.name}</QFinishEyebrow>,
      <QFinishBig key="time">{fmtDuration(endedAt - workout.started_at)}</QFinishBig>,
      <QFinishRow key="sets" label="Serie" value={String(done.length)} />,
      <QFinishRow key="volume" label="Volume" value={fmtVolume(volume)} />,
      ...(records.length > 0
        ? [<QFinishRow key="records" label="Record" value={records.length === 1 ? records[0] : `${records.length} esercizi`} />]
        : []),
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
    clearRecordMarks();
    stopRest();
    refreshWorkoutNotification();
    leave();
  };

  const onSetCompleted = (info: SetCompletedInfo) => {
    startRest(info.item.rest_sec, info.nextLabel);
    const hits = detectPRs(info.set.id);
    // The set's medal (B V3): only for this session, the record of this moment.
    setRecordMark(info.set.id, markOf(hits, true));
    if (hits.length === 0) return;
    // The outcome of the set's tap: a record.
    haptic('success');
    // A new record for the exercise whose banner is still up updates it in place (its value
    // settles); any other record opens a banner of its own, with its own flight.
    const event = ++recordEvent.current;
    setPr((cur) => (cur && cur.exercise === info.item.name
      ? { ...cur, hits }
      : { event, exercise: info.item.name, hits, origin: info.origin }));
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
            trackRecords
            onStats={setStats}
            header={(stats) => (
              <View style={styles.stats}>
                <DurationStat startedAt={workout.started_at} running={!finished} />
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
          <RecordBanner
            key={pr.event}
            top={topSpace}
            origin={pr.origin}
            exercise={pr.exercise}
            hits={pr.hits}
            onDismiss={() => setPr(null)}
          />
        )}
      </QFinishWave>
    </KeyboardAvoidingView>
  );
}

/**
 * The workout's running time. It ticks every second on its own, so the rest of
 * the screen (every exercise and set) does not render again with it.
 */
function DurationStat({ startedAt, running }: { startedAt: number; running: boolean }) {
  const now = useNow(1000, running);
  return <Stat label="Durata" value={fmtClock((now - startedAt) / 1000)} />;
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


const styles = themed(() => StyleSheet.create({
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
  statValue: { ...valueText, color: C.ink, fontVariant: ['tabular-nums'] },
  statLabel: { ...qText.caption, color: C.inkMuted, marginTop: 2 },
  discard: { alignItems: 'center', marginTop: S[4] },
  summaryActions: { flexDirection: 'row', gap: S[3], marginTop: S[5] },
  bottomArea: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  bottomFinish: { paddingHorizontal: S[4], paddingTop: S[2], paddingBottom: S[3] },
}));
