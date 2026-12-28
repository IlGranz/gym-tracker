import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState, useEffect } from 'react';
import {
  type DimensionValue,
  type ScrollViewInstance,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
  StyleSheet,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  runOnJS,
  useSharedValue,
  useAnimatedStyle,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { Canvas, Fill, LinearGradient, RadialGradient, vec } from '@shopify/react-native-skia';
import { QChip, QIconButton, qText } from 'quiete';
import { useTopBarSpace } from '../components/AppHeader';
import { useActiveBarSpace } from '../components/ActiveWorkoutBar';
import { Button, Card, Muted, SectionTitle } from '../components/ui';
import { MuscleBody, MuscleCloseUp, type Focus } from '../components/MuscleBody';
import {
  ids,
  loadWeek,
  muscles,
  palette,
  saveTargets,
  summarize,
  tint,
  type Summary,
  type Targets,
} from '../lib/muscles';
import { setSetting } from '../lib/repo';
import { C, themed } from '../lib/theme';

type Panel =
  | { kind: 'week' }
  | { kind: 'target'; id: number; name: string; value: Targets }
  | { kind: 'muscle'; id: number; focus?: Focus };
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
const green = '#bdda95',
  blue = '#84c9f3';
const lift = {
  backgroundColor: '#161b1f',
  borderRadius: 26,
  boxShadow: '0px 5px 12px #00000066, inset 0px 1px 1px #ffffff12',
};
function Detail({
  stats,
  id,
  focus,
  close,
  edit,
  backRef,
}: {
  stats: Summary;
  id: number;
  focus?: Focus;
  close: () => void;
  edit: () => void;
  backRef: { current: (() => void) | null };
}) {
  const { width, height } = useWindowDimensions();
  const safe = useSafeAreaInsets();
  const { plans, direct, indirect, sessions, name } = stats[id];
  const [expanded, setExpanded] = useState<number | undefined>(plans[0]?.id);
  const maximum = Math.max(1, ...plans.map((p) => p.direct + p.indirect));
  const hero = height * (height < 620 ? 0.45 : 0.42);
  const progress = useSharedValue(0),
    sheet = useSharedValue(0);
  const [closing, setClosing] = useState(false);
  // Starts together with the camera, when the 3D surface has its first picture.
  const opened = useRef(false);
  const open = useCallback(() => {
    if (opened.current) return;
    opened.current = true;
    progress.set(withTiming(1, { duration: 640, easing: Easing.bezier(0.333, 0, 0.667, 1) }));
    sheet.set(withDelay(300, withTiming(1, { duration: 420, easing: Easing.bezier(0.18, 0.84, 0.27, 1) })));
  }, [progress, sheet]);
  useEffect(() => {
    const fallback = setTimeout(open, 900);
    return () => clearTimeout(fallback);
  }, [open]);
  const dismiss = useCallback(() => {
    setClosing(true);
    opened.current = true;
    sheet.set(withTiming(0, { duration: 250 }));
    progress.set(
      withTiming(0, { duration: 380, easing: Easing.bezier(0.333, 0, 0.667, 1) }, (done) => {
        if (done) runOnJS(close)();
      }),
    );
  }, [progress, sheet, close]);
  useEffect(() => {
    backRef.current = dismiss;
    return () => {
      backRef.current = null;
    };
  }, [backRef, dismiss]);
  const reveal = useAnimatedStyle(() => ({ opacity: Math.min(1, progress.value * 2) }));
  const panelStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, sheet.value * 4),
    transform: [{ translateY: (height - hero + 100) * (1 - sheet.value) }],
  }));
  const hud = useAnimatedStyle(() => ({ opacity: progress.value }));
  const dragY = useRef(0);
  return (
    <View style={{ flex: 1 }}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#090b0d' }, reveal]}>
        <Canvas style={{ width, height }}>
          <Fill>
            <RadialGradient c={vec(width * 0.5, hero * 0.7)} r={width * 0.79} colors={['#2b3637', '#0d1012']} />
          </Fill>
        </Canvas>
      </Animated.View>
      <MuscleCloseUp
        id={id}
        focus={focus}
        stats={stats}
        width={width}
        height={height}
        area={{ x: 0, y: safe.top + 44, width, height: hero - safe.top - 62 }}
        closing={closing}
        onReady={open}
      />
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, reveal]}>
        <Canvas style={{ width, height }}>
          <Fill>
            <LinearGradient
              start={vec(0, 0)}
              end={vec(0, height)}
              positions={[0, 0.05, 0.15, 0.45, 0.86]}
              colors={['#0b0c0e', '#0b0c0e99', '#0b0c0e00', '#12161900', '#121619']}
            />
          </Fill>
        </Canvas>
      </Animated.View>
      <Animated.View style={[styles.row, { position: 'absolute', top: safe.top + 10, left: 14, right: 14 }, hud]}>
        <Pressable
          style={[lift, details.circle]}
          accessibilityRole="button"
          accessibilityLabel="Indietro"
          onPress={dismiss}
        >
          <Ionicons name="chevron-back" size={21} color={C.accentInk} />
        </Pressable>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          style={[styles.title, lift, { paddingVertical: 10, paddingHorizontal: 19, flexShrink: 1, fontSize: 16 }]}
        >
          {name}
        </Text>
        <Pressable
          style={[lift, details.circle]}
          accessibilityRole="button"
          accessibilityLabel="Modifica frequenze"
          onPress={edit}
        >
          <Ionicons name="pencil-outline" size={20} color={C.accentInk} />
        </Pressable>
      </Animated.View>
      <Animated.View style={[details.sheet, { top: hero - 18 }, panelStyle]}>
        <View
          accessible
          accessibilityRole="button"
          accessibilityLabel="Torna al corpo"
          onAccessibilityTap={dismiss}
          onStartShouldSetResponder={() => true}
          onResponderGrant={(e) => {
            dragY.current = e.nativeEvent.pageY;
          }}
          onResponderRelease={(e) => {
            if (e.nativeEvent.pageY - dragY.current >= -8) dismiss();
          }}
          style={{ height: 32, justifyContent: 'center', alignItems: 'center' }}
        >
          <View style={{ width: 42, height: 4, backgroundColor: '#42494e', borderRadius: 5 }} />
        </View>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: safe.bottom + 30 }}>
          <View style={{ flexDirection: 'row', marginBottom: 20 }}>
            {[
              [direct, 'Serie dirette', green],
              [indirect, 'Serie indirette', blue],
              [sessions, sessions === 1 ? 'Seduta' : 'Sedute', C.ink],
            ].map(([n, label, color], i) => (
              <View
                key={label}
                style={{ alignItems: 'center', flex: 1, borderLeftWidth: i ? 1 : 0, borderColor: '#2d3439' }}
              >
                <Text
                  style={[
                    styles.title,
                    { fontSize: height < 620 ? 22 : 29, lineHeight: 37, color: String(color) },
                  ]}
                >
                  {n}
                </Text>
                <Text style={[details.note, { color: '#bdc6cc' }]}>{label}</Text>
              </View>
            ))}
          </View>
          <View style={styles.row}>
            <Text style={[styles.title, { fontSize: 17 }]}>Settimana tipo</Text>
            <Text style={details.note}>
              {plans.length} {plans.length === 1 ? 'scheda' : 'schede'}
            </Text>
          </View>
          {plans.map((p) => {
            const active = expanded === p.id;
            return (
              <View style={details.card} key={p.id}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: active }}
                  onPress={() => setExpanded(active ? undefined : p.id)}
                  style={[styles.row, { minHeight: 60, gap: 12 }]}
                >
                  <Text style={[styles.title, { fontSize: 13, width: '29%' }]}>
                    {p.name}
                    {p.count > 1 ? ' ×' + p.count : ''}
                  </Text>
                  <View style={[styles.track, { height: 8, backgroundColor: '#272e32', flexDirection: 'row' }]}>
                    <View
                      style={{
                        width: ((100 * p.direct) / maximum + '%') as DimensionValue,
                        backgroundColor: '#aac884',
                      }}
                    />
                    <View
                      style={{
                        width: ((100 * p.indirect) / maximum + '%') as DimensionValue,
                        backgroundColor: '#76bce5',
                      }}
                    />
                  </View>
                  <Text style={[styles.title, { fontSize: 13, color: green }]}>
                    {p.direct}
                    <Text style={{ color: '#65707a' }}> · </Text>
                    <Text style={{ color: blue }}>{p.indirect}</Text>
                  </Text>
                  <Ionicons name={active ? 'chevron-down' : 'chevron-forward'} size={15} color="#a6b0ba" />
                </Pressable>
                {active &&
                  p.rows.map((r) => (
                    <View
                      key={r.id}
                      style={[styles.row, { borderTopWidth: 1, borderColor: '#ffffff0d', paddingVertical: 11 }]}
                    >
                      <Text style={[styles.label, { fontSize: 13 }]}>{r.name}</Text>
                      <Text style={[styles.title, { fontSize: 12, color: r.primary ? green : blue }]}>
                        {r.sets}{' '}
                        {r.primary
                          ? r.sets === 1
                            ? 'diretta'
                            : 'dirette'
                          : r.sets === 1
                            ? 'indiretta'
                            : 'indirette'}
                      </Text>
                    </View>
                  ))}
              </View>
            );
          })}
          <Text style={[details.note, { marginTop: 14 }]}>
            {plans.length
              ? 'Apri una scheda per vedere gli esercizi. Le serie includono tutte le sedute della settimana tipo.'
              : 'Nelle schede selezionate nessun esercizio è associato a questo gruppo muscolare.'}
          </Text>
        </ScrollView>
      </Animated.View>
    </View>
  );
}
const details = StyleSheet.create({
  circle: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 29,
    borderTopRightRadius: 29,
    backgroundColor: '#15191c',
    boxShadow: 'inset 0px 2px 2px #ffffff0f, 0px -10px 38px #05070850',
  },
  card: {
    borderRadius: 19,
    backgroundColor: '#101315',
    paddingHorizontal: 14,
    marginTop: 12,
    boxShadow: 'inset 1px 2px 6px #00000055, 0px 1px 1px #ffffff10',
  },
  note: { ...qText.caption, fontSize: 12, color: '#a6afb6', lineHeight: 18 },
});

