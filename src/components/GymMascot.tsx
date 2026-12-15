import { Image, StyleSheet, Text, View } from 'react-native';
import { qText } from 'quiete';
import { C, S, themed } from '../lib/theme';

const idle = require('../../assets/g1/idle.png');

export function GymEmpty({ title, text, small = false }: { title: string; text: string; small?: boolean }) {
  const size = small ? 80 : 116;
  return (
    <View style={styles.empty}>
      <Image accessible={false} source={idle} style={{ width: size, height: size }} />
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      <Text style={styles.body}>{text}</Text>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  empty: { alignItems: 'center', paddingVertical: S[4], gap: S[2] },
  title: { ...qText.title2, textAlign: 'center', color: C.ink },
  body: { ...qText.body, textAlign: 'center', maxWidth: 310, color: C.inkMuted },
}));
