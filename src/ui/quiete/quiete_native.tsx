// Quiete — React Native components (Expo). Written by hand next to quiete.tokens.js.
//
// The native stack for the Quiete apps. One file, like quiete_widgets.dart was for Flutter:
//   QuieteProvider  picks the app's one theme; useQ() reads colors, tokens and reduced motion
//   qText / qFont   the type scale with Manrope (load quieteFonts with expo-font's useFonts)
//   QButton QCard QChip QSwitch QToast    the base components
//   QHalo           the Halo: an accent glow breathes in behind a card whose task is complete
//   QField          floating label that rises letter by letter and cuts the border ("Rise")
//   QSegment QTabBar the fluid pill: slow start, faster in the middle, soft landing
//   QFloatingTabBar the tab bar floating over the page (qTabBarSpace: the room to leave)
//   QLoadingButton  the Morph: label -> Breathe cloud -> check or alert -> back
//   QDeleteButton   the Melt: confirm without a dialog, a close dot melts out of the pill
//   QSheet          bottom sheet: rises softly, 1:1 drag, closes past 100px, swipeable pages
//   QBlurStack      the last few additions; new cards fly out of the add button
//   QFinishWave     the one loud moment: an iridescent wave and a dark frosted haze
//   QBreathe        the particle loader
//
// Dependencies (install with `npx expo install`): react-native-reanimated (with
// react-native-worklets), @shopify/react-native-skia, expo-blur, @expo-google-fonts/manrope.
// They are native modules: use a development build, not Expo Go. On the web, load Skia's
// CanvasKit first (LoadSkiaWeb from @shopify/react-native-skia/lib/module/web).
//
// Differences from the web version, on purpose: the fluid pill blurs with the `filter` style,
// which works on the web and on Android 12+ only (elsewhere it just squashes), and the blur
// stack moves without motion blur. Everything else follows the same timings and curves as the web components.

