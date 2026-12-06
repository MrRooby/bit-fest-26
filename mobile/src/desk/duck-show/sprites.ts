/** Rejestr i preload wszystkich sprite'ów dla 4 aktów animacji kaczki na Markecie (tylko www). */

const RAW_ASSETS = {
  // Podstawowa kaczka steampunk
  duck_walk_0: require('../../../assets/duck/walk_0.png'),
  duck_walk_1: require('../../../assets/duck/walk_1.png'),
  duck_walk_2: require('../../../assets/duck/walk_2.png'),
  duck_walk_3: require('../../../assets/duck/walk_3.png'),
  duck_push: require('../../../assets/duck/push.png'),
  duck_idle: require('../../../assets/duck/idle_closed.png'),
  duck_talk: require('../../../assets/duck/talk_open.png'),

  // Koszyk zakupowy
  basket_stroll_0: require('../../../assets/duck_basket/stroll_0_c.png'),
  basket_stroll_1: require('../../../assets/duck_basket/stroll_1_l.png'),
  basket_stroll_2: require('../../../assets/duck_basket/stroll_2_c.png'),
  basket_stroll_3: require('../../../assets/duck_basket/stroll_3_r.png'),
  basket_look_l: require('../../../assets/duck_basket/look_left.png'),
  basket_look_r: require('../../../assets/duck_basket/look_right.png'),
  basket_set_down: require('../../../assets/duck_basket/set_down.png'),
  basket_flap_up: require('../../../assets/duck_basket/flap_up.png'),
  basket_flap_dn: require('../../../assets/duck_basket/flap_down.png'),
  basket_sit_closed: require('../../../assets/duck_basket/sit_closed.png'),
  basket_sit_quack: require('../../../assets/duck_basket/sit_quack.png'),

  // Agent Kaczka (garnitur, czerwony krawat, opaska)
  agent_walk_0: require('../../../assets/duck_agent/walk_0.png'),
  agent_walk_1: require('../../../assets/duck_agent/walk_1.png'),
  agent_walk_2: require('../../../assets/duck_agent/walk_2.png'),
  agent_walk_3: require('../../../assets/duck_agent/walk_3.png'),
  agent_push: require('../../../assets/duck_agent/push.png'),
  agent_idle: require('../../../assets/duck_agent/idle_closed.png'),
  agent_talk: require('../../../assets/duck_agent/talk_open.png'),

  // Rozlana kawa (uśmiech, poślizg, plecy, ślizg na brzuchu)
  coffee_happy_0: require('../../../assets/duck_coffee/happy_walk_0.png'),
  coffee_happy_1: require('../../../assets/duck_coffee/happy_walk_1.png'),
  coffee_slip: require('../../../assets/duck_coffee/slip_panic.png'),
  coffee_backfall: require('../../../assets/duck_coffee/fall_on_back.png'),
  coffee_belly: require('../../../assets/duck_coffee/belly_slide_normal.png'),

  // Warsztat 3D (prawdziwe 3D pozy skrzydeł z Blendera — zero płaskich 2D rąk!)
  ws_tablet_hold: require('../../../assets/duck_workshop/tablet_hold.png'),
  ws_tablet_up: require('../../../assets/duck_workshop/tablet_swipe_up.png'),
  ws_tablet_dn: require('../../../assets/duck_workshop/tablet_swipe_dn.png'),
  ws_tablet_ponder: require('../../../assets/duck_workshop/tablet_ponder.png'),
  ws_reach_right: require('../../../assets/duck_workshop/reach_right.png'),
  ws_reach_left: require('../../../assets/duck_workshop/reach_left.png'),
  ws_reach_left_low: require('../../../assets/duck_workshop/reach_left_low.png'),
  ws_juggle_l: require('../../../assets/duck_workshop/juggle_l.png'),
  ws_juggle_r: require('../../../assets/duck_workshop/juggle_r.png'),
} as const;

export type ShowSpriteKey = keyof typeof RAW_ASSETS;

function resolveWebUri(mod: unknown): string {
  if (typeof mod === 'string') return mod;
  if (mod && typeof mod === 'object') {
    const obj = mod as { uri?: unknown; default?: unknown };
    if (typeof obj.uri === 'string') return obj.uri;
    if (typeof obj.default === 'string') return obj.default;
  }
  return '';
}

const cache: Partial<Record<ShowSpriteKey, HTMLImageElement>> = {};
let preloaded = false;

export function preloadDuckShowSprites(): void {
  if (preloaded || typeof Image === 'undefined') return;
  preloaded = true;
  (Object.keys(RAW_ASSETS) as ShowSpriteKey[]).forEach((key) => {
    const uri = resolveWebUri(RAW_ASSETS[key]);
    if (!uri) return;
    const img = new Image();
    img.src = uri;
    cache[key] = img;
  });
}

export function getShowSprite(key: ShowSpriteKey): HTMLImageElement | null {
  if (!preloaded) preloadDuckShowSprites();
  const img = cache[key];
  if (!img || !img.complete || img.naturalWidth === 0) return null;
  return img;
}
