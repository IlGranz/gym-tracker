import Ionicons from '@expo/vector-icons/Ionicons';
import { router, usePathname, useSegments } from 'expo-router';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Keyboard, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { QClayInset, QPressable, qTabBarSpace, qText, qTokens } from 'quiete';
import { fmtClock } from '../lib/format';
import { activeWorkout, onActiveWorkoutChanged } from '../lib/repo';
import { C, clay, clayInset, R, S, themed } from '../lib/theme';
import { useNow, useRestTimer } from '../lib/timer';
import type { Workout } from '../lib/types';
import { breath } from './ui';

/** Height of the bar, and the room a screen leaves at its bottom when the bar is shown. */
const BAR_HEIGHT = 60;
const BAR_SPACE = BAR_HEIGHT + S[3];

/** The workout in progress, read once and again only after a workout starts, ends or is deleted. */
let cached: Workout | null | undefined;
onActiveWorkoutChanged(() => {
  cached = undefined;
});
const activeSnapshot = () => {
  if (cached === undefined) cached = activeWorkout();
  return cached;
};

/** The workout in progress, if any, shared by every screen. */
export function useActiveWorkout(): Workout | null {
  return useSyncExternalStore(onActiveWorkoutChanged, activeSnapshot);
}

/**
 * The workout in progress, or null when there is none or its own screen is open (the bar
 * would only repeat it).
 */
function useBarWorkout(): Workout | null {
  const workout = useActiveWorkout();
  return usePathname() === '/allenamento' ? null : workout;
}

/** Extra room a screen leaves at its bottom so its last row clears the bar (0 when hidden). */
export function useActiveBarSpace(): number {
  return useBarWorkout() ? BAR_SPACE : 0;
}

/**
 * A workout in progress whose screen is not open: a clay pill at the bottom of every screen,
 * floating just above the tab bar (or at the bottom edge outside the tabs). It shows the rest
 * countdown while resting, otherwise how long the workout has been going; a tap reopens it.
 * Rendered once, over the whole app, from the root layout.
 */
export function ActiveWorkoutBar() {
  const workout = useBarWorkout();
  const inTabs = useSegments()[0] === '(tabs)';
  const insets = useSafeAreaInsets();
  const rest = useRestTimer();
  const now = useNow(1000, workout != null);
  const keyboard = useKeyboardShown();

  if (!workout || keyboard) return null;

  const resting = rest != null && rest.endAt > now;
  const bottom = inTabs ? qTabBarSpace(insets.bottom) - S[2] : insets.bottom + S[3];

  return (
    <Animated.View
      entering={breath(0)}
      exiting={FadeOut.duration(qTokens.duration.base)}
      pointerEvents="box-none"
      style={[styles.wrap, { bottom }]}
    >
      <QPressable
        onPress={() => router.push('/allenamento')}
        accessibilityLabel={`Allenamento in corso: ${workout.name}. Tocca per riaprirlo`}
        style={styles.bar}
      >
        <QClayInset shadow={clayInset.base} radius={R.full} />
        <View style={styles.icon}>
          <QClayInset shadow={clayInset.pressed} radius={R.full} />
          <Ionicons name="barbell" size={20} color={C.accentInk} />
        </View>
        <View style={styles.texts}>
          <Text style={styles.name} numberOfLines={1}>
            {workout.name}
          </Text>
          <Text style={[styles.sub, resting && styles.subRest]} numberOfLines={1}>
            {resting
              ? `Recupero · ${fmtClock(Math.ceil((rest.endAt - now) / 1000))}`
              : `In corso · ${fmtClock((now - workout.started_at) / 1000)}`}
          </Text>
        </View>
        <Ionicons name="chevron-up" size={20} color={C.inkMuted} />
      </QPressable>
    </Animated.View>
  );
}

/** True while the keyboard is open: the bar steps aside instead of riding on top of it. */
export function useKeyboardShown(): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setShown(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setShown(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return shown;
}

const styles = themed(() => StyleSheet.create({
  wrap: { position: 'absolute', left: S[4], right: S[4] },
  bar: {
    height: BAR_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: S[3],
    paddingLeft: S[2],
    paddingRight: S[4],
    borderRadius: R.full,
    backgroundColor: C.surface,
    ...clay.base,
  },
  icon: {
    width: 44,
    height: 44,
    borderRadius: R.full,
    backgroundColor: C.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
    ...clay.pressed,
  },
  texts: { flex: 1 },
  name: { ...qText.headline, color: C.ink },
  sub: { ...qText.caption, color: C.inkMuted, fontVariant: ['tabular-nums'] },
  subRest: { color: C.accentInk },
}));
