import { GymEmpty } from './GymMascot';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ComponentProps, ReactNode, useEffect, useState } from 'react';
import { StyleProp, StyleSheet, Text, TextStyle, View, ViewStyle } from 'react-native';
import { FadeInDown } from 'react-native-reanimated';
import { C, S, themed } from '../lib/theme';
import { QButton, QCard, QLabel, QUnfold, qEase, qText, qTokens, type QButtonVariant, type QHaptic } from 'quiete';

/** The Breath for the i-th item of a list (at most 8 staggered, the rest enter together). */
export const breath = (i: number) =>
  FadeInDown.duration(qTokens.duration.slow)
    .easing(qEase.soft)
    .delay(Math.min(i, 8) * qTokens.duration.stagger);

/**
 * A figure with its unit ("0 kg"): number-md in a taller line, because Android cuts the tail of the "g" at
 * number-md's own 28. The negative margin gives the extra height back, so nothing around it moves.
 */
export const valueText: TextStyle = { ...qText.numberMd, lineHeight: 34, marginVertical: -3 };

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type IconName = ComponentProps<typeof Ionicons>['name'];

const VARIANT: Record<ButtonVariant, QButtonVariant> = {
  primary: 'primary',
  secondary: 'soft',
  ghost: 'ghost',
  danger: 'danger',
};

/**
 * The app's button, drawn by Quiete's QButton. `style` goes on a wrapper, so
 * layout props like flex and margins work. Regular buttons fill the width
 * (as before); small ones keep their size unless `block` is set.
 */
export function Button({
  title,
  onPress,
  variant = 'primary',
  small,
  block,
  icon,
  style,
  disabled,
  haptic,
}: {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  small?: boolean;
  block?: boolean;
  /** An Ionicons name, drawn before the label in the label's color. */
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
  /** Quiete haptic; by default medium for primary and danger, light for the others. */
  haptic?: QHaptic | null;
}) {
  return (
    <View style={style}>
      <QButton
        label={title}
        onPress={onPress}
        variant={VARIANT[variant]}
        small={small}
        block={block ?? !small}
        disabled={disabled}
        haptic={haptic}
        icon={icon ? (color) => <Ionicons name={icon} color={color} size={20} /> : undefined}
      />
    </View>
  );
}

/** A Quiete clay card. */
export function Card({
  children,
  style,
  onPress,
  tint,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  tint?: 'warm' | 'cool' | 'accent';
}) {
  return (
    <QCard style={style} onPress={onPress} tint={tint}>
      {children}
    </QCard>
  );
}

/** Opens a row added while its list is on screen (a new set, a new exercise) with Quiete's Unfold: its room grows from 0
 *  and the row slides down and fades in, so the card grows smoothly instead of jumping. */
export function UnfoldIn({ children }: { children: ReactNode }) {
  const [show, setShow] = useState(false);
  // Open on the next frame, so the row first mounts closed and the Unfold has something to play.
  useEffect(() => {
    const id = requestAnimationFrame(() => setShow(true));
    return () => cancelAnimationFrame(id);
  }, []);
  return <QUnfold show={show}>{children}</QUnfold>;
}

/** Group label: Quiete's QLabel with the app's section margins. */
export function SectionTitle({ children }: { children: string }) {
  return <QLabel style={styles.sectionTitle}>{children}</QLabel>;
}

export function Muted({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[styles.muted, style]}>{children}</Text>;
}

export function Placeholder({ title, text }: { title: string; text: string }) {
  return (
    <View style={styles.placeholder}>
      <GymEmpty variant="pose" pose="idle" title={title} text={text} />
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  sectionTitle: {
    marginTop: S[6],
    marginBottom: S[3],
  },
  muted: { ...qText.caption, color: C.inkMuted },
  placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg },
}));
