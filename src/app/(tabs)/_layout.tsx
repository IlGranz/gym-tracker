import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { ComponentProps } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppHeader } from '../../components/AppHeader';
import { C } from '../../lib/theme';
import { QFloatingTabBar, type QTabItem } from 'quiete';

type IconName = ComponentProps<typeof Ionicons>['name'];

/** Tab icons, by route name: the same Ionicons the app has always used. */
const ICONS: Record<string, IconName> = {
  index: 'barbell-outline',
  storico: 'calendar-outline',
  record: 'trophy-outline',
  misure: 'body-outline',
  altro: 'settings-outline',
};

/** The Quiete fluid tab bar, floating over the page: the screens scroll behind and around the
 *  oval, and leave qTabBarSpace() at their bottom so their last row clears it. */
function QuieteTabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const items: QTabItem[] = state.routes.map((route) => ({
    label: descriptors[route.key].options.title ?? route.name,
    icon: (color, size) => <Ionicons name={ICONS[route.name] ?? 'ellipse-outline'} color={color} size={size} />,
  }));
  return (
    <QFloatingTabBar
      iconOnly
      bottomInset={insets.bottom}
      items={items}
      index={state.index}
      onChange={(i) => {
        const route = state.routes[i];
        const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
        if (!event.defaultPrevented) navigateToTab(route.key);
      }}
    />
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <QuieteTabBar {...props} />}
      screenOptions={{
        // The same Quiete top bar as the stack screens, without the back circle.
        header: (props) => <AppHeader {...props} />,
        headerTransparent: true,
        sceneStyle: { backgroundColor: C.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Allenamento' }} />
      <Tabs.Screen name="storico" options={{ title: 'Storico' }} />
      <Tabs.Screen name="record" options={{ title: 'Record' }} />
      <Tabs.Screen name="misure" options={{ title: 'Misure' }} />
      <Tabs.Screen name="altro" options={{ title: 'Altro' }} />
    </Tabs>
  );
}
