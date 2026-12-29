import { confirmDestructive } from '../confirm';
import { useDemo } from '../demo/demo';
import { Group, Row, Screen } from '../ui';

/** Ajustes → Demonstração. */
export function DemoScreen() {
  const { open, saved, build, resume, exit, erase } = useDemo();
  const confirmErase = async () => {
    const yes = await confirmDestructive({
      title: 'Apagar a demonstração?',
      message: 'Os modos que você criou ou mudou nela somem. O que está no seu PC de verdade não muda.',
      action: 'Apagar',
    });
    if (yes) erase();
  };
  return (
    <Screen>
      <Group footer="Um PC, monitores e TV de mentira para testar o app inteiro. Nada sai do celular e nada muda no seu PC.">
        {open ? (
          <Row icon="exit-outline" title="Sair da demonstração" onPress={() => exit()} accessory="none" />
        ) : (
          saved && <Row icon="play" title="Continuar" onPress={resume} accessory="none" />
        )}
        <Row icon="construct-outline" title={saved ? 'Montar outra mesa' : 'Montar a mesa'} onPress={build} accessory="none" />
      </Group>
      {saved && (
        <Group>
          <Row title="Apagar demonstração" destructive accessory="none" onPress={() => void confirmErase()} />
        </Group>
      )}
    </Screen>
  );
}
