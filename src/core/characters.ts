export type CharacterId = 'quietschi' | 'edgar' | 'frieda' | 'mandarina' | 'bruno' | 'kiki';

export interface Character {
  id: CharacterId;
  name: string;
  tagline: string;
  /** Colours as 0xRRGGBB, used by the renderer and the menus. */
  colors: {
    body: number;
    head: number;
    beak: number;
    wing: number;
    kart: number;
    accent: number;
  };
}

export const CHARACTERS: readonly Character[] = [
  {
    id: 'quietschi',
    name: 'Quietschi',
    tagline: 'Gummiente mit Rennfieber',
    colors: { body: 0xffd23f, head: 0xffd23f, beak: 0xff8c1a, wing: 0xf5bf1f, kart: 0xe63946, accent: 0xffffff },
  },
  {
    id: 'edgar',
    name: 'Erpel Edgar',
    tagline: 'Stockerpel, Kurvenprofi',
    colors: { body: 0x9c8a74, head: 0x1f7a4d, beak: 0xe8c547, wing: 0x6b5a4a, kart: 0x2a6fdb, accent: 0xf2f2f2 },
  },
  {
    id: 'frieda',
    name: 'Frieda',
    tagline: 'Hausente mit Bleifuß',
    colors: { body: 0xf7f4ee, head: 0xf7f4ee, beak: 0xff9f43, wing: 0xe4ded2, kart: 0x2bb673, accent: 0xffd166 },
  },
  {
    id: 'mandarina',
    name: 'Mandarina',
    tagline: 'Mandarinente, schillernd schnell',
    colors: { body: 0xd9773b, head: 0x4a6fa5, beak: 0xe63946, wing: 0x8a5cc2, kart: 0x9b5de5, accent: 0xffbe0b },
  },
  {
    id: 'bruno',
    name: 'Bruno',
    tagline: 'Gefleckt, gelassen, gefährlich',
    colors: { body: 0x8d6748, head: 0x6e4f37, beak: 0xd9a441, wing: 0x5e432e, kart: 0xff7b00, accent: 0x222222 },
  },
  {
    id: 'kiki',
    name: 'Kiki',
    tagline: 'Pinke Quietscheente, null Bremsen',
    colors: { body: 0xff8fc7, head: 0xff8fc7, beak: 0xffb703, wing: 0xf06bb0, kart: 0x00b4d8, accent: 0xffffff },
  },
];

export function characterById(id: CharacterId): Character {
  const found = CHARACTERS.find((c) => c.id === id);
  if (!found) {
    throw new Error(`Unknown character ${id}`);
  }
  return found;
}
