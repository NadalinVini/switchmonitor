import { Ionicons } from '@expo/vector-icons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNavigationContainerRef, DarkTheme, DefaultTheme, NavigationContainer, type Theme as NavTheme } from '@react-navigation/native';
import { createNativeStackNavigator, type NativeStackNavigationOptions, type NativeStackScreenProps } from '@react-navigation/native-stack';
import { BlurView } from 'expo-blur';
import { createContext, useContext, type ReactNode } from 'react';
import { Platform, StyleSheet } from 'react-native';
import { ComputersScreen } from './screens/ComputersScreen';
import { HomeScreen } from './screens/HomeScreen';
import { ModesSection } from './screens/ModesScreen';
import { MonitorsSection } from './screens/MonitorsScreen';
import { PowerSection } from './screens/PowerSection';
import { AdvancedSection, HistorySection } from './screens/SettingsScreen';
import { ShortcutsSection } from './screens/ShortcutsSection';
import { useTheme } from './theme';
import { Group, Row, Screen } from './ui';

export type TelasStack = { Telas: undefined };
export type AjustesStack = {
  Ajustes: undefined;
  Monitores: undefined;
  Modos: undefined;
  Energia: undefined;
  PonteMac: undefined;
  Atalhos: undefined;
  Computadores: undefined;
  Historico: undefined;
  Avancado: undefined;
};
export type RootTabs = { TelasTab: undefined; AjustesTab: undefined };

export type AjustesProps<K extends keyof AjustesStack> = NativeStackScreenProps<AjustesStack, K>;

/** Abre o leitor de QR de pareamento (montado em App.tsx) de qualquer tela. */
const ScannerContext = createContext<() => void>(() => {});
export const ScannerProvider = ScannerContext.Provider;
export function useOpenScanner(): () => void {
  return useContext(ScannerContext);
}

export const navigationRef = createNavigationContainerRef<RootTabs>();

const Tabs = createBottomTabNavigator<RootTabs>();
const TelasNav = createNativeStackNavigator<TelasStack>();
const AjustesNav = createNativeStackNavigator<AjustesStack>();

function useStackOptions(): NativeStackNavigationOptions {
  const t = useTheme();
  const ios = Platform.OS === 'ios';
  return {
    headerLargeTitleEnabled: true,
    headerLargeTitleShadowVisible: false,
    headerShadowVisible: !ios,
    headerTransparent: ios,
    headerBlurEffect: ios ? 'systemChromeMaterial' : undefined,
    headerLargeStyle: { backgroundColor: t.colors.groupedBg },
    headerStyle: ios ? undefined : { backgroundColor: t.colors.cellBg },
    headerTintColor: t.colors.tint,
    headerTitleStyle: { color: t.colors.label },
    headerLargeTitleStyle: { color: t.colors.label },
    contentStyle: { backgroundColor: t.colors.groupedBg },
  };
}

function TelasStackScreen() {
  const options = useStackOptions();
  const openScanner = useOpenScanner();
  return (
    <TelasNav.Navigator screenOptions={options}>
      <TelasNav.Screen name="Telas" options={{ title: 'Telas' }}>
        {() => <HomeScreen onGoToSetup={openScanner} />}
      </TelasNav.Screen>
    </TelasNav.Navigator>
  );
}

// Provisório até a Tarefa 4: as seções atuais dentro de `Screen`.
function Section({ children }: { children: ReactNode }) {
  return <Screen>{children}</Screen>;
}

function AjustesHome({ navigation }: AjustesProps<'Ajustes'>) {
  return (
    <Screen>
      <Group header="Telas e entradas">
        <Row icon="desktop-outline" title="Monitores" onPress={() => navigation.navigate('Monitores')} />
        <Row icon="layers-outline" title="Modos" onPress={() => navigation.navigate('Modos')} />
      </Group>
      <Group header="Energia">
        <Row icon="power-outline" title="Ao desligar o PC" onPress={() => navigation.navigate('Energia')} />
      </Group>
      <Group header="Ligar e atalhos">
        <Row icon="logo-apple" title="Ponte no Mac" onPress={() => navigation.navigate('PonteMac')} />
        <Row icon="flash-outline" title="Atalhos do iPhone" onPress={() => navigation.navigate('Atalhos')} />
      </Group>
      <Group header="Computadores">
        <Row icon="laptop-outline" title="Computadores e pareamento" onPress={() => navigation.navigate('Computadores')} />
      </Group>
      <Group header="Registro">
        <Row icon="time-outline" title="Histórico" onPress={() => navigation.navigate('Historico')} />
      </Group>
      <Group>
        <Row icon="construct-outline" title="Avançado" onPress={() => navigation.navigate('Avancado')} />
      </Group>
    </Screen>
  );
}

