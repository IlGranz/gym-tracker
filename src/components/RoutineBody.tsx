import { QClayInset, QNumber, qEase, qText, useQ } from 'quiete';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { nearestTurn, seenFromBehind, wholeBody } from '../lib/body3d';
import { fmtDecimal } from '../lib/format';
import { muscles } from '../lib/muscles';
import { volumeColor } from '../lib/muscleVolume';
import { leadChange, muscleChanges, type MuscleChange } from '../lib/routineVolume';
import { C, clay, clayInset, R, S, themed } from '../lib/theme';
import { useKeyboardShown } from './ActiveWorkoutBar';
import { BodySurface, BodyTouch, IVORY, regionColors } from './BodyCanvas';
import { BodyScene, easeInOut } from './bodyScene';
import { Legend, VOLUME_LEGEND } from './Legend';
import { Card, Muted } from './ui';

/** The body at the top of the page, and in the small window once the page scrolls. */
const HEIGHT = 300;
const SMALL = { width: 112, height: 148 };
/** Room for the name of the muscle that just changed, above the small body. */
const LABEL = 60;
/**
 * The body leaves with the page. Once it is out of sight the small window fades in, this many points later;
 * on the way back it starts to fade at LEAVE_AT, and is gone when the body is about to come into view.
 */
const ENTER_AT = 48;
const LEAVE_AT = 24;
const ENTER_MS = 520;
const LEAVE_MS = 260;
/** The small window arrives from slightly above its place, and slightly smaller. */
const DROP = 14;
const SCALE = 0.96;
/** How long the muscles that changed stand out, and how long the label stays. */
const PULSE_MS = 1100;
const LABEL_MS = 2200;

/** 0 to 1 between `a` and `b`, with a soft start and end. */
function smooth(a: number, b: number, v: number) {
  'worklet';
  const u = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return u * u * (3 - 2 * u);
}

/** Front and back side by side, or the front figure alone in the small window. */
class RoutineScene extends BodyScene {
  small = false;

  resize(width: number) {
    this.resizeTo(width, HEIGHT);
    this.arrange(false);
  }
  /** Changes view at once, while the body is out of sight; the figures face the usual way again. */
  show(small: boolean) {
    if (small === this.small) return;
    this.small = small;
    this.spin = 0;
    this.cancel('look');
    this.arrange(true);
  }
  private arrange(reset: boolean) {
    const { width, height } = this.canvas;
    this.views = [0, 1].map((i) => {
      const rect = this.small
        ? { x: i * (width + 2), y: 3, width: SMALL.width, height: SMALL.height - 6 }
        : { x: (i * width) / 2, y: 0, width: width / 2, height };
      const yaw = reset ? undefined : this.views[i]?.camera.yaw;
      return { rect, camera: wholeBody(rect, yaw ?? i * Math.PI) };
    });
    this.invalidate();
  }
  private yaws(goals: number[]) {
    const from = this.views.map((v) => v.camera.yaw);
    const to = from.map((yaw, i) => nearestTurn(yaw, goals[i]));
    return (t: number) =>
      this.views.forEach((v, i) => {
        v.camera = { ...v.camera, yaw: from[i] + (to[i] - from[i]) * t };
      });
  }
  /** Turns the small body until the muscle can be seen. */
  look(group: number, animate: boolean) {
    this.spin = 0;
    const turn = this.yaws(seenFromBehind(group) ? [Math.PI, 0] : [0, Math.PI]);
    const step = (k: number) => {
      turn(k);
      this.invalidate();
    };
    if (animate) this.tween('look', 520, easeInOut, step);
    else step(1);
  }
}

const colorsOf = (sets: number[]) => sets.map((n, id) => volumeColor(id, n, IVORY));

/**
 * The scrolling page of the routine editor, with the 3D body colored by the week's sets on top. When the
 * body has scrolled away it appears in a small window at the bottom right; after a change the muscles
 * involved stand out. One canvas does both, so the model is in memory once: it floats over the page, and
 * changes place while it is out of sight.
 */
