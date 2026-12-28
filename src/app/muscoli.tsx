import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { type ScrollViewInstance, AppState, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { QChip, QIconButton, QSegment, QSheet, qText } from 'quiete';
import { useTopBarSpace } from '../components/AppHeader';
import { useActiveBarSpace } from '../components/ActiveWorkoutBar';
import { IVORY } from '../components/BodyCanvas';
import { Calendar } from '../components/Calendar';
import { MuscleBody, type Focus } from '../components/MuscleBody';
import { MuscleDetail, PlannedDetail, VolumeDetail } from '../components/MuscleDetail';
import { StrengthDetail, whyGrey } from '../components/StrengthDetail';
import { StrengthExercises, StrengthLink, StrengthSetup } from '../components/StrengthSetup';
import { DayStepper, spanStart, Timeline, usePlayback } from '../components/Timeline';
import { Button, Card, Muted, SectionTitle } from '../components/ui';
import { showAlert } from '../lib/alert';
import { dayOf, dayOfKey, dayToTs, keyOfDay } from '../lib/days';
import { fmtDayMonth, fmtDecimal } from '../lib/format';
import { ids, loadWeek, muscles, saveTargets, summarize, targetsFor, type Targets } from '../lib/muscles';
import { loadHistory } from '../lib/muscleHistory';
import { createVolume, VOLUME_LEVELS, VOLUME_WINDOWS, volumeColor, volumeLevel, volumeStarts, weeklySets } from '../lib/muscleVolume';
import { getSetting, setSetting } from '../lib/repo';
import { saveConfig } from '../lib/strength/config';
import { syncLinks } from '../lib/strength/links';
import { fmtPoints, pointsColor } from '../lib/strength/points';
import { FORZA, STRENGTH_WINDOW } from '../lib/strength/rules';
import { createStrength, type Tracked } from '../lib/strength/score';
import { C, themed } from '../lib/theme';

type Panel =
  | { kind: 'week' }
  | { kind: 'target'; id: number; name: string; value: Targets }
  | { kind: 'setup'; tracked: Tracked }
  | { kind: 'link'; id: number; name: string }
  | { kind: 'muscle'; id: number; focus?: Focus };
type Mode = 'volume' | 'strength';
/** 0 stands for the typical week, planned from the routines: what Volume shows unless the user asks for the sets done. */
const PLANNED = 0;
const styles = themed(() =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'space-between' },
    wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    title: { ...qText.headline, color: C.ink },
    label: { ...qText.body, color: C.ink, flex: 1 },
    link: { ...qText.headline, color: C.accentInk, paddingVertical: 10 },
    track: { height: 7, flex: 1, backgroundColor: C.line, borderRadius: 6, overflow: 'hidden' },
    sheet: { backgroundColor: C.bg, flex: 1 },
    group: { gap: 10, paddingHorizontal: 16, paddingTop: 14 },
  }),
);

type Bar = { id: number; value: number | null; label: string; note?: string; width: number; color: string };
const MuscleList = memo(function MuscleList({ bars, onOpen }: { bars: Bar[]; onOpen: (id: number) => void }) {
  return (
    <Card>
      {bars.map((b) => (
        <Pressable
          key={b.id}
          accessibilityRole="button"
          accessibilityLabel={`${muscles[b.id]}: ${b.label}${b.note ? `, ${b.note}` : ''}`}
          style={[styles.row, { minHeight: 48 }]}
          onPress={() => onOpen(b.id)}
        >
          <View style={{ flex: 1 }}>
            <Text style={{ ...qText.body, color: C.ink }}>{muscles[b.id]}</Text>
            {b.note && <Muted>{b.note}</Muted>}
          </View>
          <View style={styles.track}>
            <View style={{ height: 7, width: `${b.width}%`, backgroundColor: b.color }} />
          </View>
          <Text style={[styles.title, { minWidth: 44, textAlign: 'right', fontVariant: ['tabular-nums'] }]}>{b.label} ›</Text>
        </Pressable>
      ))}
    </Card>
  );
});

