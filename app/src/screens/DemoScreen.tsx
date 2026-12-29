import { confirmDestructive } from '../confirm';
import { useDemo } from '../demo/demo';
import type { AjustesProps } from '../navigation';
import { useStore } from '../store';
import { Group, Row, Screen } from '../ui';

/** Ajustes → Demonstração. */
export function DemoScreen({ navigation }: AjustesProps<'Demonstracao'>) {
  const { views } = useStore();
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
      {saved && !open && views.length > 0 && (
        <Group footer="Os modos da demonstração, com o que você mudou, viram modos do seu PC.">
          {views.map((v) => (
            <Row
              key={v.agent.id}
              icon="download-outline"
              title={views.length > 1 ? `Trazer os modos para ${v.agent.name}` : 'Trazer os modos para o PC'}
              onPress={() => navigation.navigate('Trazer', { agentId: v.agent.id, source: 'demo' })}
            />
          ))}
        </Group>
      )}
      {saved && (
        <Group>
          <Row title="Apagar demonstração" destructive accessory="none" onPress={() => void confirmErase()} />
        </Group>
      )}
    </Screen>
  );
}
