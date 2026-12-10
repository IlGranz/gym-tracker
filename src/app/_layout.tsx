import { useFonts } from 'expo-font';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { View } from 'react-native';
import { ActiveWorkoutBar } from '../components/ActiveWorkoutBar';
import { AppHeader } from '../components/AppHeader';
import { AlertHost } from '../components/AlertHost';
import { initDb } from '../lib/db';
import { useHapticsEnabled } from '../lib/haptics';
import { syncInBackground } from '../lib/sheets';
import { APP_THEME, C } from '../lib/theme';
import { setupNotifications } from '../lib/timer';
import { startWorkoutNotification } from '../lib/workoutLive';
import { QuieteProvider, quieteFonts } from 'quiete';

// The database must exist before any screen renders, so this runs at import.
initDb();

const theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: C.accentInk,
    background: C.bg,
    card: C.bg,
    text: C.ink,
    border: C.line,
  },
};

export default function RootLayout() {
  const [fontsLoaded] = useFonts(quieteFonts);
  const haptics = useHapticsEnabled();

  useEffect(() => {
    setupNotifications()
      .catch((e) => console.warn('Notification setup failed', e))
      // After the rest timer is restored, so the notification shows it.
      .finally(startWorkoutNotification);
    // Send anything that could not be sent earlier (e.g. no signal in the gym).
    syncInBackground();
  }, []);

  // Quiete text is set in Manrope: wait for it, on the theme background.
  if (!fontsLoaded) return <View style={{ flex: 1, backgroundColor: C.bg }} />;

  return (
    <QuieteProvider theme={APP_THEME} haptics={haptics}>
      <ThemeProvider value={theme}>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            // The Quiete top bar on every screen (the tabs set the same one).
            header: (props) => <AppHeader {...props} />,
            headerTransparent: true,
            contentStyle: { backgroundColor: C.bg },
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="allenamento" options={{ title: 'Allenamento' }} />
          <Stack.Screen name="workout/[id]" options={{ title: 'Allenamento' }} />
          <Stack.Screen name="esercizio/[id]" options={{ title: 'Esercizio' }} />
          <Stack.Screen name="schede" options={{ title: 'Schede' }} />
          <Stack.Screen name="scheda/[id]" options={{ title: 'Scheda' }} />
        </Stack>
        {/* The workout in progress, on every screen but its own. */}
        <ActiveWorkoutBar />
        {/* Draws showAlert() dialogs as Quiete sheets. */}
        <AlertHost />
      </ThemeProvider>
    </QuieteProvider>
  );
}