export function RoutineBodyPage({ sets, unmapped, top, bottom, children }: {
  /** Weekly sets of each muscle. */
  sets: number[];
  /** Exercises of the routine without muscles. */
  unmapped: string[];
  /** Room under the top bar, and at the bottom of the screen. */
  top: number;
  bottom: number;
  children: ReactNode;
}) {
  const { reduce } = useQ();
  const keyboard = useKeyboardShown();
  const [scene] = useState(() => new RoutineScene());
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [small, setSmall] = useState(false);
  const [opened] = useState(sets);
  const [label, setLabel] = useState<MuscleChange | null>(null);
  const page = useAnimatedRef<Animated.ScrollView>();
  const width = Math.max(0, size.width - 2 * S[4]);

  // From here on the big body is above the screen.
  const hidden = top + HEIGHT;
  const scroll = useSharedValue(0);
  /** Where the page is: past the body or not. */
  const past = useSharedValue(false);
  /** Where the canvas is: in the small window or in the card. It follows once the change cannot be seen. */
  const docked = useSharedValue(true);
  const shown = useSharedValue(0);
  const labelled = useSharedValue(0);

  const wanted = useRef(false);
  const dock = useCallback(() => {
    if (wanted.current) return;
    scene.show(false);
    docked.set(true);
  }, [scene, docked]);
  useEffect(() => {
    if (wanted.current === small) return;
    wanted.current = small;
    if (small) {
      scene.show(true);
      docked.set(false);
      shown.set(withTiming(1, { duration: reduce ? 0 : ENTER_MS * (1 - shown.get()), easing: Easing.linear }));
    } else if (reduce || scroll.get() <= hidden) {
      // Already back at the body, as after a jump: there is no time for the window to fade.
      shown.set(0);
      dock();
    } else {
      shown.set(withTiming(0, { duration: LEAVE_MS * shown.get(), easing: Easing.linear }, (done) => {
        if (done) runOnJS(dock)();
      }));
    }
  }, [scene, small, reduce, hidden, scroll, docked, shown, dock]);
  const onScroll = useAnimatedScrollHandler((e) => {
    const y = e.contentOffset.y;
    scroll.set(y);
    const next = y > hidden + (past.value ? LEAVE_AT : ENTER_AT);
    if (next !== past.value) {
      past.set(next);
      runOnJS(setSmall)(next);
    }
    if (!next && !docked.value && y <= hidden) runOnJS(dock)();
  });
  useEffect(() => {
    if (width) scene.resize(width);
  }, [scene, width]);

  // The latest sets drawn: a change of theme or of size must not count as a change of the routine.
  const drawn = useRef<number[] | null>(null);
  useEffect(() => {
    const before = drawn.current;
    drawn.current = sets;
    const colors = colorsOf(sets);
    const changes = before ? muscleChanges(before, sets) : [];
    const lead = leadChange(changes);
    if (!lead) {
      if (!before) scene.setColors(regionColors(colors), false);
      return;
    }
    scene.setColors(regionColors(colors, undefined, new Set(changes.map((c) => c.id))), !reduce);
    if (scene.small) scene.look(lead.id, !reduce);
    setLabel(lead);
  }, [scene, sets, reduce]);
  useEffect(() => {
    if (!label) return;
    labelled.value = withTiming(1, { duration: reduce ? 0 : 260, easing: qEase.soft });
    const pulse = setTimeout(() => scene.setColors(regionColors(colorsOf(drawn.current!)), !reduce), PULSE_MS);
    const hide = setTimeout(() => {
      labelled.value = withTiming(0, { duration: reduce ? 0 : 260, easing: qEase.soft });
    }, LABEL_MS);
    return () => {
      clearTimeout(pulse);
      clearTimeout(hide);
    };
  }, [label, labelled, reduce, scene]);

  const goal = { x: size.width - SMALL.width - S[4], y: size.height - SMALL.height - bottom - S[4] };
  const windowStyle = useAnimatedStyle(() => {
    if (docked.value)
      return { width, height: HEIGHT, opacity: 1, transform: [{ translateX: S[4] }, { translateY: top - scroll.value }, { scale: 1 }] };
    const e = smooth(0, 1, shown.value) * (reduce ? 1 : smooth(hidden, hidden + LEAVE_AT, scroll.value));
    return {
      width: SMALL.width,
      height: SMALL.height,
      opacity: e,
      transform: [{ translateX: goal.x }, { translateY: goal.y - DROP * (1 - e) }, { scale: SCALE + (1 - SCALE) * e }],
    };
  });
  const skinStyle = useAnimatedStyle(() => ({ opacity: docked.value ? 0 : 1, top: docked.value ? 0 : -LABEL * labelled.value }));
  const labelStyle = useAnimatedStyle(() => ({ opacity: docked.value ? 0 : Math.max(0, labelled.value * 2 - 1) }));

  const hold = (held: boolean) => {
    if (held) scene.cancel('look');
  };
  const changes = muscleChanges(opened, sets);
  return (
    <View style={{ flex: 1 }} onLayout={(e) => setSize({ width: Math.round(e.nativeEvent.layout.width), height: e.nativeEvent.layout.height })}>
      <Animated.ScrollView
        ref={page}
        onScroll={onScroll}
        scrollEventThrottle={16}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: S[4], paddingTop: top, paddingBottom: bottom + S[6] + SMALL.height }}
      >
        <Card style={styles.card}>
          <View style={styles.stage}>
            {state === 'loading' && <ActivityIndicator color={C.accentInk} />}
            {state === 'failed' && <Muted>Impossibile mostrare il modello 3D.</Muted>}
            {state === 'ready' && (
              <BodyTouch
                scene={scene}
                label="Modello 3D del corpo, colorato con le serie della settimana tipo."
                style={StyleSheet.absoluteFill}
                onHold={(held) => {
                  hold(held);
                  // The page must not scroll while a finger turns the body.
                  page.current?.setNativeProps?.({ scrollEnabled: !held });
                }}
              />
            )}
          </View>
          <Legend items={VOLUME_LEGEND} />
          <View style={styles.summary}>
            {changes.length ? (
              <Muted style={styles.center}>
                {'Modifiche: '}
                {changes.slice(0, 3).map((c, i) => (
                  <Text key={c.id} style={{ color: C.ink }}>
                    {i ? ', ' : ''}
                    {muscles[c.id]} {c.to > c.from ? '+' : '−'}
                    {fmtDecimal(Math.abs(c.to - c.from))}
                  </Text>
                ))}
                {changes.length > 3 ? ` e altri ${changes.length - 3}` : ''}
              </Muted>
            ) : (
              <Muted style={styles.center}>Serie della settimana tipo</Muted>
            )}
            {unmapped.length ? <Muted style={styles.center}>Senza muscoli associati: {unmapped.join(', ')}</Muted> : null}
          </View>
        </Card>
        {children}
      </Animated.ScrollView>

      {width > 0 && state !== 'failed' && (
        <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, small && keyboard ? { opacity: 0 } : null]}>
          <Animated.View pointerEvents={small && !keyboard ? 'box-none' : 'none'} style={[styles.window, windowStyle]}>
            <Animated.View pointerEvents="none" style={[styles.skin, skinStyle]}>
              <QClayInset shadow={clayInset.base} radius={R.lg} />
            </Animated.View>
            <View pointerEvents="none" style={styles.clip}>
              <BodySurface scene={scene} width={width} height={HEIGHT} onReady={() => setState('ready')} onError={() => setState('failed')} />
            </View>
            <Animated.View pointerEvents="none" style={[styles.label, labelStyle]}>
              {label ? (
                <>
                  <Text style={styles.labelName} numberOfLines={2} maxFontSizeMultiplier={1}>
                    {muscles[label.id]}
                  </Text>
                  <View style={styles.labelRow}>
                    <View style={[styles.dot, { backgroundColor: volumeColor(label.id, label.to, IVORY) }]} />
                    <Text style={styles.labelSets} maxFontSizeMultiplier={1}>
                      {fmtDecimal(label.from)} → {fmtDecimal(label.to)}
                    </Text>
                  </View>
                </>
              ) : null}
            </Animated.View>
            {small && (
              <BodyTouch
                scene={scene}
                label="Corpo 3D in piccolo. Trascina per girarlo, tocca per tornare in cima."
                style={StyleSheet.absoluteFill}
                turnWidth={SMALL.width * 1.6}
                onHold={hold}
                onTap={() => page.current?.scrollTo({ y: 0, animated: !reduce })}
              />
            )}
          </Animated.View>
        </View>
      )}
    </View>
  );
}

