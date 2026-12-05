/** Sprite'y kaczki 512×512 z `assets/duck/` (render z Blendera, przezroczyste tło). */
import type { ImageSourcePropType } from 'react-native';

import type { DuckPose } from './frames';

export const DUCK_SPRITES: Record<DuckPose, ImageSourcePropType> = {
  walk_0: require('../../assets/duck/walk_0.png'),
  walk_1: require('../../assets/duck/walk_1.png'),
  walk_2: require('../../assets/duck/walk_2.png'),
  walk_3: require('../../assets/duck/walk_3.png'),
  push: require('../../assets/duck/push.png'),
  idle_closed: require('../../assets/duck/idle_closed.png'),
  talk_open: require('../../assets/duck/talk_open.png'),
  point_tl: require('../../assets/duck/point_tl.png'),
  point_tr: require('../../assets/duck/point_tr.png'),
  point_bl: require('../../assets/duck/point_bl.png'),
  point_br: require('../../assets/duck/point_br.png'),
  gather: require('../../assets/duck/gather.png'),
};
