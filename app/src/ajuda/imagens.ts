import type { ImageSourcePropType } from 'react-native';
import type { Imagem } from './perguntas';

/** Tiradas do app na demonstração por scripts/imagens-ajuda.mjs. */
export const IMAGENS: Record<Imagem, ImageSourcePropType> = {
  mesa: require('../../assets/ajuda/mesa.jpg'),
  excluir: require('../../assets/ajuda/excluir.jpg'),
  ordem: require('../../assets/ajuda/ordem.jpg'),
  editor: require('../../assets/ajuda/editor.jpg'),
  som: require('../../assets/ajuda/som.jpg'),
  monitores: require('../../assets/ajuda/monitores.jpg'),
  tv: require('../../assets/ajuda/tv.jpg'),
  energia: require('../../assets/ajuda/energia.jpg'),
  montar: require('../../assets/ajuda/montar.jpg'),
  ligar: require('../../assets/ajuda/ligar.jpg'),
};
