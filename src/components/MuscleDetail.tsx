import Ionicons from '@expo/vector-icons/Ionicons';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { type DimensionValue, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { Canvas, Fill, LinearGradient, RadialGradient, vec } from '@shopify/react-native-skia';
import { qText } from 'quiete';
import { fmtDecimal } from '../lib/format';
import { VOLUME_LEVELS, volumeColor, volumeLevel, volumeStarts, weeklySets, type MuscleVolume } from '../lib/muscleVolume';
import { muscles, type Summary } from '../lib/muscles';
import { C } from '../lib/theme';
import { IVORY } from './BodyCanvas';
import { MuscleCloseUp, type Focus } from './MuscleBody';

const green = '#bdda95',
  blue = '#84c9f3';
const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'space-between' },
  track: { height: 7, flex: 1, backgroundColor: '#272e32', borderRadius: 6, overflow: 'hidden' },
});
const title = { ...qText.headline, color: '#eef2f5' };
const lift = {
  backgroundColor: '#161b1f',
  borderRadius: 26,
  boxShadow: '0px 5px 12px #00000066, inset 0px 1px 1px #ffffff12',
};
/** The page of one muscle: the camera flies to it and `children` rises below. */
export function MuscleDetail({
  colors,
  lit,
  id,
  focus,
  close,
  edit,
  children,
  backRef,
}: {
  colors: string[];
  lit?: string;
  id: number;
  focus?: Focus;
  close: () => void;
  edit?: { label: string; onPress: () => void };
  children: ReactNode;
  backRef: { current: (() => void) | null };
}) {
  const { width, height } = useWindowDimensions();
  const safe = useSafeAreaInsets();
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
        colors={colors}
        lit={lit}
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
          style={[title, lift, { paddingVertical: 10, paddingHorizontal: 19, flexShrink: 1, fontSize: 16 }]}
        >
          {muscles[id]}
        </Text>
        {edit ? (
          <Pressable
            style={[lift, details.circle]}
            accessibilityRole="button"
            accessibilityLabel={edit.label}
            onPress={edit.onPress}
          >
            <Ionicons name="pencil-outline" size={20} color={C.accentInk} />
          </Pressable>
        ) : (
          <View style={details.circle} />
        )}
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
          {children}
        </ScrollView>
      </Animated.View>
    </View>
  );
}
function Totals({ values }: { values: [value: number, label: string, color: string][] }) {
  const { height } = useWindowDimensions();
  return (
    <View style={{ flexDirection: 'row', marginBottom: 20 }}>
      {values.map(([n, label, color], i) => (
        <View key={label} style={{ alignItems: 'center', flex: 1, borderLeftWidth: i ? 1 : 0, borderColor: '#2d3439' }}>
          <Text style={[title, { fontSize: height < 620 ? 22 : 29, lineHeight: 37, color }]}>{n}</Text>
          <Text style={[details.note, { color: '#bdc6cc' }]}>{label}</Text>
        </View>
      ))}
    </View>
  );
}
const totals = (v: { direct: number; indirect: number; sessions: number }): [number, string, string][] => [
  [v.direct, 'Serie dirette', green],
  [v.indirect, 'Serie indirette', blue],
  [v.sessions, v.sessions === 1 ? 'Seduta' : 'Sedute', '#eef2f5'],
];
const setsLabel = (sets: number, primary: boolean) =>
  `${sets} ${primary ? (sets === 1 ? 'diretta' : 'dirette') : sets === 1 ? 'indiretta' : 'indirette'}`;