import React, {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  interpolate,
  interpolateColor,
  runOnJS,
  useAnimatedReaction,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import {
  BlendMode,
  BlurMask,
  Canvas,
  Circle,
  Group,
  Path,
  Picture,
  PointMode,
  Skia,
  StrokeCap,
  SweepGradient,
  useClock,
  vec,
} from '@shopify/react-native-skia';
import { BlurTargetView, BlurView } from 'expo-blur';
import {
  Manrope_400Regular,
  Manrope_500Medium,
  Manrope_600SemiBold,
  Manrope_700Bold,
  Manrope_800ExtraBold,
} from '@expo-google-fonts/manrope';
// @ts-ignore: plain JS tokens, generated from tokens.json
import { quiete } from './quiete.tokens';

/* ---------------------------------------------------------------- tokens and theme */

export type QThemeName = 'recipes' | 'gymYellow' | 'gymBlue';
export type QColors = {
  bg: string; surface: string; surfaceRaised: string; surfaceSunken: string;
  line: string; lineField: string; lineStrong: string;
  ink: string; inkMuted: string; inkFaint: string;
  accent: string; onAccent: string; accentInk: string; accentSoft: string;
  tintWarm: string; tintCool: string; focus: string;
  success: string; warning: string; danger: string; scrim: string;
  shadowClay: string; shadowClaySm: string; shadowClayAccent: string; shadowClayPressed: string; shadowFloat: string;
};

export const qTokens = quiete as unknown as {
  themes: Record<QThemeName, QColors>;
  space: Record<1 | 2 | 3 | 4 | 5 | 6 | 7 | 8, number>;
  radius: { sm: number; md: number; lg: number; xl: number; full: number };
  duration: { instant: number; quick: number; letter: number; base: number; slow: number; gentle: number; stagger: number };
  easing: Record<'soft' | 'glide' | 'settle' | 'exit' | 'sheet' | 'fluid', [number, number, number, number]>;
};
const S = qTokens.space;
const R = qTokens.radius;
const D = qTokens.duration;
const ease = (k: keyof typeof qTokens.easing) => {
  const [a, b, c, d] = qTokens.easing[k];
  return Easing.bezier(a, b, c, d);
};
/** The six curves of the system, ready for withTiming. */
export const qEase = {
  soft: ease('soft'), glide: ease('glide'), settle: ease('settle'),
  exit: ease('exit'), sheet: ease('sheet'), fluid: ease('fluid'),
};

/** Pass to expo-font's useFonts before rendering any Quiete text. */
export const quieteFonts = {
  Manrope_400Regular, Manrope_500Medium, Manrope_600SemiBold, Manrope_700Bold, Manrope_800ExtraBold,
};
const FAMILY: Record<string, string> = {
  '400': 'Manrope_400Regular', '500': 'Manrope_500Medium', '600': 'Manrope_600SemiBold',
  '700': 'Manrope_700Bold', '800': 'Manrope_800ExtraBold',
};
/** Manrope at a weight: custom fonts pick the weight by family name, not by fontWeight. */
export const qFont = (weight: '400' | '500' | '600' | '700' | '800' = '400'): TextStyle => ({ fontFamily: FAMILY[weight] });
type TypeKey = 'display' | 'title1' | 'title2' | 'headline' | 'body' | 'callout' | 'caption' | 'label';
const TYPE = (quiete as any).type as Record<string, { fontSize: number; lineHeight: number; fontWeight: string; letterSpacing?: number }>;
/** The type scale as React Native text styles. */
export const qText = Object.fromEntries(
  Object.entries(TYPE).map(([k, v]) => [k, {
    fontFamily: FAMILY[v.fontWeight] ?? FAMILY['400'],
    fontSize: v.fontSize,
    lineHeight: v.lineHeight,
    ...(v.letterSpacing ? { letterSpacing: v.letterSpacing } : null),
  } as TextStyle]),
) as Record<TypeKey, TextStyle> & Record<string, TextStyle>;

type QContext = { c: QColors; theme: QThemeName };
const ThemeContext = createContext<QContext>({ c: qTokens.themes.recipes, theme: 'recipes' });
/** The color behind the current content: QField uses it to cut its border cleanly. */
const GroundContext = createContext<string | null>(null);

/** Each app has one fixed theme: wrap the app once. */
export function QuieteProvider({ theme, children }: { theme: QThemeName; children: React.ReactNode }) {
  const value = useMemo(() => ({ c: qTokens.themes[theme], theme }), [theme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
/** Colors of the app's theme, the tokens, and whether the user asked for reduced motion. */
export function useQ() {
  const { c, theme } = useContext(ThemeContext);
  const reduce = useReducedMotion();
  return { c, theme, reduce, t: qTokens };
}
/** Sets the ground color for the fields inside (cards and the sheet already do it). */
export function QGround({ color, children }: { color: string; children: React.ReactNode }) {
  return <GroundContext.Provider value={color}>{children}</GroundContext.Provider>;
}

/* ---------------------------------------------------------------- Press */

/** The Press: squashes (1.02 × 0.94) in dur-instant while the finger is down, puffs back with settle. */
export function QPressable({
  onPress, children, style, disabled, squash = [1.02, 0.94], onPressedChange, accessibilityLabel, accessibilityRole = 'button',
}: {
  onPress?: () => void;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
  squash?: [number, number];
  onPressedChange?: (down: boolean) => void;
  accessibilityLabel?: string;
  accessibilityRole?: 'button' | 'tab' | 'switch' | 'none';
}) {
  const { reduce } = useQ();
  const p = useSharedValue(0);
  const set = (down: boolean) => {
    p.value = reduce ? (down ? 1 : 0) : withTiming(down ? 1 : 0, down ? { duration: D.instant, easing: qEase.soft } : { duration: D.base, easing: qEase.settle });
    onPressedChange?.(down);
  };
  const anim = useAnimatedStyle(() => ({
    transform: [{ scaleX: 1 + (squash[0] - 1) * p.value }, { scaleY: 1 + (squash[1] - 1) * p.value }],
  }));
  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => set(true)}
      onPressOut={() => set(false)}
      disabled={disabled}
      accessibilityRole={accessibilityRole === 'none' ? undefined : accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
    >
      <Animated.View style={[style, anim]}>{children}</Animated.View>
    </Pressable>
  );
}

/* ---------------------------------------------------------------- Button */

export type QButtonVariant = 'primary' | 'soft' | 'ghost' | 'danger';
/** The 52px clay pill. One primary per screen; label starts with a verb. */
export function QButton({
  label, onPress, variant = 'primary', small, block, icon, disabled, style,
}: {
  label: string;
  onPress?: () => void;
  variant?: QButtonVariant;
  small?: boolean;
  block?: boolean;
  /** A 20px icon before the label, drawn in the given color. */
  icon?: (color: string) => React.ReactNode;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { c } = useQ();
  const [down, setDown] = useState(false);
  const fill = variant === 'primary' ? c.accent : variant === 'ghost' ? 'transparent' : c.surface;
  const fg = variant === 'primary' ? c.onAccent : variant === 'soft' ? c.ink : variant === 'danger' ? c.danger : c.accentInk;
  const shadow = variant === 'ghost' || disabled ? undefined
    : down ? c.shadowClayPressed
    : variant === 'primary' ? c.shadowClayAccent
    : small ? c.shadowClaySm : c.shadowClay;
  return (
    <QPressable
      onPress={onPress}
      disabled={disabled}
      onPressedChange={setDown}
      squash={variant === 'ghost' ? [0.97, 0.97] : [1.02, 0.94]}
      accessibilityLabel={label}
      style={[
        {
          minHeight: small ? 40 : 52,
          paddingHorizontal: variant === 'ghost' ? S[3] : small ? S[4] : S[5],
          borderRadius: R.full,
          backgroundColor: fill,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: S[2],
          alignSelf: block ? 'stretch' : 'flex-start',
          opacity: disabled ? 0.4 : 1,
        },
        shadow ? ({ boxShadow: shadow } as ViewStyle) : null,
        style,
      ]}
    >
      {icon?.(fg)}
      <Text numberOfLines={1} style={[qText.callout, qFont('700'), { color: fg, fontSize: small ? 13 : 15 }]}>{label}</Text>
    </QPressable>
  );
}

/* ---------------------------------------------------------------- Card */

/** A clay cushion: one card, one thing. Tints tell content types apart. */
export function QCard({
  title, meta, tint, onPress, children, style,
}: {
  title?: string;
  meta?: string;
  tint?: 'warm' | 'cool' | 'accent';
  onPress?: () => void;
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { c } = useQ();
  const [down, setDown] = useState(false);
  const fill = tint === 'warm' ? c.tintWarm : tint === 'cool' ? c.tintCool : tint === 'accent' ? c.accentSoft : c.surface;
  const body = (
    <QGround color={fill}>
      {title ? <Text style={[qText.headline, { color: c.ink }]}>{title}</Text> : null}
      {meta ? <Text style={[qText.caption, { color: c.inkMuted, marginTop: S[1] }]}>{meta}</Text> : null}
      {children}
    </QGround>
  );
  const box: StyleProp<ViewStyle> = [
    { backgroundColor: fill, borderRadius: R.lg, paddingHorizontal: S[5], paddingVertical: S[4] },
    { boxShadow: down ? c.shadowClayPressed : c.shadowClay } as ViewStyle,
    style,
  ];
  if (!onPress) return <View style={box}>{body}</View>;
  return (
    <QPressable onPress={onPress} onPressedChange={setDown} squash={[0.98, 0.98]} style={box}>
      {body}
    </QPressable>
  );
}

/* ---------------------------------------------------------------- Halo */
const HALO_REST = 0.3;
/** "#rrggbb" -> "rgba(r, g, b, a)". */
function hexAlpha(hex: string, a: number) {
  const n = parseInt(hex.slice(1, 7), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}
/** The Halo: wrap a card whose task can be completed (all the sets of an exercise, every item
 *  of a list). When `on` turns true an accent glow breathes in behind it (dur-slow, ease-soft),
 *  then settles into a faint steady halo (dur-gentle, ease-fluid); when it turns false the glow
 *  fades out (dur-base). Mounted already on, it shows the settled halo with no breath; with
 *  reduced motion it just switches. radius: the card's corner radius. */
export function QHalo({ on, radius = R.lg, children, style }: {
  on: boolean;
  radius?: number;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { c, reduce } = useQ();
  const glow = useSharedValue(on ? HALO_REST : 0);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (!on) glow.value = reduce ? 0 : withTiming(0, { duration: D.base, easing: qEase.fluid });
    else if (reduce) glow.value = HALO_REST;
    else glow.value = withSequence(
      withTiming(1, { duration: D.slow, easing: qEase.soft }),
      withTiming(HALO_REST, { duration: D.gentle, easing: qEase.fluid }),
    );
  }, [on, reduce, glow]);
  const a = useAnimatedStyle(() => ({ opacity: glow.value }));
  return (
    <View style={style}>
      <Animated.View
        pointerEvents="none"
        style={[
          { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: radius, backgroundColor: c.surface },
          { boxShadow: `0 0 32px 6px ${hexAlpha(c.accent, 0.55)}` } as ViewStyle,
          a,
        ]}
      />
      {children}
    </View>
  );
}

/* ---------------------------------------------------------------- Chip */

/** Filter chip: raised when off; on, it sinks and accent-soft spreads like a drop from the finger. */
export function QChip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const { c, reduce } = useQ();
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const v = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    v.value = reduce ? (on ? 1 : 0) : withTiming(on ? 1 : 0, { duration: D.slow, easing: qEase.soft });
  }, [on, reduce, v]);
  const x = at?.x ?? size.w / 2, y = at?.y ?? size.h / 2;
  const reach = Math.hypot(Math.max(x, size.w - x), Math.max(y, size.h - y)) * 1.1;
  const drop = useAnimatedStyle(() => ({ transform: [{ scale: v.value }] }));
  const check = useAnimatedStyle(() => ({ width: 16 * v.value, marginRight: 6 * v.value }));
  return (
    <Pressable
      onPress={onPress}
      onPressIn={(e) => setAt({ x: e.nativeEvent.locationX, y: e.nativeEvent.locationY })}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={label}
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      style={[
        { alignSelf: 'flex-start', minHeight: 40, paddingHorizontal: S[4], borderRadius: R.full, backgroundColor: c.surface, overflow: 'hidden', flexDirection: 'row', alignItems: 'center' },
        { boxShadow: on ? c.shadowClayPressed : c.shadowClaySm } as ViewStyle,
      ]}
    >
      <Animated.View
        pointerEvents="none"
        style={[{ position: 'absolute', left: x - reach, top: y - reach, width: reach * 2, height: reach * 2, borderRadius: reach, backgroundColor: c.accentSoft }, drop]}
      />
      <Animated.View style={[{ height: 16, overflow: 'hidden' }, check]}>
        <DrawnCheck color={c.accentInk} size={16} progress={1} />
      </Animated.View>
      <Text style={[qText.callout, qFont('600'), { fontSize: 14, lineHeight: 20, color: on ? c.accentInk : c.ink }]}>{label}</Text>
    </Pressable>
  );
}

/* ---------------------------------------------------------------- Switch */

/** Turns a setting on and off at once. The thumb stretches while pressed and settles on release. */
export function QSwitch({ value, onValueChange, label }: { value: boolean; onValueChange: (v: boolean) => void; label: string }) {
  const { c, reduce } = useQ();
  const on = useSharedValue(value ? 1 : 0);
  const press = useSharedValue(0);
  useEffect(() => {
    on.value = reduce ? (value ? 1 : 0) : withTiming(value ? 1 : 0, { duration: D.base, easing: qEase.settle });
  }, [value, reduce, on]);
  const thumb = useAnimatedStyle(() => ({
    width: 26 + 6 * press.value,
    transform: [{ translateX: on.value * (22 - 6 * press.value) }],
  }));
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      onPress={() => onValueChange(!value)}
      onPressIn={() => { press.value = withTiming(1, { duration: D.quick, easing: qEase.soft }); }}
      onPressOut={() => { press.value = withTiming(0, { duration: D.base, easing: qEase.settle }); }}
      style={[
        { width: 56, height: 34, borderRadius: R.full, backgroundColor: value ? c.accent : c.surfaceSunken },
        { boxShadow: value ? c.shadowClayPressed : `${c.shadowClayPressed}, inset 0 0 0 1px ${c.lineStrong}` } as ViewStyle,
      ]}
    >
      <Animated.View
        style={[
          { position: 'absolute', top: 4, left: 4, height: 26, borderRadius: R.full, backgroundColor: c.surfaceRaised },
          { boxShadow: c.shadowClaySm } as ViewStyle,
          thumb,
        ]}
      />
    </Pressable>
  );
}

/* ---------------------------------------------------------------- Toast */

/** Confirms what was just done, offers Undo, leaves by itself after ~2.5s. Show one at a time. */
export function QToast({
  message, actionLabel, onAction, onHide, icon, duration = 2500,
}: {
  /** null hides it. */
  message: string | null;
  actionLabel?: string;
  onAction?: () => void;
  /** Called when it has left (after duration, or after the action). */
  onHide: () => void;
  icon?: (color: string) => React.ReactNode;
  duration?: number;
}) {
  const { c, reduce } = useQ();
  const v = useSharedValue(0);
  const [shown, setShown] = useState<string | null>(message);
  useEffect(() => {
    if (!message) return;
    setShown(message);
    cancelAnimation(v);
    v.value = 0;
    v.value = reduce ? 1 : withTiming(1, { duration: D.slow, easing: qEase.settle });
    const id = setTimeout(() => leave(), duration);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message]);
  const leave = () => {
    v.value = withTiming(2, { duration: D.base, easing: qEase.exit }, (done) => {
      if (done) runOnJS(onHide)();
    });
  };
  const anim = useAnimatedStyle(() => {
    const out = Math.max(0, v.value - 1);
    return {
      opacity: Math.min(1, v.value) * (1 - out),
      transform: [{ translateY: 24 * (1 - Math.min(1, v.value)) + 8 * out }, { scale: 1 - 0.04 * out }],
    };
  });
  if (!shown) return null;
  return (
    <Animated.View
      accessibilityLiveRegion="polite"
      accessibilityRole="alert"
      style={[
        { flexDirection: 'row', alignItems: 'center', gap: S[3], minHeight: 56, paddingLeft: S[4], paddingRight: actionLabel ? S[2] : S[4], borderRadius: R.lg, backgroundColor: c.surfaceRaised },
        { boxShadow: `${c.shadowClay}, ${c.shadowFloat}` } as ViewStyle,
        anim,
      ]}
    >
      {icon ? icon(c.success) : <CircleCheck color={c.success} size={22} />}
      <Text numberOfLines={1} style={[qText.callout, { color: c.ink, flex: 1 }]}>{shown}</Text>
      {actionLabel ? <QButton variant="ghost" small label={actionLabel} onPress={() => { onAction?.(); leave(); }} /> : null}
    </Animated.View>
  );
}

/* ---------------------------------------------------------------- small drawn icons */

function DrawnCheck({ color, size, progress }: { color: string; size: number; progress: number | SharedValue<number> }) {
  const path = useMemo(() => {
    const s = size / 24;
    const p = Skia.PathBuilder.Make();
    p.moveTo(5 * s, 12.5 * s); p.lineTo(9.5 * s, 17 * s); p.lineTo(19 * s, 7.5 * s);
    return p.detach();
  }, [size]);
  return (
    <Canvas style={{ width: size, height: size }} pointerEvents="none">
      <Path path={path} color={color} style="stroke" strokeWidth={2.25 * size / 24} strokeCap="round" strokeJoin="round" start={0} end={progress} />
    </Canvas>
  );
}
function DrawnAlert({ color, size, progress }: { color: string; size: number; progress: SharedValue<number> }) {
  const path = useMemo(() => {
    const s = size / 24;
    const p = Skia.PathBuilder.Make();
    p.moveTo(12 * s, 6 * s); p.lineTo(12 * s, 14 * s); p.moveTo(12 * s, 18 * s); p.lineTo(12 * s, 18.01 * s);
    return p.detach();
  }, [size]);
  return (
    <Canvas style={{ width: size, height: size }} pointerEvents="none">
      <Path path={path} color={color} style="stroke" strokeWidth={2.25 * size / 24} strokeCap="round" start={0} end={progress} />
    </Canvas>
  );
}
function CircleCheck({ color, size }: { color: string; size: number }) {
  const path = useMemo(() => {
    const s = size / 24;
    const p = Skia.PathBuilder.Make();
    p.addCircle(12 * s, 12 * s, 10 * s);
    p.moveTo(8.5 * s, 12.2 * s); p.lineTo(11 * s, 14.7 * s); p.lineTo(15.8 * s, 9.6 * s);
    return p.detach();
  }, [size]);
  return (
    <Canvas style={{ width: size, height: size }} pointerEvents="none">
      <Path path={path} color={color} style="stroke" strokeWidth={1.75 * size / 24} strokeCap="round" strokeJoin="round" />
    </Canvas>
  );
}

/* ---------------------------------------------------------------- Field */

/** The text field: the label sits inside and, on focus or with text, rises letter by letter onto
 *  the border and cuts it. Flat on purpose: it is clear where you type. */
export function QField({
  label, value, onChangeText, help, error, hint, style, multiline, ...rest
}: {
  label: string;
  value: string;
  onChangeText: (s: string) => void;
  help?: string;
  /** Error text: turns the border, the label and the help line to danger. */
  error?: string | null;
  /** An example, shown only once the label is out of the way. */
  hint?: string;
  style?: StyleProp<ViewStyle>;
} & Omit<TextInputProps, 'value' | 'onChangeText' | 'placeholder' | 'style'>) {
  const { c, reduce } = useQ();
  const ground = useContext(GroundContext) ?? c.bg;
  const [focus, setFocus] = useState(false);
  const raised = focus || value.length > 0;
  const letters = useMemo(() => Array.from(label), [label]);
  const step = Math.min(35, D.letter / Math.max(1, letters.length));
  const bad = !!error;
  const border = bad ? c.danger : focus ? c.focus : c.lineField;
  const upColor = bad ? c.danger : c.accentInk;
  return (
    <View style={style}>
      <View style={{ paddingTop: 10 }}>
        <TextInput
          {...rest}
          value={value}
          onChangeText={onChangeText}
          multiline={multiline}
          accessibilityLabel={label}
          placeholder={raised && focus ? hint : undefined}
          placeholderTextColor={c.inkMuted + 'b3'}
          selectionColor={c.accentInk}
          cursorColor={c.accentInk}
          onFocus={(e) => { setFocus(true); rest.onFocus?.(e); }}
          onBlur={(e) => { setFocus(false); rest.onBlur?.(e); }}
          style={[
            qText.body,
            {
              color: c.ink,
              minHeight: multiline ? 140 : 44,
              paddingHorizontal: 12,
              paddingVertical: 11,
              borderWidth: 1.5,
              borderColor: border,
              borderRadius: R.md,
              textAlignVertical: multiline ? 'top' : 'center',
            },
          ]}
        />
        <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', left: 6, top: 20, flexDirection: 'row' }}>
          {letters.map((ch, i) => (
            <RiseLetter
              key={i}
              ch={ch}
              raised={raised}
              delay={reduce ? 0 : i * step}
              reduce={reduce}
              first={i === 0}
              last={i === letters.length - 1}
              ground={ground}
              down={c.inkMuted}
              up={upColor}
            />
          ))}
        </View>
      </View>
      {error || help ? (
        <Text style={[qText.caption, qFont('400'), { marginTop: 6, color: bad ? c.danger : c.inkMuted }]}>{error ?? help}</Text>
      ) : null}
    </View>
  );
}
function RiseLetter({ ch, raised, delay, reduce, first, last, ground, down, up }: {
  ch: string; raised: boolean; delay: number; reduce: boolean; first: boolean; last: boolean; ground: string; down: string; up: string;
}) {
  const t = useSharedValue(raised ? 1 : 0);
  useEffect(() => {
    t.value = reduce
      ? withTiming(raised ? 1 : 0, { duration: D.letter, easing: qEase.soft })
      : withDelay(delay, withTiming(raised ? 1 : 0, { duration: D.letter, easing: qEase.soft }));
  }, [raised, delay, reduce, t]);
  const box = useAnimatedStyle(() => ({ transform: [{ translateY: -22 * t.value }] }));
  const txt = useAnimatedStyle(() => ({
    fontSize: 16 - 3 * t.value,
    color: interpolateColor(t.value, [0, 1], [down, up]),
  }));
  return (
    <Animated.View style={[{ backgroundColor: ground, paddingLeft: first ? 3 : 0, paddingRight: last ? 3 : 0 }, box]}>
      <Animated.Text style={[qText.body, raised ? qFont('500') : qFont('400'), { lineHeight: 24 }, txt]}>{ch === ' ' ? ' ' : ch}</Animated.Text>
    </Animated.View>
  );
}

/* ---------------------------------------------------------------- Fluid pill: segment and tab bar */

type FluidLook = {
  pad: number;
  cellHeight: number;
  track: ViewStyle;
  pill: ViewStyle;
  base: string;
  selected: string;
};
/** The fluid move shared by QSegment and QTabBar: the pill sets off slowly, speeds up and lands
 *  softly (ease-fluid over dur-gentle), squashing a little on the way; the labels change color
 *  exactly where it passes (a second copy of the cells, clipped to the pill). */
function Fluid({
  count, index, onChange, look, renderCell, labels, role,
}: {
  count: number;
  index: number;
  onChange?: (i: number) => void;
  look: FluidLook;
  renderCell: (i: number, color: string) => React.ReactNode;
  labels: string[];
  role: 'tab' | 'button';
}) {
  const { reduce } = useQ();
  const [sel, setSel] = useState(index);
  const [held, setHeld] = useState<number | null>(null);
  const [width, setWidth] = useState(0);
  const pos = useSharedValue(index);
  const prog = useSharedValue(1);
  const cell = useSharedValue(0);
  const go = useCallback((i: number, notify: boolean) => {
    setSel(i);
    if (reduce) { pos.value = i; prog.value = 1; }
    else {
      pos.value = withTiming(i, { duration: D.gentle, easing: qEase.fluid });
      prog.value = 0;
      prog.value = withTiming(1, { duration: D.gentle, easing: Easing.linear });
    }
    if (notify) onChange?.(i);
  }, [onChange, pos, prog, reduce]);
  useEffect(() => { if (index !== sel) go(index, false); }, [index]); // eslint-disable-line react-hooks/exhaustive-deps
  const onLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    setWidth(w);
    cell.value = (w - 2 * look.pad) / count;
  };
  const pill = useAnimatedStyle(() => {
    const bell = prog.value >= 1 ? 0 : Math.sin(Math.PI * Math.pow(prog.value, 0.8));
    return {
      left: look.pad + pos.value * cell.value,
      width: cell.value,
      transform: [{ scaleX: 1 + 0.05 * bell }, { scaleY: 1 - 0.1 * bell }],
      // The pill blurs on the way and lands sharp. `filter` blurs on the web and on Android 12+;
      // elsewhere it is ignored. Stronger than the web (5px) because a phone screen is dense.
      filter: `blur(${(10 * bell).toFixed(2)}px)`,
    };
  });
  // The colored copy of the cells blurs with the pill.
  const window = useAnimatedStyle(() => {
    const bell = prog.value >= 1 ? 0 : Math.sin(Math.PI * Math.pow(prog.value, 0.8));
    return { left: look.pad + pos.value * cell.value, width: cell.value, filter: `blur(${(5 * bell).toFixed(2)}px)` };
  });
  const inner = useAnimatedStyle(() => ({ left: -pos.value * cell.value, width: cell.value * count }));
  const row = (color: string) => (
    <View style={{ flexDirection: 'row', flex: 1 }}>
      {Array.from({ length: count }, (_, i) => (
        <HeldCell key={i} held={held === i} height={look.cellHeight}>{renderCell(i, color)}</HeldCell>
      ))}
    </View>
  );
  return (
    <View
      onLayout={onLayout}
      accessibilityRole={role === 'tab' ? 'tablist' : undefined}
      style={[{ padding: look.pad, borderRadius: R.full, flexDirection: 'row' }, look.track]}
    >
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: look.pad, bottom: look.pad, borderRadius: R.full }, look.pill, pill]} />
      <View pointerEvents="none" style={{ flex: 1, flexDirection: 'row' }}>{row(look.base)}</View>
      {width > 0 ? (
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: look.pad, bottom: look.pad, borderRadius: R.full, overflow: 'hidden' }, window]}>
          <Animated.View style={[{ position: 'absolute', top: 0, bottom: 0, flexDirection: 'row' }, inner]}>{row(look.selected)}</Animated.View>
        </Animated.View>
      ) : null}
      <View style={[StyleSheet.absoluteFill, { padding: look.pad, flexDirection: 'row' }]}>
        {Array.from({ length: count }, (_, i) => (
          <Pressable
            key={i}
            style={{ flex: 1 }}
            accessibilityRole={role}
            accessibilityLabel={labels[i]}
            accessibilityState={{ selected: i === sel }}
            onPressIn={() => setHeld(i)}
            onPressOut={() => setHeld(null)}
            onPress={() => { if (i !== sel) go(i, true); }}
          />
        ))}
      </View>
    </View>
  );
}
function HeldCell({ held, height, children }: { held: boolean; height: number; children: React.ReactNode }) {
  const s = useSharedValue(1);
  useEffect(() => { s.value = withTiming(held ? 0.96 : 1, { duration: D.base, easing: qEase.settle }); }, [held, s]);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return <Animated.View style={[{ flex: 1, minHeight: height, alignItems: 'center', justifyContent: 'center' }, anim]}>{children}</Animated.View>;
}

