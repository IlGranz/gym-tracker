import { Pressable, StyleSheet, Text, View } from 'react-native';
import { dateKey, MONTHS } from '../lib/format';
import { C } from '../lib/theme';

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
        <Pressable onPress={() => onMonthChange(-1)} hitSlop={12} style={styles.arrow}>
          <Text style={styles.arrowText}>‹</Text>
        </Pressable>
        <Text style={styles.title}>
          {MONTHS[m][0].toUpperCase() + MONTHS[m].slice(1)} {year}
        </Text>
        <Pressable onPress={() => onMonthChange(1)} hitSlop={12} style={styles.arrow}>
          <Text style={styles.arrowText}>›</Text>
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
              <Pressable key={i} style={styles.cell} onPress={() => onSelect(isSelected ? null : key)}>
                <View
                  style={[
                    styles.day,
                    colors.length > 0 && styles.dayTrained,
                    key === today && styles.dayToday,
                    isSelected && styles.daySelected,
                  ]}
                >
                  <Text style={[styles.dayText, colors.length > 0 && styles.dayTextTrained, isSelected && { color: C.accentText }]}>
                    {day}
                  </Text>
                </View>
                <View style={styles.dots}>
                  {colors.slice(0, 3).map((c, j) => (
                    <View key={j} style={[styles.dot, { backgroundColor: c }]} />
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

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  title: { color: C.text, fontSize: 17, fontWeight: '800' },
  arrow: { paddingHorizontal: 12, paddingVertical: 4 },
  arrowText: { color: C.accent, fontSize: 28, fontWeight: '700', lineHeight: 30 },
  row: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', color: C.faint, fontSize: 12, fontWeight: '700', paddingVertical: 4 },
  cell: { flex: 1, alignItems: 'center', paddingVertical: 3, height: 50 },
  day: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  dayTrained: { backgroundColor: C.card2 },
  dayToday: { borderWidth: 1.5, borderColor: C.accent },
  daySelected: { backgroundColor: C.accent },
  dayText: { color: C.muted, fontSize: 14, fontWeight: '600' },
  dayTextTrained: { color: C.text, fontWeight: '800' },
  dots: { flexDirection: 'row', gap: 3, marginTop: 3, height: 5 },
  dot: { width: 5, height: 5, borderRadius: 2.5 },
});