export default function MusclesScreen() {
  const top = useTopBarSpace(),
    bottom = useActiveBarSpace(),
    safe = useSafeAreaInsets();
  const [week, setWeek] = useState(loadWeek);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [mapping, setMapping] = useState(false);
  const page = useRef<ScrollViewInstance>(null);
  // The page must not scroll while a finger turns or zooms the body.
  const hold = useCallback((held: boolean) => page.current?.setNativeProps?.({ scrollEnabled: !held }), []);
  const pick = useCallback((focus: Focus) => setPanel({ kind: 'muscle', id: focus.id, focus }), []);
  useFocusEffect(
    useCallback(() => {
      setWeek(loadWeek());
    }, []),
  );
  const stats = useMemo(() => summarize(week), [week]);
  const exercises = Array.from(
    new Map(week.flatMap((p) => p.items.map((e) => [e.exercise_id, e] as const))).values(),
  );
  const unknown = exercises.filter((e) => !e.direct.length && !e.indirect.length);
  const max = Math.max(10, ...stats.map((r) => r.direct));
  function count(id: number, n: number) {
    setSetting('muscles.week.' + id, String(n));
    setWeek((old) => old.map((p) => (p.id === id ? { ...p, count: n } : p)));
  }
  function assign(value: Targets | null) {
    if (panel?.kind !== 'target') return;
    saveTargets(panel.id, value);
    setWeek(loadWeek());
    setPanel(null);
  }
  const close = useCallback(() => setPanel(null), []);
  const backRef = useRef<(() => void) | null>(null);
  const sessions = week.reduce((n, p) => n + p.count, 0);
  const openWeek = () => setPanel({ kind: 'week' });
  if (!week.length)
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
          <View style={[styles.row, { marginHorizontal: -6 }]}>
            <QIconButton
              flat
              color={C.accentInk}
              label="Come funziona"
              icon={(color, size) => <Ionicons name="information-circle-outline" size={size} color={color} />}
              onPress={() =>
                Alert.alert(
                  'Settimana tipo',
                  'Tocca le schede per includerle o escluderle. Con la matita imposti la frequenza. Il colore indica le serie dirette. Trascina il corpo per ruotarlo, usa due dita per ingrandirlo e tocca un muscolo per vedere gli esercizi.',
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
          <View style={{ marginHorizontal: -8 }}>
            <MuscleBody stats={stats} onPick={pick} onHold={hold} />
          </View>
          <View
            style={[
              styles.row,
              { flexWrap: 'wrap', borderTopWidth: 1, borderColor: '#ffffff09', paddingTop: 13, paddingBottom: 6 },
            ]}
          >
            {['0', '1–3', '4–6', '7–9', '10+ serie'].map((l, i) => (
              <View key={l} style={[styles.row, { gap: 4 }]}>
                <View style={{ backgroundColor: palette[i], width: 12, height: 12, borderRadius: 4 }} />
                <Muted>{l}</Muted>
              </View>
            ))}
          </View>
        </Card>
        <View style={[styles.row, { marginTop: 8 }]}>
          <SectionTitle>Volume settimanale</SectionTitle>
          <Muted>
            {sessions} {sessions === 1 ? 'seduta' : 'sedute'}
          </Muted>
        </View>
        <Card>
          {stats
            .slice(1)
            .sort((a, b) => b.direct - a.direct)
            .map((r) => (
              <Pressable
                key={r.id}
                accessibilityRole="button"
                style={[styles.row, { minHeight: 48 }]}
                onPress={() => setPanel({ kind: 'muscle', id: r.id })}
              >
                <Text style={styles.label}>{r.name}</Text>
                <View style={styles.track}>
                  <View
                    style={{ height: 7, width: `${(100 * r.direct) / max}%`, backgroundColor: tint(r.direct) }}
                  />
                </View>
                <Text style={styles.title}>{r.direct} ›</Text>
              </Pressable>
            ))}
        </Card>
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
          Stima basata sulle associazioni degli esercizi. Una serie può coinvolgere più gruppi muscolari. Le serie
          indirette sono indicate a parte.
        </Muted>
        <Muted>
          Modello 3D basato su BodyParts3D, © The Database Center for Life Science, licenza CC BY 4.0, modificato, e su
          Human Base Meshes di Blender Studio, CC0.
        </Muted>
      </ScrollView>
      <Modal
        visible={!!panel}
        onRequestClose={() => (panel?.kind === 'muscle' && backRef.current ? backRef.current() : close())}
        transparent
        animationType="none"
        statusBarTranslucent
        navigationBarTranslucent
      >
        <View
          style={
            panel?.kind === 'muscle'
              ? { flex: 1 }
              : [styles.sheet, { paddingTop: safe.top + 6, paddingBottom: safe.bottom + 8 }]
          }
        >
          {panel?.kind === 'muscle' ? (
            <Detail backRef={backRef} {...panel} stats={stats} close={close} edit={openWeek} />
          ) : (
            <ScrollView contentContainerStyle={styles.group}>
              <View style={styles.row}>
                <Text style={[styles.title, { flex: 1 }]}>
                  {panel?.kind === 'target' ? panel.name : 'Settimana tipo'}
                </Text>
                <Button
                  title={panel?.kind === 'target' ? 'Annulla' : 'Fine'}
                  variant="ghost"
                  small
                  onPress={close}
                />
              </View>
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
