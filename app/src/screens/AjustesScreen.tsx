import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useState } from 'react';
import appConfig from '../../app.json';
import { bridgeConfigured, loadBridge } from '../macBridge';
import type { AjustesProps } from '../navigation';
import { powerOf } from '../setupEdits';
import { useStore } from '../store';
import { useTheme } from '../theme';
import { Group, Row, Screen } from '../ui';

const count = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

/** Aba Ajustes: lista agrupada como os Ajustes do iOS; cada linha abre uma tela empilhada. */
export function AjustesScreen({ navigation }: AjustesProps<'Ajustes'>) {
  const t = useTheme();
  const { views } = useStore();
  const [bridge, setBridge] = useState<boolean | null>(null);

  // Relê ao voltar da tela da ponte.
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      loadBridge().then((b) => alive && setBridge(bridgeConfigured(b)));
      return () => {
        alive = false;
      };
    }, []),
  );

  const setups = views.flatMap((v) => (v.setup ? [v.setup] : []));
  const loaded = setups.length > 0;
  const modes = setups.reduce((n, s) => n + s.modes.length, 0);
  const monitors = setups.reduce((n, s) => n + s.monitors.length, 0);
  const pcSetup = views.find((v) => v.agent.kind === 'windows' && v.setup)?.setup;
  const energy = pcSetup ? (powerOf(pcSetup).deskToMacOnShutdown ? 'Mesa para o Mac' : 'Não mexer') : undefined;

  return (
    <Screen>
      <Group header="Telas e entradas">
        <Row
          icon="desktop-outline"
          iconColor={t.colors.tint}
          title="Monitores"
          value={loaded ? String(monitors) : undefined}
          onPress={() => navigation.navigate('Monitores')}
        />
        <Row icon="layers-outline" iconColor={t.colors.tint} title="Modos" value={loaded ? String(modes) : undefined} onPress={() => navigation.navigate('Modos')} />
      </Group>
      <Group header="Energia">
        <Row icon="power" iconColor={t.colors.red} title="Ao desligar o PC" value={energy} onPress={() => navigation.navigate('Energia')} />
      </Group>
      <Group header="Ligar e atalhos">
        <Row
          icon="logo-apple"
          iconColor={t.colors.gray}
          title="Ponte no Mac"
          value={bridge === null ? undefined : bridge ? 'Configurada' : 'Não configurada'}
          onPress={() => navigation.navigate('PonteMac')}
        />
        <Row icon="flash" iconColor={t.colors.orange} title="Atalhos do iPhone" onPress={() => navigation.navigate('Atalhos')} />
      </Group>
      <Group header="Computadores">
        <Row
          icon="laptop-outline"
          iconColor={t.colors.green}
          title="Computadores e pareamento"
          value={views.length > 0 ? count(views.length, 'pareado', 'pareados') : undefined}
          onPress={() => navigation.navigate('Computadores')}
        />
      </Group>
      <Group header="Registro">
        <Row icon="time-outline" iconColor={t.colors.tint} title="Histórico" onPress={() => navigation.navigate('Historico')} />
      </Group>
      <Group footer={`SwitchMonitor ${appConfig.expo.version}`}>
        <Row icon="construct-outline" iconColor={t.colors.gray} title="Avançado" onPress={() => navigation.navigate('Avancado')} />
      </Group>
    </Screen>
  );
}
