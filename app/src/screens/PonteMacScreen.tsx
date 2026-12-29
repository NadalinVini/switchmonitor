import { useEffect, useState } from 'react';
import { useDemo } from '../demo/demo';
import { OnlyForReal } from '../demo/DemoBanner';
import { bridgeHealth, loadBridge, saveBridge } from '../macBridge';
import { ButtonRow, Cell, Field, Group, Note, Screen, SecondaryButton } from '../ui';

/** Ajustes → Ponte no Mac (agent/mac-bridge): com ela configurada, o botão "Ligar o PC" pede o Wake-on-LAN ao Mac. */
export function PonteMacScreen() {
  const [address, setAddress] = useState('');
  const [token, setToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [test, setTest] = useState<{ ok: boolean; text: string; mac?: string | null } | null>(null);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    loadBridge().then((b) => {
      setAddress(b.address);
      setToken(b.token);
    });
  }, []);
  useEffect(() => () => setShowToken(false), []);

  const demo = useDemo();
  if (demo.open)
    return (
      <Screen>
        <OnlyForReal>Com o PC de verdade, aqui você liga o app a um Mac sempre ligado, que manda o sinal para o PC desligado acordar. Na demonstração, o botão "Ligar o PC" já funciona sem isso.</OnlyForReal>
      </Screen>
    );

  const save = () => saveBridge({ address, token });
  const runTest = async () => {
    await save();
    if (!address.trim()) {
      setTest({ ok: false, text: 'Preencha o endereço da ponte.' });
      return;
    }
    setTesting(true);
    const r = await bridgeHealth(address);
    setTesting(false);
    if (r.ok) setTest({ ok: true, text: `A ponte respondeu (${r.health.hostname}, v${r.health.version}).`, mac: r.health.pcMac ?? null });
    else setTest({ ok: false, text: r.error });
  };

  return (
    <Screen>
      <Group
        footer={
          'Com endereço e token preenchidos, o botão "Ligar o PC" pede ao Mac para mandar o Wake-on-LAN, sem precisar do app Atalhos. Fica guardado só neste celular. As instruções para instalar a ponte estão na documentação do projeto.'
        }
      >
        <Cell>
          <Field
            label="Endereço da ponte"
            value={address}
            placeholder="<nome-do-mac>.local:7482"
            onChangeText={setAddress}
            onEndEditing={save}
            onBlur={save}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
          />
          <Field
            label="Token da ponte"
            value={token}
            onChangeText={setToken}
            onEndEditing={save}
            onBlur={save}
            secureTextEntry={!showToken}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <ButtonRow>
            <SecondaryButton title={showToken ? 'Ocultar o token' : 'Mostrar o token'} onPress={() => setShowToken((s) => !s)} style={{ flex: 1 }} />
            <SecondaryButton title={testing ? 'Testando…' : 'Testar a ponte'} disabled={testing} onPress={runTest} style={{ flex: 1 }} />
          </ButtonRow>
          {test && <Note tone={test.ok ? 'green' : 'red'} style={{ marginTop: 10 }}>{test.text}</Note>}
          {test?.ok && <Note>{test.mac ? `MAC do PC guardado na ponte: ${test.mac}` : 'A ponte ainda não guardou o MAC do PC: o app manda o que viu por último.'}</Note>}
        </Cell>
      </Group>
    </Screen>
  );
}
