import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, {
  cancelAnimation, Easing, FadeOut, useAnimatedStyle, useDerivedValue, useSharedValue,
  withTiming, type SharedValue,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { qEase, qText, qTokens, useQ, type QViewRef } from 'quiete';
import { quiete } from 'quiete/tokens';
import { C, clay, getAppTheme, R, S, themed, useAppTheme, type AppThemeName } from '../lib/theme';
import type { PRHit } from '../lib/stats';
import { clip, ease, EXIT, FLIGHT, hop, MOTION, sparkPoint, type Point, type RecordOrigin } from '../lib/recordMotion';

const parts = {
  top: require('../../assets/g1/top.png'),
  happy: require('../../assets/g1/pr.png'),
  middle: require('../../assets/g1/mid.png'),
  base: require('../../assets/g1/base.png'),
};
// The star is shaded, so a tintColor would flatten it: each theme has its own image.
const stars: Record<AppThemeName, number> = {
  gymYellow: require('../../assets/g1/star.png'),
  gymBlue: require('../../assets/g1/star-blue.png'),
};
const { sun, sky } = quiete.palette;
const trail = Array.from({ length: 21 }, (_, i) => 20 - i);
const flakes = Array.from({ length: 31 }, (_, i) => i);

type Route = { from: Point | null; pin: Point; height: number; width: number };
type Clock = SharedValue<number>;
type RGB = [number, number, number];

/** The banner's colors, all from the theme's accent. */
type Tone = {
  accent: string;
  /** Text, ring and border: the accent lifted toward white. */
  light: string;
  lightRgb: RGB;
  /** The head of the spark's trail. */
  spark: string;
  sheen: string;
  panel: string;
  edge: string;
  star: number;
};
type EffectProps = { route: SharedValue<Route | null>; time: Clock; tone: Tone };

function rgb(hex: string): RGB {
  const n = parseInt(hex.slice(1, 7), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** `a` moved toward white by `t` (0 to 1). */
function lift(a: RGB, t: number): RGB {
  return a.map((v) => Math.round(v + (255 - v) * t)) as RGB;
}

function css([r, g, b]: RGB) {
  return `rgb(${r}, ${g}, ${b})`;
}

function toneFor(theme: AppThemeName): Tone {
  const c = qTokens.themes[theme];
  const accent = rgb(c.accent);
  const light = lift(accent, 0.35);
  return {
    accent: c.accent,
    light: css(light),
    lightRgb: light,
    spark: css(lift(accent, 0.6)),
    sheen: css(lift(accent, 0.75)),
    panel: c.accentSoft,
    edge: `${c.accent}38`,
    star: stars[theme],
  };
}

function glow(id: 'halo' | 'sheen' | 'panel', tone: Tone) {
  const Gradient = id === 'halo' ? RadialGradient : LinearGradient;
  return (
    <Svg width="100%" height="100%" pointerEvents="none">
      <Defs>
        <Gradient id={id} {...(id === 'halo' ? { cx: '50%', cy: '50%', r: '50%' } : { x1: '0%', y1: '0%', x2: '90%', y2: '30%' })}>
          {id === 'panel' ? [
            <Stop key="a" offset="0" stopColor={tone.panel} />,
            <Stop key="b" offset="0.42" stopColor={C.surfaceRaised} />,
            <Stop key="c" offset="1" stopColor={C.surface} />,
          ] : id === 'halo' ? [
            <Stop key="a" offset="0" stopColor={tone.accent} stopOpacity={0.85} />,
            <Stop key="b" offset="0.62" stopColor={tone.accent} stopOpacity={0.4} />,
            <Stop key="c" offset="1" stopColor={tone.accent} stopOpacity={0} />,
          ] : [
            <Stop key="a" offset="0.31" stopColor={tone.sheen} stopOpacity={0} />,
            <Stop key="b" offset="0.48" stopColor={tone.sheen} stopOpacity={0.16} />,
            <Stop key="c" offset="0.6" stopColor={tone.sheen} stopOpacity={0} />,
          ]}
        </Gradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  );
}

// All moving pieces use the same timeline on the UI thread.
function Plates({ time, size, tone }: { time: Clock; size: number; tone: Tone }) {
  const base = useAnimatedStyle(() => {
    const t = time.value;
    return { transform: [{ translateY: -5 * hop((t - 500) / 270) + hop((t - 990) / 140) }] };
  });
  const middle = useAnimatedStyle(() => {
    const t = time.value;
    const jump = hop((t - 466) / 424);
    return { transform: [
      { translateY: -14 * jump + 1.5 * hop((t - 292) / 155) + hop((t - 990) / 140) - hop((t - 1060) / 215) },
      { rotate: `${2 * jump}deg` },
    ] };
  });
  const head = useAnimatedStyle(() => {
    const t = time.value;
    const jump = hop((t - 435) / 560);
    const rebound = hop((t - 1060) / 215);
    const dy = -28 * jump + 3 * hop((t - 292) / 155) + 2.6 * hop((t - 990) / 140) - 3 * rebound;
    return { transform: [{ translateY: dy }, { rotate: `${-8 * jump + 3 * rebound}deg` }] };
  });
  const focused = useAnimatedStyle(() => ({ opacity: time.value <= 480 ? 1 : 0 }));
  const proud = useAnimatedStyle(() => ({ opacity: time.value > 480 ? 1 : 0 }));
  const halo = useAnimatedStyle(() => ({
    opacity: 0.27 + 0.6 * hop((time.value - 435) / 560) + 0.6 * hop((time.value - 945) / 400),
  }));
  const image = { position: 'absolute' as const, width: size, height: size };
  return (
    <>
      <Animated.View style={[styles.halo, halo]}>{glow('halo', tone)}</Animated.View>
      <Animated.Image source={parts.base} fadeDuration={0} style={[image, base]} />
      <Animated.Image source={parts.middle} fadeDuration={0} style={[image, middle]} />
      <Animated.View style={[image, head]}>
        <Animated.Image source={parts.top} fadeDuration={0} style={[image, focused]} />
        <Animated.Image source={parts.happy} fadeDuration={0} style={[image, proud]} />
      </Animated.View>
      <Twinkle time={time} star={tone.star} small={false} />
      <Twinkle time={time} star={tone.star} small />
    </>
  );
}

function Twinkle({ time, star, small }: { time: Clock; star: number; small: boolean }) {
  const style = useAnimatedStyle(() => {
    const t = (time.value - (small ? 1096 : 1004)) / 340;
    return { transform: [{ translateY: 3 * (1 - ease(t)) }, { rotate: `${45 * (1 - ease(t))}deg` }, { scale: ease(t) + 0.28 * hop(t) }] };
  });
  return <Animated.Image source={star} fadeDuration={0} style={[small ? styles.small : styles.large, style]} />;
}

function Spark({ route, time, tone, index }: EffectProps & { index: number }) {
  const strength = 1 - index / 21;
  const radius = index === 0 ? 8 : 4.2 * strength + 0.4;
  const style = useAnimatedStyle(() => {
    const path = route.value;
    const t = time.value / 435;
    const q = t - index * 0.0092;
    if (!path?.from || q < 0 || t >= 1) return { opacity: 0 };
    const { x, y } = sparkPoint(path.from, path.pin, path.height, q);
    return { opacity: strength, transform: [
      { translateX: x - radius }, { translateY: y - radius }, { rotate: `${q * 3.2}rad` },
    ] };
  });
  if (!index) return <Animated.Image source={tone.star} fadeDuration={0} style={[styles.spark, style]} />;
  return <Animated.View style={[{
    position: 'absolute', width: radius * 2, height: radius * 2, borderRadius: radius,
    backgroundColor: index < 3 ? tone.spark : tone.accent,
  }, style]} />;
}

function Ring({ route, time, tone, start }: EffectProps & { start: boolean }) {
  const style = useAnimatedStyle(() => {
    const t = (time.value - (start ? 0 : 435)) / 410;
    const center = start ? route.value?.from : route.value?.pin;
    if (!center || t < 0 || t > 1) return { opacity: 0 };
    const r = start ? 14 + 28 * ease(t) : 6 + 31 * ease(t);
    return { opacity: 1 - (start ? ease(t) : t), transform: [
      { translateX: center.x - 42 }, { translateY: center.y - 42 }, { scale: r / 42 },
    ] };
  });
  return <Animated.View style={[styles.ring, { borderColor: tone.light }, style]} />;
}

function Flake({ route, time, tone, index }: EffectProps & { index: number }) {
  const star = index % 4 === 0;
  const angle = 2 * Math.PI * index / flakes.length;
  const speed = 62 + index * 19 % 65;
  const dx = Math.cos(angle) * speed * 1.72;
  const dy = Math.sin(angle) * speed - 95;
  const style = useAnimatedStyle(() => {
    const t = (time.value - 962 - (index % 5) * 16) / (520 + (index % 6) * 52);
    const pin = route.value?.pin;
    if (!pin || t <= 0 || t >= 1) return { opacity: 0 };
    const x = t * dx;
    const y = -32 + dy * t + 117 * t * t;
    // Keep the entire score area clear, including when several PRs are listed.
    if (x > 44 && y > -85 && y < 44) return { opacity: 0 };
    return { opacity: clip((1 - t) * 2.1) * clip(10 * t), transform: [
      { translateX: pin.x + x - (star ? 8 : 1.6) }, { translateY: pin.y + y - (star ? 8 : 4) },
      { rotate: `${index + t * 5}rad` }, { scale: star ? Math.sin(Math.PI * t) : 1 },
    ] };
  });
  if (star) return <Animated.Image source={tone.star} fadeDuration={0} style={[styles.spark, style]} />;
  // The theme's own tint plus the two palette colors, so the burst stays festive in both themes.
  return <Animated.View style={[styles.confetti, { backgroundColor: [tone.light, sun, sky, '#fff8e4'][index % 4] }, style]} />;
}

type Props = {
  top: number;
  origin: RecordOrigin | null;
  exercise: string;
  hits: PRHit[];
  onDismiss: () => void;
};

export function RecordBanner({ top, origin, exercise, hits, onDismiss }: Props) {
  const { reduce, haptic } = useQ();
  const { width, fontScale } = useWindowDimensions();
  const size = width < 360 || fontScale > 1.3 ? 56 : width < 388 ? 67 : 76;
  const layer = useRef<QViewRef>(null);
  const stack = useRef<QViewRef>(null);
  const route = useSharedValue<Route | null>(null);
  const clock = useSharedValue(reduce ? MOTION : 0);
  const theme = useAppTheme();
  const tone = useMemo(() => toneFor(theme), [theme]);
  const [lr, lg, lb] = tone.lightRgb;

  useLayoutEffect(() => {
    if (reduce) {
      clock.set(MOTION);
      return;
    }
    let disposed = false;
    let started = false;
    const start = (path: Route | null) => {
      if (disposed || started) return;
      started = true;
      route.set(path);
      clock.set(withTiming(MOTION, { duration: MOTION, easing: Easing.linear }));
    };
    // The banner must never wait on a measurement: without one it plays without the spark.
    const fallback = setTimeout(() => start(null), 120);
    layer.current?.measureInWindow((left, y, w, h) => {
      stack.current?.measureInWindow((x, sy, sw, sh) => {
        if (!sw || !sh || !h || !w) return;
        const pin = { x: x - left + sw / 2, y: sy - y + sh * 0.76 };
        const rect = origin?.rect;
        let from: Point | null = null;
        if (rect) {
          const point = { x: rect.x - left + rect.width / 2, y: rect.y - y + rect.height / 2 };
          if (point.y > 0 && point.y < h && point.x > 0 && point.x < w) from = point;
        }
        start({ pin, width: w, height: h, from });
      });
    });
    return () => {
      disposed = true;
      clearTimeout(fallback);
      cancelAnimation(clock);
    };
  }, [origin, clock, reduce, route]);

  const time = useDerivedValue(() => {
    const ms = clock.value;
    return ms < FLIGHT ? ms * 435 / FLIGHT : ms - FLIGHT + 435;
  });
  const entry = useAnimatedStyle(() => {
    const e = ease((clock.value - 55) / 300);
    // Keep the first layout untransformed to measure the resting location of the pin.
    if (!clock.value) return { opacity: 0 };
    return { opacity: e, transform: [
      { translateY: -24 * (1 - e) + 2 * hop((time.value - 990) / 140) },
      { scale: 1 - 0.07 * (1 - e) },
    ] };
  });
  const flash = useAnimatedStyle(() => ({ opacity: 0.8 * hop((time.value - 980) / 510) }));
  const sheen = useAnimatedStyle(() => ({
    transform: [{ translateX: width * (-1.15 + 2.3 * clip((time.value - 1020) / 650)) }],
  }));
  const score = useAnimatedStyle(() => {
    const pop = hop((time.value - 940) / 340);
    return {
      // The accent's light tint, flashing toward white at the pop.
      color: `rgb(${Math.round(lr + (255 - lr) * pop)}, ${Math.round(lg + (255 - lg) * pop)}, ${Math.round(lb + (255 - lb) * pop)})`,
      transform: [{ translateY: -2 * pop }, { scale: 0.88 + 0.12 * ease((time.value - 170) / 280) + 0.145 * pop }],
    };
  });
  const [first, ...more] = hits;
  // A value updated while the banner is already up (a higher record for the same exercise)
  // settles: a short rise and fade-in on a wrapper, so the banner's own motion is untouched.
  const settle = useSharedValue(1);
  const shownKey = first.label + first.value;
  const shown = useRef(shownKey);
  useEffect(() => {
    if (shown.current === shownKey) return;
    shown.current = shownKey;
    if (reduce) return;
    settle.set(0);
    settle.set(withTiming(1, { duration: qTokens.duration.quick, easing: qEase.soft }));
  }, [shownKey, reduce, settle]);
  const settled = useAnimatedStyle(() => ({ opacity: 0.5 + 0.5 * settle.value, transform: [{ translateY: 5 * (1 - settle.value) }] }));
  const label = hits.map(hit => hit.label + ' ' + hit.value).join(', ');
  return (
    <View pointerEvents="box-none" ref={layer} collapsable={false} style={StyleSheet.absoluteFill}>
      {/* The exit fade sits on a wrapper: the entry style animates the banner's own opacity. */}
      <Animated.View style={[styles.slot, { top }]} pointerEvents="box-none" exiting={reduce ? undefined : FadeOut.duration(EXIT)}>
        <Animated.View style={[styles.banner, entry]}>
          <View style={styles.clip} pointerEvents="none">{glow('panel', tone)}</View>
          <Pressable
            accessibilityRole="button"
            accessibilityLiveRegion="polite"
            accessibilityLabel={`Nuovo record. ${exercise}. ${label}`}
            accessibilityHint="Chiudi il messaggio"
            onPress={() => { haptic('light'); onDismiss(); }}
            style={styles.inner}
          >
            <View ref={stack} collapsable={false} style={{ width: size, height: size }} pointerEvents="none" accessible={false}>
              <Plates time={time} size={size} tone={tone} />
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.row}>
                <Ionicons name="trophy-outline" size={15} color={tone.light} />
                <Text style={styles.eyebrow}>Nuovo record</Text>
              </View>
              <Animated.View style={settled}><Animated.Text style={[styles.value, score]}>{first.value}</Animated.Text></Animated.View>
              <Text style={styles.exercise}>{exercise} <Text style={styles.meta}>· {first.label}</Text></Text>
              {more.map(hit => <Text style={styles.meta} key={hit.label}>{hit.label} · {hit.value}</Text>)}
            </View>
          </Pressable>
          {!reduce && (
            <View pointerEvents="none" style={styles.clip}>
              <Animated.View style={[StyleSheet.absoluteFill, sheen]}>{glow('sheen', tone)}</Animated.View>
              <Animated.View style={[styles.highlight, flash]} />
            </View>
          )}
        </Animated.View>
      </Animated.View>
      {!reduce && (
        <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Ring route={route} time={time} tone={tone} start />
          <Ring route={route} time={time} tone={tone} start={false} />
          {trail.map(i => <Spark key={'s' + i} route={route} time={time} tone={tone} index={i} />)}
          {flakes.map(i => <Flake key={'f' + i} route={route} time={time} tone={tone} index={i} />)}
        </View>
      )}
    </View>
  );
}

const styles = themed(() => {
  const tone = toneFor(getAppTheme());
  return StyleSheet.create({
    slot: { position: 'absolute', left: S[4], right: S[4] },
    banner: { borderRadius: R.lg, backgroundColor: C.surfaceRaised, ...clay.raisedFloat },
    clip: { ...StyleSheet.absoluteFill, borderRadius: R.lg, overflow: 'hidden', borderWidth: 1, borderColor: tone.edge },
    inner: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: S[4], paddingVertical: S[3], gap: S[4] },
    halo: { position: 'absolute', inset: -16 },
    highlight: { ...StyleSheet.absoluteFill, borderRadius: R.lg, borderWidth: 1.5, borderColor: tone.light },
    row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    eyebrow: { ...qText.label, fontSize: 11, letterSpacing: 1.4, color: tone.light, textTransform: 'uppercase', flexShrink: 1 },
    value: { ...qText.numberMd, fontSize: 29, lineHeight: 36, color: tone.light, transformOrigin: 'left center' },
    exercise: { ...qText.caption, color: C.ink },
    meta: { ...qText.caption, color: C.inkMuted },
    spark: { position: 'absolute', width: 16, height: 16 },
    confetti: { position: 'absolute', width: 3.2, height: 8, borderRadius: 2 },
    ring: { position: 'absolute', width: 84, height: 84, borderRadius: 42, borderWidth: 2 },
    small: { position: 'absolute', width: 11, height: 11, top: 13, right: -9 },
    large: { position: 'absolute', width: 18, height: 18, top: -3, right: -6 },
  });
});