/** Two to four views of the same content. Default: accent pill; soft: raised surface pill. */
export function QSegment({ labels, index = 0, onChange, soft }: { labels: string[]; index?: number; onChange?: (i: number) => void; soft?: boolean }) {
  const { c } = useQ();
  const look: FluidLook = {
    pad: 4,
    cellHeight: 44,
    track: { backgroundColor: c.surfaceSunken, boxShadow: c.shadowClayPressed } as ViewStyle,
    pill: (soft
      ? { backgroundColor: c.surfaceRaised, boxShadow: c.shadowClaySm }
      : { backgroundColor: c.accent, boxShadow: c.shadowClayAccent }) as ViewStyle,
    base: c.inkMuted,
    selected: soft ? c.accentInk : c.onAccent,
  };
  return (
    <Fluid
      count={labels.length}
      index={index}
      onChange={onChange}
      look={look}
      labels={labels}
      role="tab"
      renderCell={(i, color) => (
        <Text numberOfLines={1} style={[qText.callout, qFont('600'), { fontSize: 14, lineHeight: 20, color, paddingHorizontal: S[3] }]}>{labels[i]}</Text>
      )}
    />
  );
}

export type QTabItem = { label: string; icon: (color: string, size: number) => React.ReactNode };
const TAB_BAR_HEIGHT = 2 * S[2] + 52; // track padding + cell

