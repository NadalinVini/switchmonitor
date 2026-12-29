import { confirmDestructive } from '../confirm';
import { useDemo } from '../demo/demo';
import { OnlyForReal } from '../demo/DemoBanner';
import { useStore } from '../store';
import { Group, Row, Screen } from '../ui';

/** Ajustes → Avançado: restaurar o app. */
export function AvancadoScreen() {
  const { resetAll } = useStore();
  const demo = useDemo();
  const reset = async () => {
    const yes = await confirmDestructive({
      title: 'Apagar os pareamentos deste celular?',
      message: 'Para usar o app de novo, você precisa escanear o QR code do PC.',
      action: 'Apagar',
    });
    if (yes) resetAll();
  };
  if (demo.open)
    return (
      <Screen>
        <OnlyForReal>Com o PC de verdade, aqui você apaga os pareamentos deste celular. Para apagar a demonstração, vá em Ajustes → Demonstração.</OnlyForReal>
      </Screen>
    );
  return (
    <Screen>
      <Group footer="Este celular deixa de controlar o PC. Os modos e monitores continuam guardados nele.">
        <Row title="Apagar os pareamentos" destructive accessory="none" onPress={() => void reset()} />
      </Group>
    </Screen>
  );
}
