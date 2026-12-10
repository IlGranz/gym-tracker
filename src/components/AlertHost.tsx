import { useRef, useState } from 'react';
import { StyleSheet, Text, View, type AlertButton } from 'react-native';
import { dismissAlert, useCurrentAlert, type PendingAlert } from '../lib/alert';
import { C, S, themed } from '../lib/theme';
import { QButton, QSheet, qText, type QButtonVariant } from 'quiete';

/** Shows the alerts raised with showAlert() as Quiete sheets, one at a time. */
export function AlertHost() {
  const alert = useCurrentAlert();
  // A new key per alert gives each one a fresh sheet that rises on mount.
  return alert ? <AlertSheet key={alert.id} alert={alert} /> : null;
}

const variantOf = (b: AlertButton): QButtonVariant =>
  b.style === 'cancel' ? 'soft' : b.style === 'destructive' ? 'danger' : 'primary';

function AlertSheet({ alert }: { alert: PendingAlert }) {
  const [visible, setVisible] = useState(true);
  const answered = useRef(false);
  const { buttons } = alert;

  const press = (b: AlertButton) => {
    if (answered.current) return;
    answered.current = true;
    setVisible(false);
    b.onPress?.();
  };

  // Closed by the scrim or a swipe: counts as the cancel button, like Android's back.
  const onClose = () => {
    if (!answered.current) buttons.find((b) => b.style === 'cancel')?.onPress?.();
    dismissAlert(alert.id);
  };

  return (
    <QSheet
      visible={visible}
      onClose={onClose}
      label={alert.title}
      pages={[
        <View key="alert" style={styles.sheet}>
          <Text style={styles.title}>{alert.title}</Text>
          {alert.message ? <Text style={styles.message}>{alert.message}</Text> : null}
          {/* Two buttons side by side, cancel first; more stack up. */}
          <View style={buttons.length <= 2 ? styles.row : styles.column}>
            {buttons.map((b, i) => (
              <View key={i} style={buttons.length <= 2 ? { flex: 1 } : null}>
                <QButton
                  label={b.text ?? 'OK'}
                  variant={variantOf(b)}
                  block
                  // Confirming a destructive action: something is gone for good.
                  haptic={b.style === 'destructive' ? 'warning' : undefined}
                  onPress={() => press(b)}
                />
              </View>
            ))}
          </View>
        </View>,
      ]}
    />
  );
}

const styles = themed(() => StyleSheet.create({
  sheet: { gap: S[4], paddingBottom: S[2] },
  title: { ...qText.title2, color: C.ink },
  message: { ...qText.body, color: C.inkMuted },
  row: { flexDirection: 'row', gap: S[3], marginTop: S[2] },
  column: { gap: S[3], marginTop: S[2] },
}));