/** The room a QFloatingTabBar takes at the bottom of the screen. Add it to the bottom padding
 *  of every scrolling screen under the bar, so the last row can scroll clear of it. */
export function qTabBarSpace(bottomInset = 0) {
  return bottomInset + S[2] + TAB_BAR_HEIGHT + S[4];
}

/** The tab bar floating over the page: only the oval and its shadow, nothing behind them, so the
 *  page scrolls under the bar and shows all around it. Render it last, over the screens (as the
 *  custom tabBar of expo-router Tabs it floats on its own). bottomInset: the safe area bottom. */
export function QFloatingTabBar({ bottomInset = 0, ...props }: React.ComponentProps<typeof QTabBar> & { bottomInset?: number }) {
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: S[4], paddingBottom: bottomInset + S[2] }}>
      <QTabBar {...props} />
    </View>
  );
}

/** Bottom navigation: 3 to 5 items, a 22px icon and a one-word label each. With iconOnly the
 *  labels are hidden (24px icons) and stay as accessibility labels. */
export function QTabBar({ items, index = 0, onChange, style, iconOnly }: { items: QTabItem[]; index?: number; onChange?: (i: number) => void; style?: StyleProp<ViewStyle>; iconOnly?: boolean }) {
  const { c } = useQ();
  const look: FluidLook = {
    pad: S[2],
    cellHeight: 52,
    track: { backgroundColor: c.surface, boxShadow: c.shadowClay } as ViewStyle,
    pill: { backgroundColor: c.accentSoft, boxShadow: c.shadowClayPressed } as ViewStyle,
    base: c.inkMuted,
    selected: c.accentInk,
  };
  return (
    <View style={style}>
      <Fluid
        count={items.length}
        index={index}
        onChange={onChange}
        look={look}
        labels={items.map((it) => it.label)}
        role="tab"
        renderCell={(i, color) => (
          <View style={{ alignItems: 'center', gap: 2 }}>
            {items[i].icon(color, iconOnly ? 24 : 22)}
            {/* A long one-word label (e.g. "Allenamento") shrinks to fit its cell (not on the web). */}
            {iconOnly ? null : (
              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={[qText.label, qFont('600'), { fontSize: 12, lineHeight: 16, color, paddingHorizontal: 2 }]}>{items[i].label}</Text>
            )}
          </View>
        )}
      />
    </View>
  );
}

/* ---------------------------------------------------------------- Breathe */

type BreatheBase = { pts: number[]; n: number };
function breatheBase(n: number): BreatheBase {
  const pts: number[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - ((i + 0.5) / n) * 2, rr = Math.sqrt(1 - y * y), th = golden * i;
    let h = Math.sin(i * 12.9898) * 43758.5453; h -= Math.floor(h);
    let j = Math.sin(i * 78.233) * 12543.31; j -= Math.floor(j);
    // a little jitter so the points never read as a grid
    pts.push(Math.cos(th) * rr + (h - 0.5) * 0.03, y + (j - h) * 0.02, Math.sin(th) * rr + (j - 0.5) * 0.03, 0.5 + h * 0.8);
  }
  return { pts, n };
}

/** The Quiete loader: a cloud of points on a slowly turning sphere that breathes in and out
 *  (one breath every 4.2 s) while two ripples travel over it. Pair it with a line of text. */
