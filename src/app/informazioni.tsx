import { ScrollView, StyleSheet } from 'react-native';
import { QAbout } from 'quiete';
import { useActiveBarSpace } from '../components/ActiveWorkoutBar';
import { useTopBarSpace } from '../components/AppHeader';
import { S, themed } from '../lib/theme';
import { useScreenFocused } from '../lib/useScreenFocused';
import { versionParts } from '../lib/version';

// Scene "In equilibrio": the stack at rest, its welcome pose (the smile on contact) and Sassolino.
// The still idle pose, not the first motion frame: the motion frames are framed smaller, and the
// stack must keep one size when it starts to smile.
const art = {
  idle: require('../../assets/poses/weights-idle.png'),
  pose: require('../../assets/poses/weights-welcome.png'),
  pebble: require('../../assets/poses/pebble-idle.png'),
};

/** Informazioni, from Altro: the app's name and the version that is running, signed by Quiete. */
export default function AboutScreen() {
  const topSpace = useTopBarSpace();
  const barSpace = useActiveBarSpace();
  const focused = useScreenFocused();
  const { version, detail } = versionParts();
  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingTop: topSpace, paddingBottom: S[7] + barSpace }]}>
      <QAbout scene="gym" art={art} name="Diario Palestra" version={version} detail={detail ?? undefined} focused={focused} mascotLabel="La pila di pesi" />
    </ScrollView>
  );
}

const styles = themed(() => StyleSheet.create({
  content: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: S[4] },
}));
