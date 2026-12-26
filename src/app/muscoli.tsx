import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState, useEffect } from 'react';
import {
  Animated,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
  StyleSheet,
  Easing,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { QChip, QIconButton, qText } from 'quiete';
import { useTopBarSpace } from '../components/AppHeader';
import { useActiveBarSpace } from '../components/ActiveWorkoutBar';
import { Button, Card, Muted, SectionTitle } from '../components/ui';
import { Figure, MuscleBody, type Focus } from '../components/MuscleBody';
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
function Detail({
  stats,
  id,
  focus,
  close,
  edit,
}: {
  stats: Summary;
  id: number;
  focus?: Focus;
  close: () => void;
  edit: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const { plans, direct, indirect, sessions, name } = stats[id];
  const [expanded, setExpanded] = useState<number | undefined>(plans[0]?.id);
  const [progress] = useState(() => new Animated.Value(0));
  const h = Math.min(height * 0.32, width * 0.83);
  const canvasWidth = Math.min(360, width);
  const w = focus ? Math.min(width * focus.scale, h * focus.scale * 1.5) : 0;
  useEffect(() => {
    const motion = Animated.timing(progress, {
      toValue: 1,
      duration: 620,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: true,
    });
    motion.start();
    return () => motion.stop();
  }, [progress]);
  const interp = (a: number, b: number) => progress.interpolate({ inputRange: [0, 1], outputRange: [a, b] });
  const dismiss = () =>
    Animated.timing(progress, { toValue: 0, duration: 290, useNativeDriver: true }).start(({ finished }) => {
      if (finished) close();
    });
  return (
    <>
      <View style={[styles.row, { paddingHorizontal: 16 }]}>
        <QIconButton
          flat
          color={C.accentInk}
          label="Indietro"
          icon={(color, size) => <Ionicons name="chevron-back" size={size} color={color} />}
          onPress={dismiss}
        />
        <Text style={[styles.title, { flex: 1, textAlign: 'center' }]}>{name}</Text>
        <QIconButton
          flat
          color={C.accentInk}
          label="Modifica frequenze"
          icon={(color, size) => <Ionicons name="pencil-outline" size={size} color={color} />}
          onPress={edit}
        />
      </View>
      {focus && (
        <View style={{ height: h, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View
            style={{
              width: canvasWidth,
              height: (canvasWidth * 1000) / 480,
              transform: [
                { translateX: interp(0, (0.5 - focus.cx) * w) },
                { translateY: interp(0, ((0.5 - focus.cy) * w * 1000) / 480) },
                { scale: interp((0.48 * h) / canvasWidth, w / canvasWidth) },
              ],
            }}
          >
            <Figure source={focus.pose} width={canvasWidth} stats={stats} selected={id} />
          </Animated.View>
        </View>
      )}
      <Animated.ScrollView
        style={{ flex: 1, transform: [{ translateY: interp(130, 0) }], opacity: interp(0, 1) }}
        contentContainerStyle={[styles.group, { paddingBottom: 30 }]}
      >
        <Card style={styles.row}>
          {[
            [direct, 'Serie dirette', '#bdda95'],
            [indirect, 'Serie indirette', C.accentInk],
            [sessions, sessions === 1 ? 'Seduta' : 'Sedute', C.ink],
          ].map(([n, label, color]) => (
            <View key={label} style={{ alignItems: 'center', flex: 1 }}>
              <Text style={[styles.title, { fontSize: 24, lineHeight: 32, color: String(color) }]}>{n}</Text>
              <Muted>{label}</Muted>
            </View>
          ))}
        </Card>
        <SectionTitle>Settimana tipo</SectionTitle>
        {plans.length === 0 && <Muted>Nessun esercizio associato nelle schede attive.</Muted>}
        {plans.map((p) => (
          <Card key={p.id} style={{ gap: 10 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: expanded === p.id }}
              onPress={() => setExpanded(expanded === p.id ? undefined : p.id)}
              style={styles.row}
            >
              <Text style={styles.label}>
                {p.name} ×{p.count}
              </Text>
              <Text style={[styles.title, { color: '#bdda95' }]}>{p.direct}</Text>
              <Text style={styles.link}>
                {p.indirect} {expanded === p.id ? '⌃' : '⌄'}
              </Text>
            </Pressable>
            {expanded === p.id &&
              p.rows.map((r) => (
                <View style={styles.row} key={r.id}>
                  <Text style={styles.label}>{r.name}</Text>
                  <Text style={{ color: r.primary ? '#bdda95' : C.accentInk }}>
                    {r.sets}{' '}
                    {r.primary ? (r.sets === 1 ? 'diretta' : 'dirette') : r.sets === 1 ? 'indiretta' : 'indirette'}
                  </Text>
                </View>
              ))}
          </Card>
        ))}
      </Animated.ScrollView>
    </>
  );
}

export default function MusclesScreen() {
  const top = useTopBarSpace(),
    bottom = useActiveBarSpace(),
    safe = useSafeAreaInsets();
  const [week, setWeek] = useState(loadWeek);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [mapping, setMapping] = useState(false);
  const choose = useRef<(id: number) => void>(() => {});
  const ready = useCallback((fn: (id: number) => void) => {
    choose.current = fn;
  }, []);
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
  const close = () => setPanel(null);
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
        contentContainerStyle={[styles.group, { paddingTop: top, paddingBottom: safe.bottom + bottom + 24 }]}
      >
        <Card style={{ gap: 10 }}>
          <View style={styles.row}>
            <Text style={styles.title}>Settimana tipo</Text>
            <Button small variant="ghost" icon="pencil-outline" title="Frequenze" onPress={openWeek} />
          </View>
          <View style={styles.wrap}>
            {week.map((p) => (
              <Pressable
                key={p.id}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: !!p.count }}
                onPress={() => count(p.id, p.count ? 0 : 1)}
                style={{
                  flexGrow: 1,
                  flexBasis: 66,
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: 44,
                  borderRadius: 14,
                  backgroundColor: p.count ? C.accentSoft : C.surface,
                  borderWidth: 1,
                  borderColor: p.count ? C.accentSoft : C.line,
                }}
              >
                <Text style={{ ...qText.caption, color: p.count ? C.accentInk : C.inkMuted, textAlign: 'center' }}>
                  {p.name}
                  {p.count > 1 ? ' ×' + p.count : ''}
                </Text>
              </Pressable>
            ))}
          </View>
          <MuscleBody stats={stats} onPick={pick} onReady={ready} />
          <View style={[styles.row, { flexWrap: 'wrap' }]}>
            {['0', '1–3', '4–6', '7–9', '10+ serie'].map((l, i) => (
              <View key={l} style={[styles.row, { gap: 4 }]}>
                <View style={{ backgroundColor: palette[i], width: 12, height: 12, borderRadius: 4 }} />
                <Muted>{l}</Muted>
              </View>
            ))}
          </View>
        </Card>
        <Muted>
          Trascina per ruotare. Tocca un muscolo per ingrandirlo. Il colore indica le serie dirette programmate.
        </Muted>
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
        <SectionTitle>Volume settimanale</SectionTitle>
        <Card>
          {stats
            .slice(1)
            .sort((a, b) => b.direct - a.direct)
            .map((r) => (
              <Pressable
                key={r.id}
                accessibilityRole="button"
                style={[styles.row, { minHeight: 48 }]}
                onPress={() => {
                  setPanel({ kind: 'muscle', id: r.id });
                  choose.current(r.id);
                }}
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
        <Muted>
          Stima basata sulle associazioni degli esercizi. Una serie può coinvolgere più gruppi muscolari. Le serie
          indirette sono indicate a parte.
        </Muted>
      </ScrollView>
      <Modal visible={!!panel} onRequestClose={close} animationType="fade" statusBarTranslucent>
        <View style={[styles.sheet, { paddingTop: safe.top + 6, paddingBottom: safe.bottom + 8 }]}>
          {panel?.kind === 'muscle' ? (
            <Detail {...panel} stats={stats} close={close} edit={openWeek} />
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