export function QBreathe({
  size = 160, color, spin = 1, count, running = true, style,
}: {
  size?: number;
  /** accent-ink by default. */
  color?: string;
  /** Turning speed, × the calm default (the loading button uses 4.5). */
  spin?: number;
  count?: number;
  running?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { c, reduce } = useQ();
  const ink = color ?? c.accentInk;
  const n = count ?? Math.max(90, Math.min(1800, Math.round(size * size * 0.085)));
  const base = useMemo(() => breatheBase(n), [n]);
  const clock = useClock();
  const frozen = useSharedValue(0);
  const live = running && !reduce;
  useEffect(() => { if (!live) frozen.value = clock.value; }, [live, clock, frozen]);
  const picture = useDerivedValue(() => {
    const W = size, H = size, LAYERS = 9;
    const t = (live ? clock.value : frozen.value) / 1000;
    const small = size < 80, floor = small ? 0.35 : 0.1;
    const Rr = size * 0.33, dot = Math.max(small ? 0.9 : 0.55, Rr / 120);
    const inhale = 0.5 - 0.5 * Math.cos((t * Math.PI * 2) / 4.2);
    const swell = 1 + 0.09 * inhale, ripple = 0.06 + 0.09 * inhale, twist = 0.55 * Math.sin(t * 0.45);
    const ay = t * 0.32 * spin, ax = 0.42 + 0.1 * Math.sin(t * 0.27);
    const cy = Math.cos(ay), sy = Math.sin(ay), cx = Math.cos(ax), sx = Math.sin(ax);
    // two size buckets per depth layer
    const buckets: { x: number; y: number }[][] = [];
    for (let b = 0; b < LAYERS * 2; b++) buckets.push([]);
    const p = base.pts;
    for (let i = 0; i < base.n; i++) {
      const k = i * 4;
      let x = p[k], y = p[k + 1], z = p[k + 2];
      const d = swell + ripple * Math.sin(2.6 * x + 1.5 * t) * Math.cos(2.2 * y - 1.2 * t) + 0.035 * Math.sin(4.4 * z + 3.1 * y + 2.1 * t);
      x *= d * 1.08; y *= d * 0.9; z *= d;
      const tw = twist * y, ct = Math.cos(tw), st = Math.sin(tw), xt = x * ct + z * st;
      z = z * ct - x * st; x = xt;
      const x1 = x * cy + z * sy, z1 = z * cy - x * sy;
      const y1 = y * cx - z1 * sx, z2 = y * sx + z1 * cx;
      const f = 3 / (3 - z2);
      let l = Math.floor(((z2 + 1.2) / 2.4) * LAYERS);
      l = l < 0 ? 0 : l >= LAYERS ? LAYERS - 1 : l;
      buckets[l * 2 + (p[k + 3] > 0.9 ? 1 : 0)].push({ x: W / 2 + x1 * Rr * f, y: H / 2 + y1 * Rr * f });
    }
    const rec = Skia.PictureRecorder();
    const canvas = rec.beginRecording(Skia.XYWHRect(0, 0, W, H));
    const paint = Skia.Paint();
    paint.setColor(Skia.Color(ink));
    paint.setStrokeCap(StrokeCap.Round);
    for (let L = 0; L < LAYERS; L++) {
      const zc = (L + 0.5) / LAYERS * 2.4 - 1.2, f = 3 / (3 - zc);
      paint.setAlphaf(floor + ((0.9 - floor) * L) / (LAYERS - 1));
      for (let b = 0; b < 2; b++) {
        const pts = buckets[L * 2 + b];
        if (!pts.length) continue;
        const s = dot * (b ? 1.1 : 0.7) * f * (0.75 + (0.35 * L) / (LAYERS - 1));
        paint.setStrokeWidth(s * 2);
        canvas.drawPoints(PointMode.Points, pts.map((q) => vec(q.x, q.y)), paint);
      }
    }
    // a few motes drifting on a wide orbit
    const mote = Skia.Paint();
    mote.setColor(Skia.Color(ink));
    for (let m = 0; m < 14; m++) {
      const ang = m * 2.39996 + t * 0.12, orb = Rr * (1.32 + 0.08 * Math.sin(t * 0.3 + m));
      mote.setAlphaf(0.15 + 0.25 * (0.5 + 0.5 * Math.sin(t * 0.6 + m * 1.7)));
      canvas.drawCircle(W / 2 + Math.cos(ang) * orb * 1.06, H / 2 + Math.sin(ang) * orb * 0.86, dot * 0.9, mote);
    }
    return rec.finishRecordingAsPicture();
  });
  return (
    <Canvas style={StyleSheet.flatten([{ width: size, height: size }, style])} pointerEvents="none" accessibilityElementsHidden>
      <Picture picture={picture} />
    </Canvas>
  );
}

/* ---------------------------------------------------------------- Loading button */

type MorphState = 'idle' | 'loading' | 'done' | 'error';
/** The Morph: the label shrinks into a clay circle with a small Breathe cloud, then a check (done)
 *  or an alert (error) with a short status line; after `hold` it grows back. */
export function QLoadingButton({
  label, onPress, doneText, errorText, soft, hold = 1500,
}: {
  label: string;
  /** The task. Resolved means done, rejected means error (an Error message overrides errorText). */
  onPress: () => Promise<unknown>;
  doneText?: string;
  errorText?: string;
  soft?: boolean;
  hold?: number;
}) {
  const { c, reduce } = useQ();
  const [s, setS] = useState<MorphState>('idle');
  const [status, setStatus] = useState<string | null>(null);
  const [idleW, setIdleW] = useState(0);
  const w = useSharedValue(0);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  useEffect(() => {
    if (!idleW) return;
    const target = s === 'idle' ? idleW : 52;
    w.value = reduce || w.value === 0 ? target : withTiming(target, { duration: D.slow, easing: qEase.glide });
  }, [s, idleW, reduce, w]);
  const run = async () => {
    if (s !== 'idle') return;
    setS('loading'); setStatus(null);
    try {
      await onPress();
      if (!alive.current) return;
      setS('done'); setStatus(doneText ?? null);
    } catch (e) {
      if (!alive.current) return;
      setS('error'); setStatus((e instanceof Error && e.message) || errorText || null);
    }
    setTimeout(() => { if (alive.current) { setS('idle'); setStatus(null); } }, hold);
  };
  const err = s === 'error';
  const fill = err || soft ? c.surface : c.accent;
  const fg = err ? c.danger : soft ? c.ink : c.onAccent;
  const box = useAnimatedStyle(() => (w.value ? { width: w.value } : {}));
  const labelStyle = [qText.callout, qFont('700'), { color: fg }];
  return (
    <View style={{ alignItems: 'center' }}>
      {/* measures the idle width once, off screen */}
      <Text
        style={[labelStyle, { position: 'absolute', opacity: 0, paddingHorizontal: S[5] }]}
        onLayout={(e) => setIdleW(Math.ceil(e.nativeEvent.layout.width))}
        accessibilityElementsHidden
        importantForAccessibility="no"
      >{label}</Text>
      <QPressable onPress={run} accessibilityLabel={status ? `${label}, ${status}` : label}>
        <Animated.View
          style={[
            { height: 52, minWidth: 52, borderRadius: R.full, backgroundColor: fill, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
            { boxShadow: err || soft ? c.shadowClay : c.shadowClayAccent } as ViewStyle,
            box,
          ]}
        >
          <Pop key={s}>
            {s === 'idle' ? <Text numberOfLines={1} style={labelStyle}>{label}</Text>
              : s === 'loading' ? <QBreathe size={40} color={fg} spin={4.5} count={150} />
              : <DrawnStatus color={fg} check={s === 'done'} />}
          </Pop>
        </Animated.View>
      </QPressable>
      <FadeLine text={status} color={err ? c.danger : c.inkMuted} />
    </View>
  );
}
/** Enters with a fade and a small scale (from 0.6), on ease-settle. */
function Pop({ children }: { children: React.ReactNode }) {
  const { reduce } = useQ();
  const v = useSharedValue(reduce ? 1 : 0);
  useEffect(() => { if (!reduce) v.value = withTiming(1, { duration: D.base, easing: qEase.settle }); }, [reduce, v]);
  const anim = useAnimatedStyle(() => ({ opacity: Math.min(1, v.value), transform: [{ scale: 0.6 + 0.4 * v.value }] }));
  return <Animated.View style={anim}>{children}</Animated.View>;
}
function DrawnStatus({ color, check }: { color: string; check: boolean }) {
  const v = useSharedValue(0);
  useEffect(() => { v.value = withTiming(1, { duration: D.slow, easing: qEase.settle }); }, [v]);
  const end = useDerivedValue(() => Math.min(1, Math.max(0, v.value)));
  return check ? <DrawnCheck color={color} size={24} progress={end} /> : <DrawnAlert color={color} size={24} progress={end} />;
}
function FadeLine({ text, color }: { text: string | null; color: string }) {
  const v = useSharedValue(0);
  const [shown, setShown] = useState(text);
  useEffect(() => {
    if (text) setShown(text);
    v.value = withTiming(text ? 1 : 0, { duration: D.base, easing: qEase.soft });
  }, [text, v]);
  const anim = useAnimatedStyle(() => ({ opacity: v.value, transform: [{ translateY: -4 * (1 - v.value) }] }));
  return (
    <Animated.Text accessibilityLiveRegion="polite" style={[qText.caption, { color, minHeight: 18, marginTop: S[2], textAlign: 'center' }, anim]}>
      {shown ?? ' '}
    </Animated.Text>
  );
}

/* ---------------------------------------------------------------- Delete button (Melt) */

/** The bridge between two circles, metaball style: full while they overlap, its neck thinning to
 *  nothing once they are maxGap apart. Returns the four points and handles, or null. */
function metaball(x1: number, y1: number, r1: number, x2: number, y2: number, r2: number, maxGap: number) {
  'worklet';
  const dx = x2 - x1, dy = y2 - y1;
  const d = Math.hypot(dx, dy), touch = r1 + r2;
  if (d < 0.5 || d <= Math.abs(r1 - r2) || d >= touch + maxGap) return null;
  const v = 0.5 * (1 - Math.min(1, Math.max(0, (d - touch) / maxGap)));
  if (v < 0.01) return null;
  let u1 = 0, u2 = 0;
  if (d < touch) {
    u1 = Math.acos(Math.min(1, Math.max(-1, (r1 * r1 + d * d - r2 * r2) / (2 * r1 * d))));
    u2 = Math.acos(Math.min(1, Math.max(-1, (r2 * r2 + d * d - r1 * r1) / (2 * r2 * d))));
  }
  const angle = Math.atan2(dy, dx);
  const spread = Math.acos(Math.min(1, Math.max(-1, (r1 - r2) / d)));
  const a1 = angle + u1 + (spread - u1) * v;
  const a2 = angle - u1 - (spread - u1) * v;
  const a3 = angle + Math.PI - u2 - (Math.PI - u2 - spread) * v;
  const a4 = angle - Math.PI + u2 + (Math.PI - u2 - spread) * v;
  const at = (cx: number, cy: number, a: number, r: number) => [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  const p1 = at(x1, y1, a1, r1), p2 = at(x1, y1, a2, r1), p3 = at(x2, y2, a3, r2), p4 = at(x2, y2, a4, r2);
  const k = Math.min(v * 2.4, Math.hypot(p1[0] - p3[0], p1[1] - p3[1]) / touch) * Math.min(1, (d * 2) / touch);
  const h1 = at(p1[0], p1[1], a1 - Math.PI / 2, r1 * k), h2 = at(p2[0], p2[1], a2 + Math.PI / 2, r1 * k);
  const h3 = at(p3[0], p3[1], a3 + Math.PI / 2, r2 * k), h4 = at(p4[0], p4[1], a4 - Math.PI / 2, r2 * k);
  return { p1, p2, p3, p4, h1, h2, h3, h4 };
}

/** The Melt: delete with confirmation, without a dialog. The first tap slides the pill left, turns
 *  it dark and makes it read confirmLabel while a round close button melts out of its right end
 *  and comes clean away. The second tap confirms; the close button disarms it. */
export function QDeleteButton({
  onConfirm, label = 'Delete', confirmLabel = 'Confirm', cancelLabel = 'Cancel',
}: { onConfirm: () => void; label?: string; confirmLabel?: string; cancelLabel?: string }) {
  const { c, reduce } = useQ();
  const [armed, setArmed] = useState(false);
  const [labelW, setLabelW] = useState(0);
  const h = 52, gap = 16, rest = (gap + h) / 2, M = 20;
  const pillW = Math.max(140, labelW + 56);
  const slide = useSharedValue(0), tint = useSharedValue(0), show = useSharedValue(0);
  const pressPill = useSharedValue(1), pressDot = useSharedValue(1);
  const arm = (on: boolean) => {
    setArmed(on);
    if (reduce) { slide.value = tint.value = show.value = on ? 1 : 0; return; }
    slide.value = withTiming(on ? 1 : 0, { duration: D.slow, easing: qEase.settle });
    tint.value = withTiming(on ? 1 : 0, { duration: 300, easing: qEase.soft });
    show.value = on ? withDelay(D.slow * 0.45, withTiming(1, { duration: D.slow * 0.55 })) : withTiming(0, { duration: D.base });
  };
  const press = (sv: SharedValue<number>, down: boolean) => {
    sv.value = withTiming(down ? 0.95 : 1, down ? { duration: D.instant, easing: qEase.soft } : { duration: D.base, easing: qEase.settle });
  };
  const danger = c.danger, ink = c.ink;
  const pillX = useDerivedValue(() => rest * (1 - slide.value));
  const dotX = useDerivedValue(() => rest + (pillW - h) / 2 + (pillW + gap - (rest + (pillW - h) / 2)) * slide.value);
  const color = useDerivedValue(() => interpolateColor(tint.value, [0, 1], [danger, ink]));
  const pillPath = useDerivedValue(() => {
    const p = Skia.PathBuilder.Make();
    const s = pressPill.value, r = h / 2, cx = pillX.value + pillW / 2;
    p.addRRect(Skia.RRectXY(Skia.XYWHRect(cx - (pillW * s) / 2, r - (h * s) / 2, pillW * s, h * s), r * s, r * s));
    return p.detach();
  });
  const dotPath = useDerivedValue(() => {
    const p = Skia.PathBuilder.Make();
    p.addCircle(dotX.value + h / 2, h / 2, (h / 2) * pressDot.value);
    return p.detach();
  });
  const bridgePath = useDerivedValue(() => {
    const p = Skia.PathBuilder.Make();
    const r = h / 2, cx = pillX.value + pillW / 2;
    const capX = cx + (pillW / 2 - r) * pressPill.value;
    const m = metaball(capX, r, r * pressPill.value, dotX.value + r, r, r * pressDot.value, 14);
    if (m) {
      p.moveTo(m.p1[0], m.p1[1]);
      p.cubicTo(m.h1[0], m.h1[1], m.h3[0], m.h3[1], m.p3[0], m.p3[1]);
      p.lineTo(m.p4[0], m.p4[1]);
      p.cubicTo(m.h4[0], m.h4[1], m.h2[0], m.h2[1], m.p2[0], m.p2[1]);
      p.close();
    }
    return p.detach();
  });
  const pillBox = useAnimatedStyle(() => ({ transform: [{ translateX: pillX.value }, { scale: pressPill.value }] }));
  const dotBox = useAnimatedStyle(() => ({ transform: [{ translateX: dotX.value }, { scale: pressDot.value }], opacity: show.value }));
  const out = useAnimatedStyle(() => ({ opacity: 1 - tint.value, transform: [{ translateY: -8 * tint.value }] }));
  const inn = useAnimatedStyle(() => ({ opacity: tint.value, transform: [{ translateY: 8 * (1 - tint.value) }] }));
  const textStyle = [qText.callout, qFont('700'), { color: c.bg }];
  const W = pillW + gap + h;
  return (
    <View style={{ width: W, height: h }}>
      <Text
        style={[textStyle, { position: 'absolute', opacity: 0 }]}
        onLayout={(e) => setLabelW(Math.max(labelW, Math.ceil(e.nativeEvent.layout.width)))}
        accessibilityElementsHidden
        importantForAccessibility="no"
      >{label.length > confirmLabel.length ? label : confirmLabel}</Text>
      {/* The canvas overflows the button by M on each side, so the soft shadow and the round ends
          are not cut when the armed pill and the close button touch the edges. */}
      <Canvas style={{ position: 'absolute', left: -M, top: -12, width: W + 2 * M, height: h + 30 }} pointerEvents="none">
        <Group transform={[{ translateX: M }, { translateY: 12 }]}>
          <Group transform={[{ translateY: 6 }]} color="rgba(0,0,0,0.12)">
            <BlurMask blur={6} style="normal" />
            <Path path={pillPath} />
            <Path path={dotPath} />
            <Path path={bridgePath} />
          </Group>
          <Path path={pillPath} color={color} />
          <Path path={dotPath} color={color} />
          <Path path={bridgePath} color={color} />
        </Group>
      </Canvas>
      <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: h, height: h }, dotBox]} pointerEvents={armed ? 'auto' : 'none'}>
        <Pressable
          style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}
          accessibilityRole="button"
          accessibilityLabel={cancelLabel}
          onPressIn={() => press(pressDot, true)}
          onPressOut={() => press(pressDot, false)}
          onPress={() => arm(false)}
        >
          <CloseX color={c.bg} size={20} />
        </Pressable>
      </Animated.View>
      <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: pillW, height: h }, pillBox]}>
        <Pressable
          style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}
          accessibilityRole="button"
          accessibilityLabel={armed ? confirmLabel : label}
          onPressIn={() => press(pressPill, true)}
          onPressOut={() => press(pressPill, false)}
          onPress={() => (armed ? onConfirm() : arm(true))}
        >
          <Animated.Text style={[textStyle, { position: 'absolute' }, out]}>{label}</Animated.Text>
          <Animated.Text style={[textStyle, { position: 'absolute' }, inn]}>{confirmLabel}</Animated.Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}
