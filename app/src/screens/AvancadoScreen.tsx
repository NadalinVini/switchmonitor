import { confirmDestructive } from '../confirm';
import { useStore } from '../store';
import { Group, Row, Screen } from '../ui';

/** Ajustes → Avançado: restaurar o app. */
export function AvancadoScreen() {
  const { resetAll } = useStore();
  const reset = async () => {
    const yes = await confirmDestructive({
      title: 'Apagar os pareamentos deste celular?',
      message: 'Para usar o app de novo, você precisa escanear o QR code do PC.',
      action: 'Apagar tudo',
    });
    if (yes) resetAll();
  };
  return (
    <Screen>
      <Group footer="Apaga os pareamentos deste celular. Os modos e monitores continuam guardados no PC.">
        <Row title="Restaurar app" destructive accessory="none" onPress={() => void reset()} />
      </Group>
    </Screen>
  );
}
