import Ionicons from '@expo/vector-icons/Ionicons';
import { QChip, QIconButton, qClay, QClayInset, qText, useQ } from 'quiete';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { dayToTs, monthsBefore } from '../lib/days';
import { fmtLongDate, fmtShortDate } from '../lib/format';
import { C } from '../lib/theme';

export const SPANS = [
  { months: 1, label: '1 mese' },
  { months: 3, label: '3 mesi' },
  { months: 6, label: '6 mesi' },
  { months: 12, label: '12 mesi' },
  { months: 0, label: 'Tutto' },
];
const THUMB = 28;

/** The days the cursor can reach: never before the first workout. */
export function spanStart(today: number, first: number, months: number): number {
  return Math.min(today, months ? Math.max(first, monthsBefore(today, months)) : first);
}

/** Walks from `day` to `max` in about ten seconds, whatever the length. */
export function usePlayback(day: number, min: number, max: number, onChange: (day: number) => void) {
  const [playing, setPlaying] = useState(false);
  const live = useRef({ day, max, onChange });
  useEffect(() => {
    live.current = { day, max, onChange };
  });
  const step = Math.max(1, Math.round((max - min) / 110));
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      const now = live.current;
      const next = Math.min(now.max, now.day + step);
      now.onChange(next);
      if (next >= now.max) setPlaying(false);
    }, 90);
    const app = AppState.addEventListener('change', (state) => state !== 'active' && setPlaying(false));
    return () => {
      clearInterval(id);
      app.remove();
    };
  }, [playing, step]);
  const stop = useCallback(() => setPlaying(false), []);
  const toggle = () => {
    if (!playing && day >= max) onChange(min);
    setPlaying(!playing);
  };
  return { playing, toggle, stop };
}

/** Quiete's slider drawn for days: marks under the track show the workouts, and it is silent while it moves. */
const DaySlider = memo(function DaySlider({ value, min, max, marks, onChange, onStart }: {
  value: number;
  min: number;
  max: number;
  marks: number[];
  onChange: (day: number) => void;
  onStart: () => void;
}) {
  const { c, haptic } = useQ();
  const [width, setWidth] = useState(0);
  const [held, setHeld] = useState(false);
  // Where the finger went down: its place along the track (0 to 1) and on the page.
  const touch = useRef({ ratio: 0, x: 0 });
  const room = Math.max(1, width - THUMB);
  const move = (pageX: number) => {
    const ratio = Math.min(1, Math.max(0, touch.current.ratio + (pageX - touch.current.x) / room));
    const next = Math.round(min + ratio * (max - min));
    if (next !== value) onChange(next);
  };
  const release = () => {
    setHeld(false);
    haptic('selection');
  };
  const travel = Math.max(0, width - THUMB);
  const place = (day: number) => (max === min ? 1 : (day - min) / (max - min)) * travel;
  const ticks = useMemo(
    () =>
      marks
        .filter((d) => d >= min && d <= max)
        .map((d) => `M${(THUMB / 2 + (max === min ? 1 : (d - min) / (max - min)) * travel).toFixed(1)} 0v4`)
        .join(''),
    [marks, min, max, travel],
  );
  const track = qClay(c.shadowClayPressed),
    thumb = qClay(held ? c.shadowClayPressed : c.shadowClaySm);
  const step = (n: number) => onChange(Math.min(max, Math.max(min, value + n)));
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="Data della mappa"
      accessibilityValue={{ text: fmtLongDate(dayToTs(value)) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{ height: 50, justifyContent: 'center' }}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => {
        const { locationX, pageX } = e.nativeEvent;
        setHeld(true);
        onStart();
        touch.current = { ratio: (locationX - THUMB / 2) / room, x: pageX };
        move(pageX);
      }}
      onResponderMove={(e) => move(e.nativeEvent.pageX)}
      onResponderRelease={release}
      onResponderTerminate={release}
    >
      <View pointerEvents="none" style={[{ height: 10, borderRadius: 5, overflow: 'hidden', backgroundColor: c.surfaceSunken }, track.outer]}>
        <QClayInset shadow={track.inset} radius={5} />
        <View style={{ width: THUMB / 2 + place(value), height: 10, borderRadius: 5, backgroundColor: c.accent }} />
      </View>
      {width > 0 && (
        <Svg pointerEvents="none" width={width} height={4} style={{ position: 'absolute', bottom: 0 }}>
          <Path d={ticks} stroke={c.lineStrong} strokeWidth={1.5} />
        </Svg>
      )}
      <View
        pointerEvents="none"
        style={[
          { position: 'absolute', left: place(value), top: 11, width: THUMB, height: THUMB, borderRadius: 14, backgroundColor: c.surfaceRaised, transform: [{ scale: held ? 1.08 : 1 }] },
          thumb.outer,
        ]}
      >
        <QClayInset shadow={thumb.inset} radius={14} />
      </View>
    </View>
  );
});

