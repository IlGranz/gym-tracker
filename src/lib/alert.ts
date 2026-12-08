import { Alert, Platform, type AlertButton } from 'react-native';

/**
 * Alert.alert on the phone. React Native Web's Alert does nothing, so on the web the
 * browser's own dialogs stand in: a plain message for one button, a confirm box for
 * "cancel + one action" (the only shapes the app uses).
 */
export function showAlert(title: string, message?: string, buttons?: AlertButton[]) {
  if (Platform.OS !== 'web') {
    Alert.alert(title, message, buttons);
    return;
  }
  const text = message ? `${title}\n\n${message}` : title;
  const actions = (buttons ?? []).filter((b) => b.style !== 'cancel');
  if (actions.length === 0 || actions.length === (buttons ?? []).length) {
    window.alert(text);
    actions[0]?.onPress?.();
    return;
  }
  if (window.confirm(text)) actions[0].onPress?.();
  else (buttons ?? []).find((b) => b.style === 'cancel')?.onPress?.();
}
