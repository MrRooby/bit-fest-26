/** Ikony Nerd Fonts (Material Design, kody z glyphnames.json) — jak w atrapie gui/app.js. */
export const ICONS = {
  market: 'f07c7', inventory: 'f03d7', crafting: 'f1323', catalog: 'f05da', forum: 'f028c',
  duck: 'f01e5', search: 'f0349', where: 'f034e', list: 'f0572', grid: 'f0570', server: 'f048d',
  left: 'f0141', right: 'f0142', bell: 'f009a', cog: 'f0493', chip: 'f061a', device: 'f0322',
  user: 'f0004', eye: 'f0208', plus: 'f0415', send: 'f048a', close: 'f0156', tag: 'f04f9',
  star: 'f04ce', check: 'f012c', arrow: 'f0054', message: 'f0369', home: 'f02dc',
  map: 'f034d', gps: 'f01a4', upload: 'f0552', camera: 'f0100', image: 'f087c', download: 'f01da',
  trash: 'f01b4', scan: 'f1276', pencil: 'f03eb', swap: 'f0019', refresh: 'f0450',
} as const;

export type IconName = keyof typeof ICONS;

export function glyph(name: IconName): string {
  return String.fromCodePoint(parseInt(ICONS[name], 16));
}