function CloseX({ color, size }: { color: string; size: number }) {
  const path = useMemo(() => {
    const s = size / 24, p = Skia.PathBuilder.Make();
    p.moveTo(6 * s, 6 * s); p.lineTo(18 * s, 18 * s); p.moveTo(18 * s, 6 * s); p.lineTo(6 * s, 18 * s);
    return p.detach();
  }, [size]);
  return (
    <Canvas style={{ width: size, height: size }} pointerEvents="none">
      <Path path={path} color={color} style="stroke" strokeWidth={2.25 * size / 24} strokeCap="round" />
    </Canvas>
  );
}

/* ---------------------------------------------------------------- Sheet */

type SheetApi = { next: () => void; prev: () => void; go: (i: number) => void; close: () => void; page: number };
const SheetContext = createContext<SheetApi | null>(null);
/** Inside a QSheet page: move between pages or close the sheet. */
export function useQSheet(): SheetApi {
  const api = useContext(SheetContext);
  if (!api) throw new Error('useQSheet() must be used inside a QSheet page');
  return api;
}

/** The bottom sheet: rises softly, follows the finger 1:1 (closes past 100px or with a flick),
 *  closes on the scrim; with several pages its height follows the pages in view as you swipe. */
export function QSheet({
  visible, onClose, pages, label, onPageChange,
}: {
  visible: boolean;
  /** Called once it has left; set visible to false there. */
  onClose: () => void;
  pages: React.ReactNode[];
  /** Accessible name of the dialog. */
  label: string;
  onPageChange?: (i: number) => void;
}) {
  const { c, reduce } = useQ();
  const { width, height: screenH } = useWindowDimensions();
  const [mounted, setMounted] = useState(visible);
  const [page, setPage] = useState(0);
  const ty = useSharedValue(screenH);
  const scrollX = useSharedValue(0);
  const heights = useSharedValue<number[]>([]);
  const scroller = useRef<Animated.ScrollView>(null);
  const closing = useRef(false);

  const finish = useCallback(() => {
    closing.current = false;
    setMounted(false);
    setPage(0);
    scrollX.value = 0;
    onClose();
  }, [onClose]);
  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    ty.value = reduce ? screenH : withTiming(screenH, { duration: D.slow, easing: qEase.sheet }, (done) => { if (done) runOnJS(finish)(); });
    if (reduce) finish();
  }, [finish, reduce, screenH, ty]);
  useEffect(() => {
    if (visible) {
      setMounted(true);
      closing.current = false;
      ty.value = screenH;
      ty.value = reduce ? 0 : withTiming(0, { duration: D.gentle, easing: qEase.sheet });
    } else if (mounted && !closing.current) {
      close();
    }
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = useCallback((i: number) => {
    const n = Math.max(0, Math.min(pages.length - 1, i));
    scroller.current?.scrollTo({ x: n * width, animated: !reduce });
  }, [pages.length, reduce, width]);
  const api = useMemo<SheetApi>(() => ({ next: () => go(page + 1), prev: () => go(page - 1), go, close, page }), [go, close, page]);

  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 10 && Math.abs(g.dy) > Math.abs(g.dx),
    onPanResponderMove: (_, g) => { ty.value = g.dy > 0 ? g.dy : -Math.pow(-g.dy, 0.7); },
    onPanResponderRelease: (_, g) => {
      if (g.dy > 100 || g.vy > 0.8) close();
      else ty.value = withTiming(0, { duration: D.base, easing: qEase.settle });
    },
    onPanResponderTerminate: () => { ty.value = withTiming(0, { duration: D.base, easing: qEase.settle }); },
  }), [close, ty]);

  const onScroll = useAnimatedScrollHandler((e) => { scrollX.value = e.contentOffset.x; });
  const settlePage = useCallback((i: number) => { setPage(i); onPageChange?.(i); }, [onPageChange]);
  // the page in view: follows the scroll (finger, mouse or go()), once per change
  useAnimatedReaction(
    () => (width ? Math.round(scrollX.value / width) : 0),
    (i, before) => { if (before !== null && i !== before) runOnJS(settlePage)(i); },
  );
  const panel = useAnimatedStyle(() => ({ transform: [{ translateY: Math.max(-40, ty.value) }] }));
  const scrim = useAnimatedStyle(() => ({ opacity: interpolate(ty.value, [0, screenH * 0.6], [1, 0], 'clamp') }));
  const track = useAnimatedStyle(() => {
    const hs = heights.value;
    if (hs.length < pages.length || pages.length < 2) return {};
    const f = width ? scrollX.value / width : 0;
    const i = Math.max(0, Math.min(pages.length - 1, Math.floor(f)));
    const j = Math.min(pages.length - 1, i + 1);
    return { height: hs[i] + (hs[j] - hs[i]) * (f - i) };
  });
  const measure = (i: number) => (e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    const next = heights.value.slice();
    next[i] = h;
    heights.value = next;
  };

  return (
    <Modal transparent visible={mounted} animationType="none" onRequestClose={close} statusBarTranslucent>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }, scrim]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close" accessibilityRole="button" />
      </Animated.View>
      <Animated.View
        {...pan.panHandlers}
        accessibilityViewIsModal
        accessibilityLabel={label}
        style={[
          { position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '92%', backgroundColor: c.surfaceRaised, borderTopLeftRadius: R.xl, borderTopRightRadius: R.xl, overflow: 'hidden', paddingBottom: S[4] },
          { boxShadow: c.shadowFloat } as ViewStyle,
          panel,
        ]}
      >
        <View style={{ width: 72, height: 4, marginTop: 14, marginBottom: 16, alignSelf: 'center', borderRadius: R.full, backgroundColor: c.lineStrong, opacity: 0.6 }} />
        <QGround color={c.surfaceRaised}>
          <SheetContext.Provider value={api}>
            <Animated.View style={[{ overflow: 'hidden' }, track]}>
              <Animated.ScrollView
                ref={scroller}
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                scrollEnabled={pages.length > 1}
                onScroll={onScroll}
                scrollEventThrottle={16}
                contentContainerStyle={{ alignItems: 'flex-start' }}
              >
                {pages.map((p, i) => (
                  <View key={i} style={{ width, paddingHorizontal: S[5] }} onLayout={measure(i)}>{p}</View>
                ))}
              </Animated.ScrollView>
            </Animated.View>
          </SheetContext.Provider>
        </QGround>
        {pages.length > 1 ? (
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6, paddingTop: S[4] }}>
            {pages.map((_, i) => <SheetDot key={i} on={i === page} />)}
          </View>
        ) : null}
      </Animated.View>
    </Modal>
  );
}
function SheetDot({ on }: { on: boolean }) {
  const { c } = useQ();
  const v = useSharedValue(on ? 1 : 0);
  useEffect(() => { v.value = withTiming(on ? 1 : 0, { duration: D.base, easing: qEase.glide }); }, [on, v]);
  const line = c.lineStrong, ink = c.accentInk;
  const anim = useAnimatedStyle(() => ({ width: 6 + 12 * v.value, backgroundColor: interpolateColor(v.value, [0, 1], [line, ink]) }));
  return <Animated.View style={[{ height: 6, borderRadius: R.full }, anim]} />;
}

