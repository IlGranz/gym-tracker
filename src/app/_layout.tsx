import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { initDb } from '../lib/db';
import { syncInBackground } from '../lib/sheets';
import { C } from '../lib/theme';
import { setupNotifications } from '../lib/timer';

// The database must exist before any screen renders, so this runs at import.
initDb();

const theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: C.accent,
    background: C.bg,
    card: C.bg,
    text: C.text,
    border: C.border,
  },
};

export default function RootLayout() {
  useEffect(() => {
    setupNotifications().catch((e) => console.warn('Notification setup failed', e));
    // Send anything that could not be sent earlier (e.g. no signal in the gym).
    syncInBackground();
  }, []);

  return (
    <ThemeProvider value={theme}>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: C.bg },
          headerTintColor: C.text,
          headerTitleStyle: { fontWeight: '700' },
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
    </ThemeProvider>
  );
}
