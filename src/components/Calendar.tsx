import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { dateKey, MONTHS } from '../lib/format';
import { C, clay, clayInset, S, themed } from '../lib/theme';
import { QClayInset, qFont, qText, useQ } from 'quiete';

const WEEKDAYS = ['L', 'M', 'M', 'G', 'V', 'S', 'D'];

/**
 * Month grid, weeks starting on Monday. Days with workouts show one dot per
 * workout in the routine's color.
 */
export function Calendar({
  month,
  dots,
  selected,
  onSelect,
  onMonthChange,
}: {
  /** Any date inside the month to show. */
  month: Date;
  /** Date key (YYYY-MM-DD) -> dot colors. */
  dots: Map<string, string[]>;
  selected: string | null;
  onSelect: (key: string | null) => void;
  onMonthChange: (delta: -1 | 1) => void;
}) {
  // Moving through months and days is a selection.
  const { haptic } = useQ();
  const year = month.getFullYear();
  const m = month.getMonth();
  const first = new Date(year, m, 1);
  const daysInMonth = new Date(year, m + 1, 0).getDate();
  const offset = (first.getDay() + 6) % 7; // Monday = 0
  const today = dateKey(new Date());

  const cells: (number | null)[] = [
    ...Array<null>(offset).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  return (
    <View>
      <View style={styles.header}>
        <Pressable onPress={() => { haptic('selection'); onMonthChange(-1); }} hitSlop={8} style={styles.arrow} accessibilityRole="button" accessibilityLabel="Mese precedente">
          <Ionicons name="chevron-back" size={24} color={C.accentInk} />
        </Pressable>
        <Text style={styles.title}>
          {MONTHS[m][0].toUpperCase() + MONTHS[m].slice(1)} {year}
        </Text>
        <Pressable onPress={() => { haptic('selection'); onMonthChange(1); }} hitSlop={8} style={styles.arrow} accessibilityRole="button" accessibilityLabel="Mese successivo">
          <Ionicons name="chevron-forward" size={24} color={C.accentInk} />
        </Pressable>
      </View>

      <View style={styles.row}>
        {WEEKDAYS.map((d, i) => (
          <Text key={i} style={styles.weekday}>
            {d}
          </Text>
        ))}
      </View>

      {Array.from({ length: cells.length / 7 }, (_, w) => (
        <View key={w} style={styles.row}>
          {cells.slice(w * 7, w * 7 + 7).map((day, i) => {
            if (day == null) return <View key={i} style={styles.cell} />;
            const key = dateKey(new Date(year, m, day));
            const colors = dots.get(key) ?? [];
            const isSelected = key === selected;
            return (
              <Pressable key={i} style={styles.cell} onPress={() => { haptic('selection'); onSelect(isSelected ? null : key); }}>
                <View
                  // Android drops the rounded corners when a clay shadow is added to a
                  // view that already exists (e.g. after changing month), which turns
                  // the circle into a square: give each look its own view.
                  key={`${key}:${colors.length > 0}:${key === today}:${isSelected}`}
                  style={[
                    styles.day,
                    colors.length > 0 && styles.dayTrained,
                    key === today && styles.dayToday,
                    isSelected && styles.daySelected,
                  ]}
                >
                  {isSelected ? (
                    <QClayInset shadow={clayInset.pressed} radius={17} />
                  ) : colors.length > 0 ? (
                    <QClayInset shadow={clayInset.sm} radius={17} />
                  ) : null}
                  <Text
                    style={[
                      styles.dayText,
                      colors.length > 0 && styles.dayTextTrained,
                      key === today && styles.dayTextToday,
                      isSelected && styles.dayTextSelected,
                    ]}
                  >
                    {day}
                  </Text>
                </View>
                <View style={styles.dots}>
                  {colors.slice(0, 3).map((color, j) => (
                    <View key={j} style={[styles.dot, { backgroundColor: color }]} />
                  ))}
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: S[2] },
  title: { ...qText.headline, color: C.ink },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row' },
  weekday: { ...qText.label, flex: 1, textAlign: 'center', color: C.inkMuted, paddingVertical: S[1] },
  cell: { flex: 1, alignItems: 'center', paddingVertical: 3, height: 50 },
  day: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  dayTrained: { backgroundColor: C.surfaceRaised, ...clay.sm },
  dayToday: { borderWidth: 1.5, borderColor: C.focus },
  daySelected: { backgroundColor: C.accentSoft, ...clay.pressed },
  dayText: { ...qText.caption, ...qFont('600'), fontSize: 14, color: C.inkMuted, fontVariant: ['tabular-nums'] },
  dayTextTrained: { ...qFont('800'), color: C.ink },
  dayTextToday: { color: C.accentInk },
  dayTextSelected: { color: C.accentInk },
  dots: { flexDirection: 'row', gap: 3, marginTop: 3, height: 6 },
  dot: { width: 6, height: 6, borderRadius: 3 },
}));