/* ---------------------------------------------------------------- Blur stack */

export type QStackItem = { key: string; title: string; meta?: string };
/** The last few things added. The new card flies out of the add button into the bottom slot,
 *  the others slide up one slot, the oldest leaves upwards. */
export function QBlurStack({
  items, onAdd, rows = 3, row = 76, addLabel = 'Add', addIcon,
}: {
  /** All the items, oldest first; the last `rows` are shown. */
  items: QStackItem[];
  onAdd: () => void;
  rows?: number;
  row?: number;
  addLabel?: string;
  addIcon?: (color: string) => React.ReactNode;
}) {
  const { c } = useQ();
  const [width, setWidth] = useState(0);
  const shown = items.slice(-rows);
  const [leaving, setLeaving] = useState<QStackItem[]>([]);
  const prev = useRef<QStackItem[]>(shown);
  useEffect(() => {
    const gone = prev.current.filter((p) => !shown.some((s) => s.key === p.key));
    if (gone.length) {
      setLeaving((l) => [...l, ...gone]);
      setTimeout(() => setLeaving((l) => l.filter((x) => !gone.some((g) => g.key === x.key))), D.slow + 40);
    }
    prev.current = shown;
  }, [items]); // eslint-disable-line react-hooks/exhaustive-deps
  const height = row * rows + 48;
  return (
    <View style={{ height }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 && leaving.map((it) => <StackCard key={it.key} item={it} slot={-1} row={row} width={width} rows={rows} height={height} fresh={false} />)}
      {width > 0 && shown.map((it, i) => (
        <StackCard key={it.key} item={it} slot={i + (rows - shown.length)} row={row} width={width} rows={rows} height={height} fresh={items.length > 0 && it.key === items[items.length - 1].key} />
      ))}
      <View style={{ position: 'absolute', right: S[4], bottom: 0, zIndex: 2 }}>
        <QPressable onPress={onAdd} accessibilityLabel={addLabel} style={[{ width: 56, height: 56, borderRadius: R.full, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }, { boxShadow: c.shadowClayAccent } as ViewStyle]}>
          {addIcon ? addIcon(c.onAccent) : <Plus color={c.onAccent} size={24} />}
        </QPressable>
      </View>
    </View>
  );
}
function StackCard({ item, slot, row, width, height, fresh }: { item: QStackItem; slot: number; row: number; width: number; rows: number; height: number; fresh: boolean }) {
  const { c, reduce } = useQ();
  const y = useSharedValue(fresh ? height - 56 : slot * row);
  const grow = useSharedValue(fresh ? 0 : 1);
  const fade = useSharedValue(1);
  useEffect(() => {
    if (slot < 0) {
      y.value = withTiming(-row * 0.6, { duration: D.slow, easing: qEase.exit });
      fade.value = withTiming(0, { duration: D.slow, easing: qEase.exit });
      return;
    }
    if (reduce) { y.value = slot * row; grow.value = 1; return; }
    if (fresh && grow.value < 1) {
      y.value = withTiming(slot * row, { duration: D.gentle * 0.8, easing: qEase.soft });
      grow.value = withTiming(1, { duration: D.gentle * 0.8, easing: qEase.soft });
    } else {
      y.value = withTiming(slot * row, { duration: D.slow, easing: qEase.settle });
    }
  }, [slot]); // eslint-disable-line react-hooks/exhaustive-deps
  const cardH = row - 12;
  const anim = useAnimatedStyle(() => {
    const g = grow.value;
    // starts as a small round shape inside the add button, grows into the card
    const w = 56 + (width - 56) * g, h = 56 + (cardH - 56) * g;
    return {
      top: y.value,
      left: (width - S[4] - 56) * (1 - g),
      width: w,
      height: h,
      borderRadius: 28 + (R.lg - 28) * g,
      opacity: fade.value,
    };
  });
  const content = useAnimatedStyle(() => ({ opacity: Math.max(0, (grow.value - 0.5) * 2) }));
  return (
    <Animated.View style={[{ position: 'absolute', backgroundColor: c.surface, overflow: 'hidden', justifyContent: 'center', paddingHorizontal: S[4] }, { boxShadow: c.shadowClay } as ViewStyle, anim]}>
      <Animated.View style={content}>
        <Text numberOfLines={1} style={[qText.headline, { color: c.ink }]}>{item.title}</Text>
        {item.meta ? <Text numberOfLines={1} style={[qText.caption, { color: c.inkMuted }]}>{item.meta}</Text> : null}
      </Animated.View>
    </Animated.View>
  );
}
function Plus({ color, size }: { color: string; size: number }) {
  const path = useMemo(() => {
    const s = size / 24, p = Skia.PathBuilder.Make();
    p.moveTo(12 * s, 5 * s); p.lineTo(12 * s, 19 * s); p.moveTo(5 * s, 12 * s); p.lineTo(19 * s, 12 * s);
    return p.detach();
  }, [size]);
  return (
    <Canvas style={{ width: size, height: size }} pointerEvents="none">
      <Path path={path} color={color} style="stroke" strokeWidth={2.25 * size / 24} strokeCap="round" />
    </Canvas>
  );
}

