import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useState } from 'react';
import appConfig from '../../app.json';
import { useDemo } from '../demo/demo';
import { bridgeConfigured, loadBridge } from '../macBridge';
import type { AjustesProps } from '../navigation';
import { powerOf } from '../setupEdits';
import { useStore } from '../store';
import { useTheme } from '../theme';
import { useTutorial } from '../tutorial/tutorial';
import { Group, Row, Screen } from '../ui';
import { tvName, useTv } from '../useTv';

const count = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

/** Aba Ajustes: lista agrupada como os Ajustes do iOS; cada linha abre uma tela empilhada. */
export function AjustesScreen({ navigation }: AjustesProps<'Ajustes'>) {
  const t = useTheme();
  const { views } = useStore();
  const { rever, fecharApresentacao } = useTutorial();
  const demo = useDemo();
  // Na demonstração a apresentação já ficou para trás: vai direto ao tour das telas.
  const howTo = () => {
    if (!demo.open) return rever();
    fecharApresentacao(true);
    navigation.getParent()?.navigate('TelasTab');
  };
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
  const pc = views.find((v) => v.agent.kind === 'windows' && v.setup);
  const pcSetup = pc?.setup;
  const { state: tv } = useTv(pc?.agent.id ?? null);
  const energy = pcSetup ? (powerOf(pcSetup).deskToMacOnShutdown ? 'Telas no Mac' : 'Não mexer') : undefined;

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
        <Row
          icon="tv-outline"
          iconColor={t.colors.tint}
          title="TV"
          value={tv.kind !== 'ready' ? undefined : tv.tvs.length === 0 ? 'Não conectada' : tv.tvs.some((x) => x.needsPairing) ? 'Conectar de novo' : tv.tvs.length > 1 ? `${tv.tvs.length} TVs` : tvName(tv.tvs[0])}
          onPress={() => navigation.navigate('Tv')}
        />
        <Row icon="power" iconColor={t.colors.red} title="Ao desligar o PC" value={energy} onPress={() => navigation.navigate('Energia')} />
      </Group>
      <Group header="Conexões">
        <Row
          icon="laptop-outline"
          iconColor={t.colors.green}
          title="Computadores"
          value={views.length > 0 ? count(views.length, 'pareado', 'pareados') : undefined}
          onPress={() => navigation.navigate('Computadores')}
        />
        <Row
          icon="logo-apple"
          iconColor={t.colors.gray}
          title="Ponte no Mac"
          value={bridge === null ? undefined : bridge ? 'Configurada' : 'Não configurada'}
          onPress={() => navigation.navigate('PonteMac')}
        />
        <Row icon="flash" iconColor={t.colors.orange} title="Atalhos do iPhone" onPress={() => navigation.navigate('Atalhos')} />
      </Group>
      <Group header="Ajuda">
        <Row icon="help-circle-outline" iconColor={t.colors.green} title="Perguntas frequentes" onPress={() => navigation.navigate('Ajuda')} />
        <Row icon="school-outline" iconColor={t.colors.green} title="Como usar o app" onPress={howTo} />
        <Row icon="flask-outline" iconColor={t.colors.orange} title="Demonstração" value={demo.open ? 'Aberta' : undefined} onPress={() => navigation.navigate('Demonstracao')} />
        <Row icon="chatbubble-ellipses-outline" iconColor={t.colors.tint} title="Falar com o suporte" onPress={() => navigation.navigate('Ticket')} />
      </Group>
      <Group footer={`SwitchMonitor ${appConfig.expo.version}`}>
        <Row icon="time-outline" iconColor={t.colors.tint} title="Histórico" onPress={() => navigation.navigate('Historico')} />
        <Row icon="hand-left-outline" iconColor={t.colors.gray} title="Privacidade" onPress={() => navigation.navigate('Privacidade')} />
        <Row icon="construct-outline" iconColor={t.colors.gray} title="Avançado" onPress={() => navigation.navigate('Avancado')} />
      </Group>
    </Screen>
  );
}