function AjustesStackScreen() {
  const options = useStackOptions();
  const openScanner = useOpenScanner();
  return (
    <AjustesNav.Navigator screenOptions={options}>
      <AjustesNav.Screen name="Ajustes" component={AjustesHome} options={{ title: 'Ajustes' }} />
      <AjustesNav.Screen name="Monitores" options={{ title: 'Monitores' }}>
        {() => <Section><MonitorsSection /></Section>}
      </AjustesNav.Screen>
      <AjustesNav.Screen name="Modos" options={{ title: 'Modos' }}>
        {() => <Section><ModesSection /></Section>}
      </AjustesNav.Screen>
      <AjustesNav.Screen name="Energia" options={{ title: 'Ao desligar o PC' }}>
        {() => <Section><PowerSection /></Section>}
      </AjustesNav.Screen>
      <AjustesNav.Screen name="PonteMac" options={{ title: 'Ponte no Mac' }}>
        {() => <Section><ShortcutsSection /></Section>}
      </AjustesNav.Screen>
      <AjustesNav.Screen name="Atalhos" options={{ title: 'Atalhos do iPhone' }}>
        {() => <Section><ShortcutsSection /></Section>}
      </AjustesNav.Screen>
      <AjustesNav.Screen name="Computadores" options={{ title: 'Computadores' }}>
        {() => <ComputersScreen onScan={openScanner} />}
      </AjustesNav.Screen>
      <AjustesNav.Screen name="Historico" options={{ title: 'Histórico' }}>
        {() => <Section><HistorySection /></Section>}
      </AjustesNav.Screen>
      <AjustesNav.Screen name="Avancado" options={{ title: 'Avançado' }}>
        {() => <Section><AdvancedSection /></Section>}
      </AjustesNav.Screen>
    </AjustesNav.Navigator>
  );
}

function useNavTheme(): NavTheme {
  const t = useTheme();
  const base = t.dark ? DarkTheme : DefaultTheme;
  return {
    ...base,
    colors: {
      ...base.colors,
      primary: t.colors.tint,
      background: t.colors.groupedBg,
      card: t.colors.cellBg,
      text: t.colors.label,
      border: t.colors.separator,
      notification: t.colors.red,
    },
  };
}

/** Abas "Telas" e "Ajustes", cada uma com a sua pilha nativa (título grande, "voltar" e gesto de borda). */
export function RootNavigator() {
  const t = useTheme();
  const navTheme = useNavTheme();
  const ios = Platform.OS === 'ios';
  return (
    <NavigationContainer ref={navigationRef} theme={navTheme}>
      <Tabs.Navigator
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: t.colors.tint,
          tabBarInactiveTintColor: t.colors.secondary,
          tabBarStyle: ios ? { position: 'absolute', borderTopColor: t.colors.separator } : { backgroundColor: t.colors.cellBg, borderTopColor: t.colors.separator },
          tabBarBackground: ios ? () => <BlurView tint={t.dark ? 'dark' : 'light'} intensity={90} style={StyleSheet.absoluteFill} /> : undefined,
        }}
      >
        <Tabs.Screen
          name="TelasTab"
          component={TelasStackScreen}
          options={{
            title: 'Telas',
            tabBarIcon: ({ focused, color, size }) => <Ionicons name={focused ? 'tv' : 'tv-outline'} size={size} color={color} />,
          }}
        />
        <Tabs.Screen
          name="AjustesTab"
          component={AjustesStackScreen}
          options={{
            title: 'Ajustes',
            tabBarIcon: ({ focused, color, size }) => <Ionicons name={focused ? 'settings' : 'settings-outline'} size={size} color={color} />,
          }}
        />
      </Tabs.Navigator>
    </NavigationContainer>
  );
}