/* ---------------------------------------------------------------- Finish wave */

/** The ref type of a React Native View (pass one to QFinishWave.play). */
export type QViewRef = React.ComponentRef<typeof View>;
const IRIS = ['#F6C3D8', '#CFC6FF', '#B8DFF2', '#C3ECD6', '#FBE0B6', '#F6C3D8'];
export type QFinishWaveHandle = {
  /** Plays the wave from the centre of `from` (the button that ended the task), or from a point. */
  play: (from?: React.RefObject<QViewRef | null> | { x: number; y: number }) => void;
  reset: () => void;
};
/** The one loud moment of the system: a soft iridescent aura lights up on the pressed button, a
 *  wave rolls out of it over the whole area leaving a dark frosted haze, and the summary breathes
 *  in line by line. Use it once per flow. */
export const QFinishWave = forwardRef<QFinishWaveHandle, {
  children: React.ReactNode;
  /** Lines of the summary, top to bottom (use QFinishEyebrow, QFinishBig, QFinishRow, buttons). */
  summary: React.ReactNode[];
  onFinish?: () => void;
  style?: StyleProp<ViewStyle>;
}>(function QFinishWave({ children, summary, onFinish, style }, ref) {
  const { reduce } = useQ();
  const box = useRef<QViewRef>(null);
  // On Android the blur reads what is inside this target (expo-blur's BlurTargetView); without
  // one it falls back to a plain translucent layer, so the haze would not blur at all.
  const target = useRef<QViewRef>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [active, setActive] = useState(false);
  const [lines, setLines] = useState(false);
  const ox = useSharedValue(0), oy = useSharedValue(0), far = useSharedValue(0);
  const p = useSharedValue(0), auraIn = useSharedValue(0), dim = useSharedValue(0), leave = useSharedValue(0);
  const clock = useClock();

  const start = useCallback((x: number, y: number) => {
    const { w, h } = size;
    ox.value = x; oy.value = y;
    far.value = Math.max(Math.hypot(x, y), Math.hypot(w - x, y), Math.hypot(x, h - y), Math.hypot(w - x, h - y));
    leave.value = 0; dim.value = 0; p.value = 0; auraIn.value = 0;
    setLines(false);
    setActive(true);
    if (reduce) { p.value = 1; auraIn.value = 0; setLines(true); onFinish?.(); return; }
    auraIn.value = withTiming(1, { duration: D.base, easing: qEase.soft });
    p.value = withDelay(D.instant, withTiming(1, { duration: D.gentle * 1.9, easing: Easing.linear }));
  }, [size, reduce, onFinish, ox, oy, far, leave, dim, p, auraIn]);

  useImperativeHandle(ref, () => ({
    play: (from) => {
      if (active) return;
      if (from && 'current' in from) {
        const node = from.current;
        if (node && box.current) {
          node.measureLayout(box.current as any, (x: number, y: number, w: number, h: number) => start(x + w / 2, y + h / 2), () => start(size.w / 2, size.h / 2));
          return;
        }
      } else if (from) return start(from.x, from.y);
      start(size.w / 2, size.h / 2);
    },
    reset: () => {
      if (!active) return;
      leave.value = withTiming(1, { duration: 360 }, (done) => {
        if (done) runOnJS(setActive)(false);
      });
    },
  }), [active, start, size, leave]);

  const showLines = useCallback(() => { setLines(true); dim.value = withTiming(1, { duration: D.slow }); onFinish?.(); }, [onFinish, dim]);
  useAnimatedReaction(() => p.value > 0.62, (now, before) => { if (now && !before && !reduce) runOnJS(showLines)(); });

  const r = useDerivedValue(() => {
    const e = 0.22 * p.value + 0.78 * p.value * p.value; // sets off at once, then gathers speed
    return reduce ? far.value + 400 : 16 + (far.value + 260 - 16) * e;
  });
  const band = useDerivedValue(() => 22 + r.value * 0.14);
  const haze = useAnimatedStyle(() => {
    const rh = Math.max(0, r.value - band.value * 0.5);
    return { left: ox.value - rh, top: oy.value - rh, width: rh * 2, height: rh * 2, borderRadius: rh };
  });
  // The blur keeps the size of the whole area and only its round window grows: resizing a native
  // blur on every frame is slow on Android.
  const hazeInner = useAnimatedStyle(() => {
    const rh = Math.max(0, r.value - band.value * 0.5);
    return { left: rh - ox.value, top: rh - oy.value };
  });
  const fadeAll = useAnimatedStyle(() => ({ opacity: 1 - leave.value }));
  const center = useDerivedValue(() => vec(ox.value, oy.value));
  const turn = useDerivedValue(() => [{ rotate: ((clock.value / 6000) % 1) * Math.PI * 2 }]);
  const ringR = useDerivedValue(() => Math.max(0, r.value - band.value * 0.6));
  const ringW = useDerivedValue(() => band.value * 1.1);
  const ringOpacity = useDerivedValue(() => (p.value > 0 && p.value < 1 ? 0.9 : 0));
  const auraR = useDerivedValue(() => {
    const breathe = 0.5 - 0.5 * Math.cos((2 * Math.PI * (clock.value / 1000)) / 5.2);
    return 100 * (0.2 + 0.8 * auraIn.value) * (1 + 0.18 * breathe);
  });
  const auraOpacity = useDerivedValue(() => 0.95 * auraIn.value * (1 - 0.42 * dim.value));

  return (
    <View
      ref={box}
      collapsable={false}
      style={[{ overflow: 'hidden' }, style]}
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
    >
      <BlurTargetView ref={target} style={{ flexGrow: 1, flexShrink: 1, alignSelf: 'stretch' }}>
        {children}
      </BlurTargetView>
      {active ? (
        <Animated.View style={[StyleSheet.absoluteFill, fadeAll]}>
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', overflow: 'hidden' }, haze]}>
            <Animated.View style={[{ position: 'absolute', width: size.w, height: size.h }, hazeInner]}>
              <BlurView
                intensity={80}
                tint="dark"
                blurTarget={target}
                blurMethod="dimezisBlurViewSdk31Plus"
                style={StyleSheet.absoluteFill}
              />
            </Animated.View>
            <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(18,15,13,0.5)' }]} />
          </Animated.View>
          <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
            <Group transform={turn} origin={center}>
              <Circle c={center} r={ringR} style="stroke" strokeWidth={ringW} opacity={ringOpacity} blendMode="screen">
                <SweepGradient c={center} colors={IRIS} />
                <BlurMask blur={6} style="normal" />
              </Circle>
              <Circle c={center} r={auraR} opacity={auraOpacity} blendMode="screen">
                <SweepGradient c={center} colors={IRIS} />
                <BlurMask blur={26} style="normal" />
              </Circle>
            </Group>
          </Canvas>
          <View pointerEvents={lines ? 'box-none' : 'none'} style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', padding: S[5], gap: S[2] }]}>
            {lines ? summary.map((line, i) => <BreathIn key={i} index={i}>{line}</BreathIn>) : null}
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
});
function BreathIn({ index, children }: { index: number; children: React.ReactNode }) {
  const { reduce } = useQ();
  const v = useSharedValue(reduce ? 1 : 0);
  useEffect(() => {
    if (!reduce) v.value = withDelay(D.stagger * 2 * index, withTiming(1, { duration: D.slow, easing: qEase.soft }));
  }, [index, reduce, v]);
  const anim = useAnimatedStyle(() => ({ opacity: v.value, transform: [{ translateY: 12 * (1 - v.value) }] }));
  return <Animated.View style={[{ alignSelf: 'stretch', alignItems: 'center' }, anim]}>{children}</Animated.View>;
}
const ON_HAZE = '#F6F2EA';
/** Summary pieces for QFinishWave. */
export function QFinishEyebrow({ children }: { children: string }) {
  return <Text style={[qText.caption, qFont('600'), { color: ON_HAZE, letterSpacing: 1, textTransform: 'uppercase', opacity: 0.75 }]}>{children}</Text>;
}
export function QFinishBig({ children }: { children: string }) {
  return <Text style={[qFont('800'), { color: ON_HAZE, fontSize: 44, lineHeight: 48, letterSpacing: -0.9, marginBottom: S[3], fontVariant: ['tabular-nums'] }]}>{children}</Text>;
}
export function QFinishRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', width: '100%', maxWidth: 280, paddingVertical: 10, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.14)' }}>
      <Text style={[qText.callout, { color: ON_HAZE }]}>{label}</Text>
      <Text style={[qText.callout, qFont('700'), { color: ON_HAZE, fontVariant: ['tabular-nums'] }]}>{value}</Text>
    </View>
  );
}
