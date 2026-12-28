import { useFonts } from 'expo-font';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Fragment, useEffect, useMemo } from 'react';
import { View } from 'react-native';
import { ActiveWorkoutBar } from '../components/ActiveWorkoutBar';
import { AppHeader } from '../components/AppHeader';
import { AlertHost } from '../components/AlertHost';
import { initDb } from '../lib/db';
import { useHapticsEnabled } from '../lib/haptics';
import { syncInBackground } from '../lib/sheets';
import { C, useAppTheme } from '../lib/theme';
import { setupNotifications } from '../lib/timer';
import { startWorkoutNotification } from '../lib/workoutLive';
import { QuieteProvider, quieteFonts, qTokens, useQTransitions } from 'quiete';

// The database must exist before any screen renders, so this runs at import.
initDb();

export default function RootLayout() {
  const { stack } = useQTransitions();
  const [fontsLoaded] = useFonts(quieteFonts);
  const haptics = useHapticsEnabled();
  const themeName = useAppTheme();
  const navTheme = useMemo(() => {
    const c = qTokens.themes[themeName];
    return {
      ...DarkTheme,
      colors: { ...DarkTheme.colors, primary: c.accentInk, background: c.bg, card: c.bg, text: c.ink, border: c.line },
    };
  }, [themeName]);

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
    <QuieteProvider theme={themeName} haptics={haptics}>
      <ThemeProvider value={navTheme}>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            ...stack,
            // The Quiete top bar on every screen (the tabs set the same one).
            header: (props) => <AppHeader {...props} />,
            headerTransparent: true,
            contentStyle: { backgroundColor: C.bg },
          }}
          // A new theme remounts the screens so their styles are read again. The tabs are left
          // alone: their layout follows the theme itself, and keeps the open tab.
          screenLayout={({ route, children }) =>
            route.name === '(tabs)' ? children : <Fragment key={themeName}>{children}</Fragment>
          }
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="allenamento" options={{ title: 'Allenamento' }} />
          <Stack.Screen name="workout/[id]" options={{ title: 'Allenamento' }} />
          <Stack.Screen name="esercizio/[id]" options={{ title: 'Esercizio' }} />
          <Stack.Screen name="schede" options={{ title: 'Schede' }} />
          <Stack.Screen name="muscoli" options={{ title: 'Muscoli' }} />
          <Stack.Screen name="scheda/[id]" options={{ title: 'Scheda' }} />
          <Stack.Screen name="informazioni" options={{ title: 'Informazioni' }} />
        </Stack>
        {/* The workout in progress, on every screen but its own. */}
        <ActiveWorkoutBar />
        {/* Draws showAlert() dialogs as Quiete sheets. */}
        <AlertHost />
      </ThemeProvider>
    </QuieteProvider>
  );
}