/** Date with its arrows; `note` says which days the map counts, so it is not confused with the timeline. */
export function DayStepper({ day, min, max, note, onChange, onOpen }: {
  day: number;
  min: number;
  max: number;
  note: string;
  onChange: (day: number) => void;
  onOpen?: () => void;
}) {
  const arrow = (delta: number, name: 'chevron-back' | 'chevron-forward', label: string) => (
    <QIconButton
      flat
      color={C.accentInk}
      disabled={delta < 0 ? day <= min : day >= max}
      label={label}
      icon={(color, size) => <Ionicons name={name} size={size} color={color} />}
      onPress={() => onChange(day + delta)}
    />
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      {arrow(-1, 'chevron-back', 'Giorno precedente')}
      <Pressable
        disabled={!onOpen}
        onPress={onOpen}
        accessibilityRole={onOpen ? 'button' : 'text'}
        accessibilityLabel={`${fmtLongDate(dayToTs(day))}. ${note}${onOpen ? '. Apri il calendario' : ''}`}
        style={{ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={{ ...qText.headline, fontSize: 16, color: C.ink, fontVariant: ['tabular-nums'] }}>{fmtLongDate(dayToTs(day))}</Text>
          {onOpen && <Ionicons name="calendar-outline" size={15} color={C.accentInk} />}
        </View>
        <Text style={{ ...qText.caption, fontSize: 12, color: C.inkMuted, textAlign: 'center' }}>{note}</Text>
      </Pressable>
      {arrow(1, 'chevron-forward', 'Giorno successivo')}
    </View>
  );
}

/** The time control shared by Volume and Forza. */
export function Timeline({ day, min, today, months, marks, note, playing, onChange, onMonths, onPlay, onStop, onCalendar }: {
  day: number;
  min: number;
  today: number;
  months: number;
  marks: number[];
  note: string;
  playing: boolean;
  onChange: (day: number) => void;
  onMonths: (months: number) => void;
  onPlay: () => void;
  onStop: () => void;
  onCalendar: () => void;
}) {
  const choose = (next: number) => {
    onStop();
    onChange(next);
  };
  return (
    <View style={{ gap: 4 }}>
      <DayStepper day={day} min={min} max={today} note={note} onChange={choose} onOpen={onCalendar} />
      <DaySlider value={day} min={min} max={today} marks={marks} onChange={onChange} onStart={onStop} />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={{ ...qText.caption, fontSize: 11, color: C.inkMuted, width: 72 }}>{fmtShortDate(dayToTs(min))}</Text>
        <QIconButton
          soft
          color={C.accentInk}
          label={playing ? 'Pausa' : 'Riproduci l’evoluzione'}
          icon={(color, size) => <Ionicons name={playing ? 'pause' : 'play'} size={size - 2} color={color} />}
          onPress={onPlay}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: day === today }}
          disabled={day === today}
          onPress={() => choose(today)}
          style={{ width: 72, minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' }}
        >
          <Text style={{ ...qText.caption, fontSize: 13, color: day === today ? C.inkMuted : C.accentInk }}>Oggi</Text>
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -14 }} contentContainerStyle={{ gap: 6, flexGrow: 1, justifyContent: 'center', paddingHorizontal: 14, paddingBottom: 6 }}>
        {SPANS.map((s) => (
          <QChip key={s.months} label={s.label} on={s.months === months} onPress={() => onMonths(s.months)} />
        ))}
      </ScrollView>
    </View>
  );
}
