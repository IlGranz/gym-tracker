import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router/js-tabs';
import { ComponentProps } from 'react';
import { C } from '../../lib/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

// The tab bar passes a ColorValue that may be null; Ionicons expects a string.
function TabIcon({ name, color, size }: { name: IconName; color: unknown; size: number }) {
  return <Ionicons name={name} color={color as string} size={size} />;
}

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: C.bg },
        headerTintColor: C.text,
        headerTitleStyle: { fontWeight: '800' },
        tabBarStyle: { backgroundColor: C.card, borderTopColor: C.border },
        tabBarActiveTintColor: C.accent,
        tabBarInactiveTintColor: C.muted,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: 'Allenamento', tabBarIcon: (p) => <TabIcon name="barbell-outline" {...p} /> }}
      />
      <Tabs.Screen
        name="storico"
        options={{ title: 'Storico', tabBarIcon: (p) => <TabIcon name="calendar-outline" {...p} /> }}
      />
      <Tabs.Screen
        name="record"
        options={{ title: 'Record', tabBarIcon: (p) => <TabIcon name="trophy-outline" {...p} /> }}
      />
      <Tabs.Screen
        name="misure"
        options={{ title: 'Misure', tabBarIcon: (p) => <TabIcon name="body-outline" {...p} /> }}
      />
      <Tabs.Screen
        name="altro"
        options={{ title: 'Altro', tabBarIcon: (p) => <TabIcon name="settings-outline" {...p} /> }}
      />
    </Tabs>
  );
}
