import { Image, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { QMascotMotion, qText } from 'quiete';
import { motion } from '../../assets/motion/motion';
import { useScreenFocused } from '../lib/useScreenFocused';
import { C, S, themed, useAppTheme } from '../lib/theme';

// The approved empty-state illustrations (4:3, transparent). They are decorative: the title says
// what the state is. History has one per theme because the glow follows the theme.
const art = {
  schede: require('../../assets/empty/gym-schede.png'),
  record: require('../../assets/empty/gym-record.png'),
  storicoBlu: require('../../assets/empty/gym-storico-blu.png'),
  storicoGiallo: require('../../assets/empty/gym-storico-giallo.png'),
};

// Poses (1024 px, square) for the places that have no dedicated illustration: search without
// results, a list that is only empty for now. The idle pose is not here: it breathes, blinks and
// bounces when tapped (assets/motion, QMascotMotion), and rests on the first frame of that motion.
const poses = {
  welcome: require('../../assets/poses/weights-welcome.png'),
  focused: require('../../assets/poses/weights-focused.png'),
  attention: require('../../assets/poses/weights-attention.png'),
};

type Variant = 'schede' | 'record' | 'storico' | 'pose';
const WIDTH = { schede: 166, record: 154, storico: 98, pose: 96 };

export function GymEmpty({ title, text, variant, pose = 'idle' }: { title: string; text?: string; variant: Variant; pose?: keyof typeof poses | 'idle' }) {
  const theme = useAppTheme();
  const { width: screenWidth, fontScale } = useWindowDimensions();
  const focused = useScreenFocused();
  const source = variant === 'pose' ? (pose === 'idle' ? undefined : poses[pose]) : variant === 'storico' ? (theme === 'gymYellow' ? art.storicoGiallo : art.storicoBlu) : art[variant];
  const image = variant === 'pose' && pose === 'idle'
    ? <QMascotMotion motion={motion} size={WIDTH.pose} paused={!focused} tapHappy />
    : <Image accessible={false} importantForAccessibility="no" resizeMode="contain" source={source} style={{ width: WIDTH[variant], height: variant === 'pose' ? WIDTH[variant] : WIDTH[variant] * 0.75, maxWidth: '100%' }} />;

  if (variant === 'storico') {
    // Mascot on the left, texts on the right; narrow screens or large system text stack them.
    const stacked = screenWidth < 340 || fontScale > 1.3;
    return (
      <View style={[styles.row, stacked && styles.rowStacked]}>
        {image}
        <View style={stacked ? styles.textStacked : styles.textRow}>
          <Text accessibilityRole="header" style={[styles.title, styles.titleSmall, !stacked && styles.left]}>{title}</Text>
          {text ? <Text style={[styles.body, styles.bodySmall, !stacked && styles.left]}>{text}</Text> : null}
        </View>
      </View>
    );
  }
  return (
    <View style={styles.empty}>
      {image}
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      {text ? <Text style={styles.body}>{text}</Text> : null}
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
