import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Pressable, Share, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { BAIXAR_URL } from '../baixar';
import { tapLight } from '../feedback';
import { useTheme } from '../theme';

/** Manda o endereço do programa do PC para a própria pessoa (e-mail, mensagem, copiar): ele precisa ser aberto no PC, não aqui. */
export function BaixarPc({ style }: { style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  const [copied, setCopied] = useState(false);
  const send = async () => {
    tapLight();
    try {
      await Share.share({ message: BAIXAR_URL });
    } catch {
      // Sem folha de compartilhar (versão web): copia.
      await Clipboard.setStringAsync(BAIXAR_URL).then(() => setCopied(true), () => {});
    }
  };
  return (
    <Pressable accessibilityRole="button" onPress={() => void send()} style={({ pressed }) => [styles.link, { opacity: pressed ? 0.5 : 1 }, style]}>
      <Text style={[t.type.callout, { color: t.colors.tint }]}>{copied ? 'Endereço copiado' : 'Mandar o endereço para o PC'}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({ link: { minHeight: 44, justifyContent: 'center' } });
