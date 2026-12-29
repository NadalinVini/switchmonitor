import { ActionSheetIOS, Alert, Appearance, Platform } from 'react-native';

/**
 * Confirmação de uma ação que não dá para desfazer num toque: no iPhone, o menu do sistema que sobe de baixo, com a
 * ação em vermelho e "Cancelar"; no Android, o diálogo do sistema; na web (só para testes), window.confirm.
 */
export function confirmDestructive({ title, message, action }: { title: string; message?: string; action: string }): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(window.confirm(message ? `${title}\n\n${message}` : title));
  return new Promise((resolve) => {
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title,
          message,
          options: [action, 'Cancelar'],
          destructiveButtonIndex: 0,
          cancelButtonIndex: 1,
          userInterfaceStyle: Appearance.getColorScheme() === 'light' ? 'light' : 'dark',
        },
        (i) => resolve(i === 0),
      );
      return;
    }
    Alert.alert(
      title,
      message,
      [
        { text: 'Cancelar', style: 'cancel', onPress: () => resolve(false) },
        { text: action, style: 'destructive', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

/** Pergunta simples, antes de fazer algo que a pessoa pode não ter pedido. */
export function confirmAction({ title, message, action }: { title: string; message: string; action: string }): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(window.confirm(`${title}\n\n${message}`));
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: 'Cancelar', style: 'cancel', onPress: () => resolve(false) },
        { text: action, onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

/** Pede um texto curto no diálogo do sistema. null = cancelou. O Android não tem esse diálogo: usa o texto sugerido. */
export function askText({ title, message, action, initial }: { title: string; message?: string; action: string; initial: string }): Promise<string | null> {
  if (Platform.OS === 'web') return Promise.resolve(window.prompt(message ? `${title}\n\n${message}` : title, initial));
  if (Platform.OS !== 'ios') return Promise.resolve(initial);
  return new Promise((resolve) => {
    Alert.prompt(
      title,
      message,
      [
        { text: 'Cancelar', style: 'cancel', onPress: () => resolve(null) },
        { text: action, onPress: (text?: string) => resolve(text ?? '') },
      ],
      'plain-text',
      initial,
    );
  });
}
