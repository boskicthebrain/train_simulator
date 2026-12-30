export type Kind = 'loco' | 'coach' | 'bistro' | 'container' | 'timber' | 'tank' | 'hopper' | 'autos';

const SBB = {
  operator: 'SBB', loco: '#dc0018', locoLow: '#dc0018', locoSkirt: '#3b3f45', locoText: 'SBB CFF FFS', locoTextSize: 0.95,
  badge: 'SBB', front: '#dc0018', body: '#f1f1ee', band: '#23272e', stripe: '#dc0018', skirt: '#8b9097', door: '#dc0018',
  roof: '#9aa0a6', text: '#23272e', brand: 'SBB CFF FFS', bistro: 'Restaurant', box: '#1d4f91', boxText: 'SBB CARGO',
  seat: '#8e2430', stars: false, old: false, freight: false, cars: ['coach', 'coach'] as Kind[],
};
const OBB = {
  ...SBB, operator: 'ÖBB', loco: '#d3122a', locoLow: '#7a1526', locoSkirt: '#2c2e33', locoText: 'ÖBB', locoTextSize: 1.45,
  badge: 'ÖBB', front: '#d3122a', body: '#7a1526', band: '#26282d', stripe: '#d3122a', skirt: '#4b1019', door: '#d3122a',
  roof: '#6d7177', text: '#ffffff', brand: 'railjet', bistro: 'Bordrestaurant', box: '#d3122a', boxText: 'RAIL CARGO',
  seat: '#5a2630',
};

export type Train = typeof SBB & {
  id: string;
  name: string;
  engine: 'box' | 'sharp' | 'blunt' | 'crocodile' | 'steam';
  type: string;
  max: number;
};

/** `engine`: box, crocodile and steam pull cars; sharp and blunt are train units with a cab at both ends. */
export const TRAINS: readonly Train[] = [
  { ...SBB, id: 're460', name: 'Re 460 InterCity', engine: 'box', type: 'Re 460', max: 500 },
  {
    ...SBB, id: 'giruno', name: 'Giruno', engine: 'sharp', type: 'RABe 501', max: 800,
    front: '#f1f1ee', skirt: '#dc0018', stripe: '#f1f1ee', brand: 'Giruno', seat: '#46505c',
  },
  {
    ...SBB, id: 'flirt', name: 'S-Bahn FLIRT', engine: 'blunt', type: 'RABe 523', max: 450,
    stripe: '#1f4f9c', skirt: '#1f4f9c', brand: 'S-Bahn', seat: '#27548f',
  },
  {
    ...SBB, id: 'crocodile', name: 'Crocodile', engine: 'crocodile', type: 'Ce 6/8', max: 300, loco: '#2f5139', locoLow: '#2f5139',
    body: '#35543d', band: '#2b4532', stripe: '#d9c58a', skirt: '#26392b', door: '#2b4532', roof: '#7f8076', text: '#e8d9a0',
    brand: 'SBB', seat: '#6b4a2a', old: true,
  },
  {
    ...SBB, id: 'sbbcargo', name: 'SBB Cargo', engine: 'box', type: 'Re 620', max: 400, locoLow: '#1d4f91', locoText: 'SBB Cargo',
    freight: true, cars: ['container', 'autos', 'tank', 'hopper', 'timber'],
  },
  { ...OBB, id: 'railjet', name: 'Taurus Railjet', engine: 'box', type: '1116 Taurus', max: 750 },
  {
    ...OBB, id: 'cityjet', name: 'Cityjet', engine: 'blunt', type: '4746', max: 450, body: '#eceef0', stripe: '#d3122a',
    skirt: '#6d7177', text: '#26282d', brand: 'cityjet', seat: '#b3202f',
  },
  {
    ...OBB, id: 'nightjet', name: 'Nightjet', engine: 'box', type: '1116 Taurus', max: 600, loco: '#1c2a5e', locoLow: '#141d42',
    locoText: 'nightjet', locoTextSize: 1.1, body: '#1c2a5e', band: '#10162f', stripe: '#d3122a', skirt: '#141d42',
    door: '#2c3d80', roof: '#4a5064', brand: 'nightjet', seat: '#2f4286', stars: true,
  },
  {
    ...OBB, id: 'steam', name: 'Steam train', engine: 'steam', type: '52', max: 350, loco: '#1d1f22', locoLow: '#1d1f22',
    body: '#5f3024', band: '#4b241a', stripe: '#d9b56a', skirt: '#3a1d15', door: '#4b241a', roof: '#8b877c', text: '#ecd39a',
    brand: 'ÖBB', seat: '#7a5630', old: true,
  },
  {
    ...OBB, id: 'railcargo', name: 'Rail Cargo', engine: 'box', type: '1293 Vectron', max: 400, locoLow: '#34373c',
    locoText: 'Rail Cargo', locoTextSize: 0.95, freight: true, cars: ['timber', 'timber', 'container', 'hopper', 'tank'],
  },
];

export const isUnit = (t: Train) => t.engine === 'sharp' || t.engine === 'blunt';
export const noseLength = (t: Train) => (t.engine === 'sharp' ? 4.8 : 1.7);

const ENGINE_PITCH = { box: 19.6, crocodile: 20.4, steam: 23.4, sharp: 22.8, blunt: 22.8 };
const CAR_PITCH = { coach: 22.8, bistro: 22.8, container: 17.6, timber: 17.6, tank: 17.6, hopper: 15.6, autos: 22.8 };

/** Length from coupling to coupling. */
export const pitchOf = (t: Train, kind: Kind) => (kind === 'loco' ? ENGINE_PITCH[t.engine] : CAR_PITCH[kind]);

export function seatsOf(t: Train, kind: Kind) {
  if (kind === 'coach') return 12;
  if (kind === 'bistro') return 6;
  return kind === 'loco' && isUnit(t) ? 8 : 0;
}

/** Door positions along the vehicle, measured from its centre. `last` cars of a unit have a cab at the back. */
export function doorOffsets(t: Train, kind: Kind, last: boolean): number[] {
  if (!seatsOf(t, kind)) return [];
  const cabDoor = t.engine === 'sharp' ? 3 : 5.6;
  const front = kind === 'loco' ? cabDoor : 8.3;
  const back = last && isUnit(t) && kind !== 'loco' ? -cabDoor : -8.3;
  return [back, front];
}