/** "9 esercizi · 19 serie", with the figures that roll as in the steppers. */
export function RoutineTotals({ exercises, sets }: { exercises: number; sets: number }) {
  const style = [qText.caption, { color: C.inkMuted }];
  return (
    <View style={styles.totals}>
      <QNumber value={exercises} style={style} />
      <Muted>esercizi ·</Muted>
      <QNumber value={sets} style={style} />
      <Muted>serie</Muted>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  card: { paddingHorizontal: S[3], paddingTop: 0, paddingBottom: S[3], marginBottom: S[5] },
  stage: { height: HEIGHT, marginHorizontal: -S[3], alignItems: 'center', justifyContent: 'center' },
  summary: { borderTopWidth: 1, borderColor: '#ffffff09', paddingTop: 10, marginTop: 10, minHeight: 47, gap: S[1] },
  center: { textAlign: 'center' },
  window: { position: 'absolute', left: 0, top: 0 },
  skin: { position: 'absolute', left: 0, right: 0, bottom: 0, borderRadius: R.lg, backgroundColor: C.surfaceRaised, ...clay.float },
  clip: { ...StyleSheet.absoluteFill, overflow: 'hidden', borderRadius: R.lg },
  label: { position: 'absolute', left: 0, right: 0, top: -LABEL, height: LABEL, paddingHorizontal: S[2], alignItems: 'center', justifyContent: 'flex-end' },
  labelName: { ...qText.caption, fontSize: 12, lineHeight: 15, color: C.ink, textAlign: 'center' },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  labelSets: { ...qText.caption, fontSize: 14, lineHeight: 20, color: C.ink, fontVariant: ['tabular-nums'] },
  dot: { width: 12, height: 12, borderRadius: 4 },
  totals: { flexDirection: 'row', gap: 4, marginTop: S[2], marginBottom: S[5] },
}));
