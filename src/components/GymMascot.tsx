import { Image, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { qText } from 'quiete';
import { C, S, themed, useAppTheme } from '../lib/theme';

// The approved empty-state illustrations (4:3, transparent). They are decorative: the title says
// what the state is. History has one per theme because the glow follows the theme.
const art = {
  schede: require('../../assets/empty/gym-schede.png'),
  record: require('../../assets/empty/gym-record.png'),
  storicoBlu: require('../../assets/empty/gym-storico-blu.png'),
  storicoGiallo: require('../../assets/empty/gym-storico-giallo.png'),
};

type Variant = 'schede' | 'record' | 'storico';
const WIDTH = { schede: 166, record: 154, storico: 98 };

export function GymEmpty({ title, text, variant }: { title: string; text: string; variant: Variant }) {
  const theme = useAppTheme();
  const { width: screenWidth, fontScale } = useWindowDimensions();
  const source = variant === 'storico' ? (theme === 'gymYellow' ? art.storicoGiallo : art.storicoBlu) : art[variant];
  const image = <Image accessible={false} importantForAccessibility="no" resizeMode="contain" source={source} style={{ width: WIDTH[variant], aspectRatio: 4 / 3 }} />;

  if (variant === 'storico') {
    // Mascot on the left, texts on the right; narrow screens or large system text stack them.
    const stacked = screenWidth < 340 || fontScale > 1.3;
    return (
      <View style={[styles.row, stacked && styles.rowStacked]}>
        {image}
        <View style={stacked ? styles.textStacked : styles.textRow}>
          <Text accessibilityRole="header" style={[styles.title, styles.titleSmall, !stacked && styles.left]}>{title}</Text>
          <Text style={[styles.body, styles.bodySmall, !stacked && styles.left]}>{text}</Text>
        </View>
      </View>
    );
  }
  return (
    <View style={styles.empty}>
      {image}
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      <Text style={styles.body}>{text}</Text>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  empty: { alignItems: 'center', paddingVertical: S[4], gap: S[2] },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: S[2] },
  rowStacked: { flexDirection: 'column', gap: S[2] },
  textRow: { flex: 1, gap: S[1] },
  textStacked: { alignItems: 'center', gap: S[2] },
  titleSmall: { fontSize: 17, lineHeight: 23 },
  bodySmall: { fontSize: 15, lineHeight: 21 },
  left: { textAlign: 'left' },
  title: { ...qText.title2, textAlign: 'center', color: C.ink },
  body: { ...qText.body, textAlign: 'center', maxWidth: 310, color: C.inkMuted },
}));
