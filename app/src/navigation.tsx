import { Ionicons } from '@expo/vector-icons';
import { BottomTabBar, createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNavigationContainerRef, DarkTheme, DefaultTheme, NavigationContainer, type NavigatorScreenParams, type Theme as NavTheme } from '@react-navigation/native';
import { createNativeStackNavigator, type NativeStackNavigationOptions, type NativeStackScreenProps } from '@react-navigation/native-stack';
import { BlurView } from 'expo-blur';
import { Platform, StyleSheet, View } from 'react-native';
import { useDemo } from './demo/demo';
import { BANNER_HEIGHT, DemoBanner } from './demo/DemoBanner';
import { AjudaScreen } from './screens/AjudaScreen';
import { AjustesScreen } from './screens/AjustesScreen';
import { AtalhosScreen } from './screens/AtalhosScreen';
import { AvancadoScreen } from './screens/AvancadoScreen';
import { ComputerScreen } from './screens/ComputerScreen';
import { ComputersScreen } from './screens/ComputersScreen';
import { HistoricoScreen } from './screens/HistoricoScreen';
import { ModeEditorScreen, ModesScreen } from './screens/ModesScreen';
import { MonitorsScreen } from './screens/MonitorsScreen';
import { PonteMacScreen } from './screens/PonteMacScreen';
import { DemoScreen } from './screens/DemoScreen';
import { OrdemScreen } from './screens/OrdemScreen';
import { EnergiaScreen } from './screens/PowerSection';
import { PrivacidadeScreen } from './screens/PrivacidadeScreen';
import { TelasScreen } from './screens/TelasScreen';
import { TicketScreen } from './screens/TicketScreen';
import { TrazerScreen } from './screens/TrazerScreen';
import { TvScreen } from './screens/TvScreen';
import { useTheme } from './theme';
import { Alvo } from './tutorial/tutorial';
import { ExtraBottomContext } from './ui';

export type TelasStack = { Telas: undefined };
export type AjustesStack = {
  Ajustes: undefined;
  Monitores: undefined;
  Modos: undefined;
  /** modeId null = modo novo, ainda rascunho no celular. */
  Modo: { agentId: string; modeId: string | null };
  /** O que vem primeiro na aba Telas. */
  Ordem: { agentId: string };
  Energia: undefined;
  Tv: undefined;
  PonteMac: undefined;
  Atalhos: undefined;
  Computadores: undefined;
  /** computerId null = o próprio PC pareado; senão, um destino do cadastro dele. */
  Computador: { agentId: string; computerId: string | null };
  Historico: undefined;
  Avancado: undefined;
  Demonstracao: undefined;
  /** Criar no PC `agentId` os modos da demonstração, ou os modos prontos para o que ele tem. */
  Ajuda: { id?: string } | undefined;
  Ticket: { assunto?: string } | undefined;
  Privacidade: undefined;
  Trazer: { agentId: string; source: 'demo' | 'pronto' };
};
export type RootTabs = { TelasTab: undefined; AjustesTab: NavigatorScreenParams<AjustesStack> | undefined };

export type AjustesProps<K extends keyof AjustesStack> = NativeStackScreenProps<AjustesStack, K>;


export { ScannerProvider, useOpenScanner } from './scanner';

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
  return (
    <TelasNav.Navigator screenOptions={options}>
      <TelasNav.Screen name="Telas" component={TelasScreen} options={{ title: 'Telas', headerShown: false }} />
    </TelasNav.Navigator>
  );
}