/** Level of the week on the muscle's own scale, and the sets missing to reach the next one. */
function VolumeLevel({ group, sets }: { group: number; sets: number }) {
  const level = volumeLevel(group, sets);
  const starts = volumeStarts(group);
  // Above "Alto" is not a goal, so the missing sets stop at "Buono".
  const next = [1, 2].find((i) => starts[i] > sets);
  // Room for "Alto" too, which has no end.
  const end = Math.max(starts[3] * 1.2, sets);
  return (
    <View style={{ marginBottom: 16, gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ width: 15, height: 15, borderRadius: 5, backgroundColor: volumeColor(group, sets, IVORY) }} />
        <Text style={[title, { fontSize: 18, flex: 1 }]}>{level == null ? 'Nessuna serie' : VOLUME_LEVELS[level].name}</Text>
        <Text style={[title, { fontSize: 18, fontVariant: ['tabular-nums'] }]}>
          {fmtDecimal(sets)}
          <Text style={{ fontSize: 13, color: '#a6afb6' }}> serie a settimana</Text>
        </Text>
      </View>
      <View style={{ height: 18, justifyContent: 'center' }}>
        <View style={{ flexDirection: 'row', gap: 2, height: 8, borderRadius: 4, overflow: 'hidden' }}>
          {VOLUME_LEVELS.map((l, i) => (
            <View key={l.name} style={{ flex: (starts[i + 1] ?? end) - starts[i], backgroundColor: l.color, opacity: i === level ? 1 : 0.4 }} />
          ))}
        </View>
        <View
          style={{
            position: 'absolute', left: `${(100 * sets) / end}%`, marginLeft: sets === end ? -4 : -2, width: 4, height: 18, borderRadius: 2,
            backgroundColor: '#eef2f5',
          }}
        />
      </View>
      <Text style={details.note}>{`${muscles[group]}: sufficiente da ${starts[1]}, buono da ${starts[2]}, alto da ${starts[3]}.`}</Text>
      <Text style={details.note}>
        Dirette più metà delle indirette.{next ? ` Per ${VOLUME_LEVELS[next].name} ne mancano ${fmtDecimal(starts[next] - sets)}.` : ''}
      </Text>
    </View>
  );
}

/** Sets planned in the typical week. */
export function PlannedDetail({ stats }: { stats: Summary[number] }) {
  const { plans } = stats;
  const [expanded, setExpanded] = useState<number | undefined>(plans[0]?.id);
  const maximum = Math.max(1, ...plans.map((p) => p.direct + p.indirect));
  return (
    <>
      <VolumeLevel group={stats.id} sets={weeklySets(stats)} />
      <Totals values={totals(stats)} />
      <View style={styles.row}>
        <Text style={[title, { fontSize: 17 }]}>Settimana tipo</Text>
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
              <Text style={[title, { fontSize: 13, width: '29%' }]}>
                {p.name}
                {p.count > 1 ? ' ×' + p.count : ''}
              </Text>
              <View style={[styles.track, { height: 8, flexDirection: 'row' }]}>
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
              <Text style={[title, { fontSize: 13, color: green }]}>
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
                  <Text style={[details.label, { fontSize: 13 }]}>{r.name}</Text>
                  <Text style={[title, { fontSize: 12, color: r.primary ? green : blue }]}>
                    {setsLabel(r.sets, r.primary)}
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
    </>
  );
}

/** Sets really done in the period that ends on the selected day. */
export function VolumeDetail({ group, volume, window }: { group: number; volume: MuscleVolume; window: number }) {
  return (
    <>
      <VolumeLevel group={group} sets={weeklySets(volume, window)} />
      <Totals values={totals(volume)} />
      <DetailTitle>Esercizi svolti</DetailTitle>
      <View style={details.card}>
        {volume.exercises.map((e, i) => (
          <DetailRow key={e.id + String(e.primary)} first={!i} label={e.name} value={setsLabel(e.sets, e.primary)} color={e.primary ? green : blue} />
        ))}
        {!volume.exercises.length && <Text style={[details.note, { paddingVertical: 14 }]}>Nessuna serie in questo periodo.</Text>}
      </View>
    </>
  );
}

export function DetailTitle({ children }: { children: ReactNode }) {
  return <Text style={[title, { fontSize: 15, marginTop: 18 }]}>{children}</Text>;
}
export function DetailRow({ label, value, color, first, tag }: { label: string; value: string; color?: string; first?: boolean; tag?: string }) {
  return (
    <View accessible style={[styles.row, { borderTopWidth: first ? 0 : 1, borderColor: '#ffffff0d', paddingVertical: 11 }]}>
      <Text style={[details.label, { fontSize: 13 }]}>
        {label}
        {tag ? <Text style={{ color: '#f2b54a', fontSize: 11 }}>{'  ' + tag}</Text> : null}
      </Text>
      <Text style={[title, { fontSize: 13, color: color ?? '#eef2f5', textAlign: 'right', flexShrink: 1, fontVariant: ['tabular-nums'] }]}>{value}</Text>
    </View>
  );
}
export const details = StyleSheet.create({
  label: { ...qText.body, color: '#eef2f5', flex: 1 },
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