const Legend = memo(function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <View
      style={{
        flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 12, rowGap: 6, minHeight: 56, alignContent: 'center',
        borderTopWidth: 1, borderColor: '#ffffff09', paddingTop: 10,
      }}
    >
      {items.map((i) => (
        <View key={i.label} style={[styles.row, { gap: 5 }]}>
          <View style={{ backgroundColor: i.color, width: 12, height: 12, borderRadius: 4 }} />
          <Muted>{i.label}</Muted>
        </View>
      ))}
    </View>
  );
});
const VOLUME_LEGEND = [{ label: 'Nessuna', color: IVORY }, ...VOLUME_LEVELS.map((l) => ({ label: l.name, color: l.color }))];
const STRENGTH_LEGEND = [...FORZA.levels.map((l) => ({ label: l.name, color: l.color })), { label: 'Non valutato', color: FORZA.unrated }];

const load = () => {
  syncLinks();
  return { week: loadWeek(), history: loadHistory(), today: dayOf(Date.now()) };
};

export default function MusclesScreen() {
  const top = useTopBarSpace(),
    bottom = useActiveBarSpace(),
    safe = useSafeAreaInsets();
  const [{ week, history, today }, setData] = useState(load);
  const [mode, setModeState] = useState<Mode>(() => (getSetting('muscles.mode') === 'strength' ? 'strength' : 'volume'));
  const [window, setWindowState] = useState<number>(() => {
    const saved = Number(getSetting('muscles.window') ?? PLANNED);
    return VOLUME_WINDOWS.some((w) => w === saved) ? saved : PLANNED;
  });
  // null follows today, also when the date changes with the app open.
  const [picked, setPicked] = useState<number | null>(null);
  const [months, setMonths] = useState(3);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [mapping, setMapping] = useState(false);
  const [calendar, setCalendar] = useState<Date | null>(null);
  const page = useRef<ScrollViewInstance>(null);
  const backRef = useRef<(() => void) | null>(null);

  const day = Math.min(picked ?? today, today);
  const first = history.days[0] ?? today;
  const min = spanStart(today, first, months);
  const planned = mode === 'volume' && window === PLANNED;
  const changeDay = useCallback((next: number) => setPicked(next >= today ? null : next), [today]);
  const { playing, toggle, stop } = usePlayback(day, min, today, changeDay);

  const refresh = useCallback(() => setData((old) => {
    const next = load();
    return next.history === old.history && next.today === old.today ? old : next;
  }), []);
  useFocusEffect(
    useCallback(() => {
      refresh();
      const app = AppState.addEventListener('change', (state) => state === 'active' && refresh());
      return () => {
        app.remove();
        stop();
      };
    }, [refresh, stop]),
  );
  useEffect(() => {
    if (panel || calendar || planned) stop();
  }, [panel, calendar, planned, stop]);

  // The past is read once; every day after that is only arithmetic, kept once computed.
  const stats = useMemo(() => summarize(week), [week]);
  const volumeAt = useMemo(() => createVolume(history), [history]);
  const strength = useMemo(() => createStrength(history), [history]);
  const colors = useMemo(() => {
    if (planned) return stats.map((r) => volumeColor(r.id, weeklySets(r), IVORY));
    if (mode === 'volume') return volumeAt(day, window).map((v, id) => volumeColor(id, weeklySets(v, window), IVORY));
    return strength.at(day).map((m) => pointsColor(m.points));
  }, [planned, mode, stats, volumeAt, strength, day, window]);
  // The list may arrive a moment later than the body while the cursor moves.
  const shown = useDeferredValue(day);
  const bars = useMemo((): Bar[] => {
    if (mode === 'strength')
      return strength
        .at(shown)
        .map((m, id) => ({
          id, value: m.points, label: m.points == null ? '–' : fmtPoints(m.points), width: m.points ?? 0,
          note: m.level == null ? whyGrey(id, m) : FORZA.levels[m.level].name, color: pointsColor(m.points),
        }))
        .slice(1)
        .sort((a, b) => (b.value ?? -1) - (a.value ?? -1));
    const values = planned ? stats.map((r) => weeklySets(r)) : volumeAt(shown, window).map((v) => weeklySets(v, window));
    // Each bar is full at the high volume of its own muscle: the same sets are not the same for all.
    return ids
      .map((id) => {
        const n = values[id];
        const level = volumeLevel(id, n);
        const high = volumeStarts(id)[3];
        return {
          id, value: n / high, label: fmtDecimal(n), width: Math.min(100, (100 * n) / high), color: volumeColor(id, n, IVORY),
          note: level == null ? 'Nessuna serie' : VOLUME_LEVELS[level].name,
        };
      })
      .sort((a, b) => b.value - a.value);
  }, [mode, planned, stats, volumeAt, strength, shown, window]);

  const exercises = useMemo(() => {
    const all = new Map<number, { exercise_id: number; name: string } & Targets>();
    for (const p of week) for (const e of p.items) all.set(e.exercise_id, e);
    // Exercises that are only in past workouts can be mapped too.
    for (const id of new Set(history.sets.map((s) => s.exercise))) {
      const { name } = history.exercises.get(id)!;
      if (!all.has(id)) all.set(id, { exercise_id: id, name, ...targetsFor(id, name) });
    }
    return [...all.values()];
  }, [week, history]);
  const unknown = exercises.filter((e) => !e.direct.length && !e.indirect.length);

  // The page must not scroll while a finger turns or zooms the body.
  const hold = useCallback((held: boolean) => page.current?.setNativeProps?.({ scrollEnabled: !held }), []);
  const pick = useCallback((focus: Focus) => setPanel({ kind: 'muscle', id: focus.id, focus }), []);
  const openMuscle = useCallback((id: number) => setPanel({ kind: 'muscle', id }), []);
  const close = useCallback(() => setPanel(null), []);
  const done = () => {
    refresh();
    close();
  };
  const openWeek = () => setPanel({ kind: 'week' });
  const setMode = (i: number) => {
    const next = i ? 'strength' : 'volume';
    setModeState(next);
    setSetting('muscles.mode', next);
  };
  const setWindow = (value: number) => {
    setWindowState(value);
    setSetting('muscles.window', String(value));
  };
  function count(id: number, n: number) {
    setSetting('muscles.week.' + id, String(n));
    setData((old) => ({ ...old, week: old.week.map((p) => (p.id === id ? { ...p, count: n } : p)) }));
  }
  function assign(value: Targets | null) {
    if (panel?.kind !== 'target') return;
    saveTargets(panel.id, value);
    refresh();
    setPanel(null);
  }

  const range = (from: number) => `${fmtDayMonth(dayToTs(from))} – ${fmtDayMonth(dayToTs(day))}`;
  const note = mode === 'strength'
    ? `Finestra di calcolo: ${STRENGTH_WINDOW} giorni, ${range(day - STRENGTH_WINDOW + 1)}`
    : `Serie di ${window} giorni, ${range(day - window + 1)}`;
  const sessions = planned ? week.reduce((n, p) => n + p.count, 0) : 0;
  const muscle = panel?.kind === 'muscle' ? panel : null;
  const lead = muscle && mode === 'strength' ? strength.at(day)[muscle.id].items[0]?.tracked : undefined;
  const dots = useMemo(() => new Map(history.days.map((d) => [keyOfDay(d), [C.accentInk]])), [history]);

  if (!week.length && !history.sets.length)
    return (
      <View style={[styles.group, { paddingTop: top }]}>
        <Muted>Crea una scheda per visualizzare i muscoli coinvolti.</Muted>
        <Button title="Schede" onPress={() => router.push('/schede')} />
      </View>
    );
  return (
    <>
      <ScrollView
        ref={page}
        contentContainerStyle={[styles.group, { paddingTop: top, paddingBottom: safe.bottom + bottom + 24 }]}
      >
        <Card
          style={{
            gap: 10,
            paddingHorizontal: 14,
            paddingVertical: 10,
            backgroundColor: '#141719',
            borderRadius: 24,
          }}
        >
          <QSegment labels={['Volume', 'Forza']} index={mode === 'strength' ? 1 : 0} onChange={setMode} />
          {planned && (
            <>
              <View style={[styles.row, { marginHorizontal: -6 }]}>
                <QIconButton
                  flat
                  color={C.accentInk}
                  label="Come funziona"
                  icon={(color, size) => <Ionicons name="information-circle-outline" size={size} color={color} />}
                  onPress={() =>
                    showAlert(
                      'Settimana tipo',
                      'Tocca le schede per includerle o escluderle. Con la matita imposti la frequenza. Il colore indica se le serie di una settimana bastano a quel muscolo: ognuno ha le sue soglie e una serie indiretta vale mezza. Trascina il corpo per ruotarlo, usa due dita per ingrandirlo e tocca un muscolo per vedere gli esercizi.',
                    )
                  }
                />
                <Text style={[styles.title, { fontSize: 16 }]}>Settimana tipo</Text>
                <QIconButton
                  flat
                  color={C.accentInk}
                  label="Modifica frequenze"
                  icon={(color, size) => <Ionicons name="pencil-outline" size={size} color={color} />}
                  onPress={openWeek}
                />
              </View>
              <View style={[styles.wrap, { gap: 6 }]}>
                {week.map((p) => (
                  <Pressable
                    key={p.id}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: !!p.count }}
                    onPress={() => count(p.id, p.count ? 0 : 1)}
                    style={{
                      flexGrow: 1,
                      flexBasis: 65,
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: 40,
                      borderRadius: 13,
                      backgroundColor: p.count ? C.accentSoft : C.surface,
                      borderWidth: 1,
                      borderColor: p.count ? '#204462' : C.line,
                      boxShadow: p.count
                        ? 'inset 2px 3px 6px #00000055, inset -1px -1px 2px #ffffff0a'
                        : 'inset 1px 1px 3px #00000033',
                    }}
                  >
                    <Text
                      style={{
                        ...qText.caption,
                        fontSize: 13,
                        color: p.count ? C.accentInk : C.inkMuted,
                        textAlign: 'center',
                      }}
                    >
                      {p.name}
                      {p.count > 1 ? ' ×' + p.count : ''}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </>
          )}
          <View style={{ marginHorizontal: -8 }}>
            <MuscleBody colors={colors} onPick={pick} onHold={hold} />
          </View>
          {!planned && (
            <Timeline
              day={day}
              min={Math.min(min, day)}
              today={today}
              months={months}
              marks={history.days}
              note={note}
              playing={playing}
              onChange={changeDay}
              onMonths={(value) => {
                stop();
                setMonths(value);
                if (day < spanStart(today, first, value)) changeDay(spanStart(today, first, value));
              }}
              onPlay={toggle}
              onStop={stop}
              onCalendar={() => setCalendar(new Date(dayToTs(day)))}
            />
          )}
          <Legend items={mode === 'strength' ? STRENGTH_LEGEND : VOLUME_LEGEND} />
          {mode === 'volume' && (
            <View style={[styles.wrap, { justifyContent: 'center', borderTopWidth: 1, borderColor: '#ffffff09', paddingTop: 10 }]}>
              <View style={{ width: '100%' }}>
                <QSegment soft labels={['Dalle schede', 'Serie svolte']} index={planned ? 0 : 1} onChange={(i) => setWindow(i ? VOLUME_WINDOWS[0] : PLANNED)} />
              </View>
              {!planned &&
                VOLUME_WINDOWS.map((w) => <QChip key={w} label={`${w} giorni`} on={window === w} onPress={() => setWindow(w)} />)}
            </View>
          )}
        </Card>
        <View style={[styles.row, { marginTop: 8 }]}>
          <SectionTitle>{mode === 'strength' ? 'Punti di forza' : 'Serie a settimana'}</SectionTitle>
          <Muted>{mode === 'strength' ? 'su 100' : planned ? `${sessions} ${sessions === 1 ? 'seduta' : 'sedute'}` : window === 7 ? '7 giorni' : `media di ${window} giorni`}</Muted>
        </View>
        <MuscleList bars={bars} onOpen={openMuscle} />
        {mode === 'strength' ? (
          <StrengthExercises
            model={strength}
            day={shown}
            onOpen={(tracked) => setPanel({ kind: 'setup', tracked })}
            onLink={(e) => setPanel({ kind: 'link', ...e })}
            onChanged={refresh}
          />
        ) : (
          <>
            <Card style={{ gap: 6 }}>
              <Pressable
                onPress={() => setMapping(!mapping)}
                accessibilityRole="button"
                accessibilityState={{ expanded: mapping }}
              >
                <Text style={styles.link}>Associazioni esercizi {mapping ? '⌃' : '⌄'}</Text>
              </Pressable>
              {!!unknown.length && (
                <Muted>
                  Da associare ({unknown.length}) · {unknown.map((e) => e.name).join(', ')}. Esclusi dal calcolo.
                </Muted>
              )}
              {mapping &&
                exercises.map((e) => (
                  <Pressable
                    accessibilityRole="button"
                    key={e.exercise_id}
                    style={{ paddingVertical: 8 }}
                    onPress={() =>
                      setPanel({
                        kind: 'target',
                        id: e.exercise_id,
                        name: e.name,
                        value: { direct: e.direct, indirect: e.indirect },
                      })
                    }
                  >
                    <Text style={styles.title}>{e.name}</Text>
                    <Muted>{e.direct.map((i) => muscles[i]).join(', ') || 'Nessun muscolo diretto'}</Muted>
                  </Pressable>
                ))}
            </Card>
            <Muted>
              Stima basata sulle associazioni degli esercizi. Una serie diretta vale 1, una indiretta mezza. Ogni
              muscolo ha le sue soglie, ricavate dalle guide di RP Strength per chi si allena da qualche anno: sono
              indicative, non limiti netti. Per obliqui e adduttori le guide non danno numeri, quindi sono una stima.
            </Muted>
          </>
        )}
        <Muted>
          Modello 3D basato su BodyParts3D, © The Database Center for Life Science, licenza CC BY 4.0, modificato, e su
          Human Base Meshes di Blender Studio, CC0.
        </Muted>
      </ScrollView>
      <QSheet
        visible={!!calendar}
        label="Scegli la data"
        onClose={() => setCalendar(null)}
        pages={[
          <View key="calendar" style={{ paddingHorizontal: 16, paddingBottom: 16 }}>
            <Calendar
              month={calendar ?? new Date(dayToTs(day))}
              dots={dots}
              selected={keyOfDay(day)}
              onMonthChange={(delta) => setCalendar((d) => d && new Date(d.getFullYear(), d.getMonth() + delta, 1))}
              onSelect={(key) => {
                const chosen = key ? dayOfKey(key) : day;
                if (chosen > today) return;
                const from = Math.max(first, chosen);
                if (from < min) setMonths(0);
                changeDay(from);
                setCalendar(null);
              }}
            />
          </View>,
        ]}
      />
      <Modal
        visible={!!panel}
        onRequestClose={() => (muscle && backRef.current ? backRef.current() : close())}
        transparent
        animationType="none"
        statusBarTranslucent
        navigationBarTranslucent
      >
        <View
          style={
            muscle
              ? { flex: 1 }
              : [styles.sheet, { paddingTop: safe.top + 6, paddingBottom: safe.bottom + 8 }]
          }
        >
          {muscle ? (
            <MuscleDetail
              backRef={backRef}
              id={muscle.id}
              focus={muscle.focus}
              colors={colors}
              lit={colors[muscle.id]}
              close={close}
              edit={
                planned
                  ? { label: 'Modifica frequenze', onPress: openWeek }
                  : lead && { label: 'Configura l’esercizio', onPress: () => setPanel({ kind: 'setup', tracked: lead }) }
              }
            >
              <View style={{ marginBottom: 14 }}>
                <QSegment soft labels={['Volume', 'Forza']} index={mode === 'strength' ? 1 : 0} onChange={setMode} />
              </View>
              {planned ? (
                <PlannedDetail stats={stats[muscle.id]} />
              ) : (
                <>
                  <View style={{ marginBottom: 14, marginHorizontal: -8 }}>
                    <DayStepper day={day} min={first} max={today} note={note} onChange={changeDay} />
                  </View>
                  {mode === 'strength' ? (
                    <StrengthDetail
                      model={strength}
                      group={muscle.id}
                      day={day}
                      onSetup={(tracked) => setPanel({ kind: 'setup', tracked })}
                      onConfirm={(t) => {
                        saveConfig(t.id, { ...t.config, ...(t.block === 'ratio' ? { ratioConfirmed: true } : { variantConfirmed: true }) });
                        refresh();
                      }}
                    />
                  ) : (
                    <VolumeDetail group={muscle.id} volume={volumeAt(day, window)[muscle.id]} window={window} />
                  )}
                </>
              )}
            </MuscleDetail>
          ) : (
            <ScrollView contentContainerStyle={styles.group} keyboardShouldPersistTaps="handled">
              <View style={styles.row}>
                <Text style={[styles.title, { flex: 1 }]}>
                  {panel?.kind === 'target' || panel?.kind === 'link' ? panel.name : panel?.kind === 'setup' ? panel.tracked.name : 'Settimana tipo'}
                </Text>
                <Button
                  title={panel?.kind === 'week' ? 'Fine' : 'Annulla'}
                  variant="ghost"
                  small
                  onPress={close}
                />
              </View>
              {panel?.kind === 'setup' && (
                <StrengthSetup
                  tracked={panel.tracked}
                  today={today}
                  onDone={done}
                  onRelink={() => setPanel({ kind: 'link', id: panel.tracked.id, name: panel.tracked.name })}
                />
              )}
              {panel?.kind === 'link' && <StrengthLink exercise={panel} onDone={done} />}
              {panel?.kind === 'week' && (
                <>
                  <Muted>Quante volte ripeti ogni scheda? Zero la esclude dalla settimana.</Muted>
                  {week.map((p) => (
                    <Card key={p.id} style={styles.row}>
                      <Text style={styles.label}>{p.name}</Text>
                      <Button
                        small
                        title="−"
                        variant="secondary"
                        disabled={!p.count}
                        onPress={() => count(p.id, p.count - 1)}
                      />
                      <Text style={styles.title}>{p.count}</Text>
                      <Button
                        small
                        title="+"
                        variant="secondary"
                        disabled={p.count === 7}
                        onPress={() => count(p.id, p.count + 1)}
                      />
                    </Card>
                  ))}
                </>
              )}
              {panel?.kind === 'target' && (
                <>
                  <Muted>Le modifiche valgono per tutte le schede che includono questo esercizio.</Muted>
                  {(['direct', 'indirect'] as const).map((key) => (
                    <Card key={key} style={{ gap: 10 }}>
                      <Text style={styles.title}>{key === 'direct' ? 'Diretti' : 'Indiretti'}</Text>
                      <View style={styles.wrap}>
                        {ids.map((i) => {
                          const active = panel.value[key].includes(i);
                          return (
                            <QChip
                              key={i}
                              label={muscles[i]}
                              on={active}
                              onPress={() => {
                                const value = {
                                  direct: panel.value.direct.filter((v) => v !== i),
                                  indirect: panel.value.indirect.filter((v) => v !== i),
                                };
                                if (!active) value[key].push(i);
                                setPanel({ ...panel, value });
                              }}
                            />
                          );
                        })}
                      </View>
                    </Card>
                  ))}
                  <Button title="Salva associazioni" onPress={() => assign(panel.value)} />
                  <Button title="Ripristina predefinite" variant="ghost" onPress={() => assign(null)} />
                </>
              )}
            </ScrollView>
          )}
        </View>
      </Modal>
    </>
  );
}