function AjustesStackScreen() {
  const t = useTheme();
  const options = useStackOptions();
  return (
    // Título grande só na raiz da aba; nas telas empilhadas ele deixava uma faixa vazia no topo.
    <AjustesNav.Navigator screenOptions={{ ...options, headerLargeTitleEnabled: false }}>
      <AjustesNav.Screen name="Ajustes" component={AjustesScreen} options={{ title: 'Ajustes', headerLargeTitleEnabled: true }} />
      <AjustesNav.Screen name="Monitores" component={MonitorsScreen} options={{ title: 'Monitores' }} />
      <AjustesNav.Screen name="Modos" component={ModesScreen} options={{ title: 'Modos' }} />
      {/* Um editor por modo: reaproveitar a tela aberta mostraria um modo e gravaria em outro. */}
      <AjustesNav.Screen name="Modo" component={ModeEditorScreen} getId={({ params }) => `${params.agentId}:${params.modeId}`} options={{ title: 'Modo' }} />
      <AjustesNav.Screen name="Ordem" component={OrdemScreen} options={{ title: 'Ordem dos modos', headerTransparent: false, headerBlurEffect: undefined, headerStyle: { backgroundColor: Platform.OS === 'ios' ? t.colors.groupedBg : t.colors.cellBg } }} />
      <AjustesNav.Screen name="Energia" component={EnergiaScreen} options={{ title: 'Ao desligar o PC' }} />
      <AjustesNav.Screen name="Tv" component={TvScreen} options={{ title: 'TV' }} />
      <AjustesNav.Screen name="PonteMac" component={PonteMacScreen} options={{ title: 'Ponte no Mac' }} />
      <AjustesNav.Screen name="Atalhos" component={AtalhosScreen} options={{ title: 'Atalhos do iPhone' }} />
      <AjustesNav.Screen name="Computadores" component={ComputersScreen} options={{ title: 'Computadores' }} />
      <AjustesNav.Screen name="Computador" component={ComputerScreen} options={{ title: '' }} />
      <AjustesNav.Screen name="Historico" component={HistoricoScreen} options={{ title: 'Histórico' }} />
      <AjustesNav.Screen name="Avancado" component={AvancadoScreen} options={{ title: 'Avançado' }} />
      <AjustesNav.Screen name="Demonstracao" component={DemoScreen} options={{ title: 'Demonstração' }} />
      {/* Uma lista por pergunta pedida: a que já estava aberta não mostraria a nova. */}
      <AjustesNav.Screen name="Ajuda" component={AjudaScreen} getId={({ params }) => params?.id ?? 'lista'} options={{ title: 'Perguntas frequentes' }} />
      <AjustesNav.Screen name="Ticket" component={TicketScreen} options={{ title: 'Falar com o suporte' }} />
      <AjustesNav.Screen name="Privacidade" component={PrivacidadeScreen} options={{ title: 'Privacidade' }} />
      <AjustesNav.Screen name="Trazer" component={TrazerScreen} options={({ route }) => ({ title: route.params.source === 'demo' ? 'Trazer da demonstração' : 'Modos prontos' })} />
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
  const { open: demo } = useDemo();
  const ios = Platform.OS === 'ios';
  // No iPhone a barra de abas fica por cima do conteúdo; na demonstração, quem fica por cima é a faixa com a barra embaixo.
  const floating = ios && !demo ? ('absolute' as const) : undefined;
  return (
    <ExtraBottomContext.Provider value={ios && demo ? BANNER_HEIGHT : 0}>
    <NavigationContainer ref={navigationRef} theme={navTheme}>
      <Tabs.Navigator
        tabBar={
          demo
            ? (props) => (
                <View style={ios ? styles.demoBar : undefined}>
                  <DemoBanner />
                  <BottomTabBar {...props} />
                </View>
              )
            : undefined
        }
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: t.colors.tint,
          tabBarInactiveTintColor: t.colors.secondary,
          tabBarStyle: ios ? { position: floating, borderTopColor: t.colors.separator } : { backgroundColor: t.colors.cellBg, borderTopColor: t.colors.separator },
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
            // A barra desenha as duas versões do ícone, uma sobre a outra: só uma delas é o alvo do tutorial.
            tabBarIcon: ({ focused, color, size }) => (
              <Alvo id={focused ? undefined : 'ajustes'}>
                <Ionicons name={focused ? 'settings' : 'settings-outline'} size={size} color={color} />
              </Alvo>
            ),
          }}
        />
      </Tabs.Navigator>
    </NavigationContainer>
    </ExtraBottomContext.Provider>
  );
}

const styles = StyleSheet.create({
  demoBar: { position: 'absolute', left: 0, right: 0, bottom: 0 },
});
