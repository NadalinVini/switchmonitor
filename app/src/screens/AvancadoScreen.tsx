import { useState } from 'react';
import { useStore } from '../store';
import { ButtonRow, Cell, DestructiveButton, Group, Screen, SecondaryButton } from '../ui';

/** Ajustes → Avançado: restaurar o app. */
export function AvancadoScreen() {
  const { resetAll } = useStore();
  const [confirm, setConfirm] = useState(false);
  return (
    <Screen>
      <Group footer="Apaga os pareamentos deste celular. Os modos e monitores continuam guardados no PC.">
        <Cell>
          {confirm ? (
            <ButtonRow>
              <SecondaryButton title="Cancelar" onPress={() => setConfirm(false)} style={{ flex: 1 }} />
              <DestructiveButton
                title="Apagar tudo"
                onPress={() => {
                  resetAll();
                  setConfirm(false);
                }}
                style={{ flex: 1 }}
              />
            </ButtonRow>
          ) : (
            <DestructiveButton title="Restaurar app" onPress={() => setConfirm(true)} />
          )}
        </Cell>
      </Group>
    </Screen>
  );
}
