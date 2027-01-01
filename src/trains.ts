import type { Country } from './track';

export type Kind = 'loco' | 'coach' | 'bistro' | 'container' | 'timber' | 'tank' | 'hopper' | 'autos';

const SBB = {
  operator: 'SBB' as Country, loco: '#dc0018', locoLow: '#dc0018', locoSkirt: '#3b3f45', locoText: 'SBB CFF FFS', locoTextSize: 0.95,
  badge: 'SBB', front: '#dc0018', body: '#f1f1ee', band: '#23272e', stripe: '#dc0018', skirt: '#8b9097', door: '#dc0018',
  roof: '#9aa0a6', text: '#23272e', brand: 'SBB CFF FFS', bistro: 'Restaurant', box: '#1d4f91', boxText: 'SBB CARGO',
  seat: '#8e2430', stars: false, old: false, freight: false, cars: ['coach', 'coach'] as Kind[],
};
const OBB = {
  ...SBB, operator: 'ÖBB' as Country, loco: '#d3122a', locoLow: '#7a1526', locoSkirt: '#2c2e33', locoText: 'ÖBB', locoTextSize: 1.45,
  badge: 'ÖBB', front: '#d3122a', body: '#7a1526', band: '#26282d', stripe: '#d3122a', skirt: '#4b1019', door: '#d3122a',
  roof: '#6d7177', text: '#ffffff', brand: 'railjet', bistro: 'Bordrestaurant', box: '#d3122a', boxText: 'RAIL CARGO',
  seat: '#5a2630',
};

const CD = {
  ...SBB, operator: 'ČD' as Country, loco: '#1c6fb8', locoLow: '#0b3f7d', locoSkirt: '#33383f', locoText: 'České dráhy', locoTextSize: 0.8,
  badge: 'ČD', front: '#0b3f7d', body: '#e9edf0', band: '#1f2a36', stripe: '#2f9fdc', skirt: '#0b3f7d', door: '#2f9fdc',
  roof: '#8b949c', text: '#0b3f7d', brand: 'ČD', bistro: 'Jídelní vůz', box: '#1c6fb8', boxText: 'ČD CARGO', seat: '#1f5a96',
};

const DB = {
  ...SBB, operator: 'DB' as Country, loco: '#e2001a', locoLow: '#e2001a', locoSkirt: '#3b3f45', locoText: 'DB', locoTextSize: 1.2,
  badge: 'DB', front: '#f3f3f0', body: '#f3f3f0', band: '#20252b', stripe: '#f3f3f0', lowStripe: '#e2001a', skirt: '#9aa0a5', door: '#e6e7e5',
  roof: '#a3a8ac', text: '#3b3f45', brand: 'ICE', bistro: 'Bordbistro', box: '#e2001a', boxText: 'DB CARGO', seat: '#2f4a7a',
};
/** Old blue and cream trains of the Vienna S-Bahn. */
const SCHNELLBAHN = { body: '#e9e2cc', front: '#1f4f8f', band: '#1f4f8f', stripe: '#1f4f8f', skirt: '#1f4f8f', door: '#1f4f8f', text: '#1f4f8f', seat: '#a8502f' };

/** Train units have a cab at both ends. Their names describe the shape of the nose. */
export type Nose = 'sharp' | 'tilt' | 'round' | 'blunt' | 'flat' | 'arrow' | 'ice' | 'wedge';

export type Train = typeof SBB & {
  id: string;
  name: string;
  engine: 'box' | 'crocodile' | 'steam' | Nose;
  type: string;
  max: number;
  /** Shape of a box locomotive, the Taurus if missing. */
  face?: 'vectron' | 'classic' | 'goggles' | 'rounded';
  /** Double-deck train. */
  double?: boolean;
  /** Runs without electricity. */
  diesel?: boolean;
  /** Three axles in each bogie. */
  sixAxles?: boolean;
  /** Round windows in the engine room. */
  portholes?: boolean;
  /** Second colour that covers the ends in slanted stripes. */
  slant?: string;
  /** Line around the locomotive. */
  line?: string;
  /** Yellow line above the windows of the first class. */
  firstClass?: boolean;
  /** Tank engine without a tender. */
  tank?: boolean;
  /** Colour of the smooth cover of a fast steam engine. */
  cover?: string;
  wheels?: string;
  /** Length of the engine or first car, and of the cars. */
  length?: number;
  carLength?: number;
  /** Coloured line below the windows. */
  lowStripe?: string;
  /** Runs on the Vienna S-Bahn. */
  sbahn?: boolean;
  /** Text of the yellow displays. */
  shows?: string;
};

export const TRAINS: readonly Train[] = [
  { ...SBB, id: 're460', name: 'Re 460 InterCity', shows: 'IC 1 Genève', engine: 'box', type: 'Re 460', max: 500 },
  {
    ...SBB, id: 'giruno', shows: 'EC 317 Lugano', name: 'Giruno', engine: 'sharp', type: 'RABe 501', max: 800,
    front: '#f1f1ee', skirt: '#dc0018', stripe: '#f1f1ee', brand: 'Giruno', seat: '#46505c',
  },
  {
    ...SBB, id: 'flirt', shows: 'S 12 Zürich HB', name: 'S-Bahn FLIRT', engine: 'blunt', type: 'RABe 523', max: 450,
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
  { ...OBB, id: 'railjet', shows: 'RJX 162 Zürich HB', name: 'Taurus Railjet', engine: 'box', type: '1116 Taurus', max: 750 },
  {
    ...OBB, id: 'cityjet', sbahn: true, shows: 'S7 Flughafen Wien', name: 'Cityjet', engine: 'blunt', type: '4746', max: 450, body: '#eceef0', stripe: '#d3122a',
    skirt: '#6d7177', text: '#26282d', brand: 'cityjet', seat: '#b3202f',
  },
  {
    ...OBB, id: 'nightjet', shows: 'NJ 466 Zürich HB', name: 'Nightjet', engine: 'box', type: '1116 Taurus', max: 600, loco: '#1c2a5e', locoLow: '#141d42',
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

  // SBB
  {
    ...SBB, id: 'icn', shows: 'IC 5 Basel SBB', name: 'ICN tilting train', engine: 'tilt', type: 'RABDe 500', max: 700, front: '#f1f1ee', brand: 'InterCity Neigezug',
    skirt: '#6f757c', cars: ['coach', 'bistro', 'coach'], firstClass: true,
  },
  {
    ...SBB, id: 'twindexx', shows: 'IR 13 Buchs SG', name: 'Twindexx double-deck', engine: 'blunt', type: 'RABe 502', max: 600, double: true, firstClass: true,
    stripe: '#dc0018', skirt: '#3b3f45', brand: 'SBB CFF FFS', cars: ['coach', 'coach', 'coach'],
  },
  {
    ...SBB, id: 're44', name: 'Re 4/4 II', engine: 'box', face: 'classic', type: '11108', max: 420, loco: '#c8102e', locoLow: '#c8102e',
    locoText: 'SBB CFF FFS', line: '#e8e8e4', length: 16.4, body: '#4c6b4c', band: '#33473a', stripe: '#e8e8e4', skirt: '#2f4234', door: '#4c6b4c',
    text: '#f1f1ee', brand: 'SBB CFF FFS', seat: '#7a4a2a', firstClass: true,
  },
  {
    ...SBB, id: 'ae66', name: 'Ae 6/6', engine: 'box', face: 'classic', type: '11401 Ticino', max: 380, loco: '#25573d', locoLow: '#25573d',
    locoText: 'SBB CFF FFS', locoTextSize: 0.6, line: '#d8dcdc', sixAxles: true, portholes: true, freight: true, cars: ['hopper', 'timber', 'tank', 'container'],
  },
  {
    ...SBB, id: 'arrow', name: 'Red Arrow', engine: 'arrow', type: 'RAe 2/4 1001', max: 400, front: '#b4121f', body: '#b4121f', band: '#8f0d18',
    stripe: '#e9dcc0', skirt: '#6b0b13', door: '#8f0d18', roof: '#b9bcbc', text: '#f4e6c4', brand: 'Roter Pfeil', seat: '#8a5a34', old: true, cars: [],
  },
  {
    ...SBB, id: 'eb35', name: 'Eb 3/5 steam', engine: 'steam', type: '5819', max: 280, loco: '#22262a', locoLow: '#22262a', locoText: 'SBB', tank: true,
    wheels: '#2a2d31', length: 15.4, body: '#3f5d44', band: '#2f4735', stripe: '#d9c58a', skirt: '#26392b', door: '#2f4735', roof: '#7f8076', text: '#e8d9a0', brand: 'SBB CFF', seat: '#6b4a2a', old: true,
  },
  // ÖBB
  {
    ...OBB, id: '1144', name: '1144', engine: 'box', face: 'classic', type: '1144 117', max: 450, locoLow: '#d3122a', line: '#f1f1ee', length: 17.8,
    body: '#d9d5ca', band: '#3b3f45', stripe: '#d3122a', skirt: '#8c8f93', door: '#d3122a', text: '#3b3f45', brand: 'ÖBB InterCity',
    cars: ['coach', 'coach', 'bistro'], firstClass: true,
  },
  {
    ...OBB, id: 'transalpin', name: 'Transalpin', engine: 'round', type: '4010', max: 480, front: '#1f4f8f', body: '#ece3c8', band: '#1f4f8f',
    stripe: '#1f4f8f', skirt: '#1f4f8f', door: '#ece3c8', text: '#f4ead0', brand: 'Transalpin', roof: '#8d9297', seat: '#3f6f9f', cars: ['coach', 'bistro', 'coach'], firstClass: true,
  },
  {
    ...OBB, id: 'hercules', name: 'Hercules', engine: 'box', face: 'vectron', type: '2016 Hercules', max: 380, diesel: true, locoLow: '#8f1220', freight: true,
    cars: ['timber', 'hopper', 'hopper', 'autos', 'container'],
  },
  {
    ...OBB, id: 'talent', name: 'Talent', engine: 'round', type: '4024', max: 420, body: '#eceef0', stripe: '#d3122a', skirt: '#d3122a', door: '#8c9298',
    text: '#26282d', brand: 'S-Bahn Wien', seat: '#c2402f', sbahn: true, shows: 'S7 Flughafen Wien',
  },
  {
    ...OBB, id: 'dosto', shows: 'REX 1 Salzburg', name: 'Cityjet double-deck', engine: 'blunt', type: '4736', max: 480, double: true, body: '#eceef0', stripe: '#d3122a', skirt: '#4a4f55',
    text: '#26282d', brand: 'cityjet', seat: '#b3202f', firstClass: true,
  },
  {
    ...OBB, id: '1020', name: '1020 Alpine Crocodile', engine: 'crocodile', type: '1020.44', max: 320, loco: '#4a2f22', locoLow: '#4a2f22', sixAxles: true,
    stripe: '#d9b56a', roof: '#8b877c', wheels: '#a32a20', old: true, freight: true, cars: ['timber', 'tank', 'tank', 'hopper'],
  },
  // ČD
  {
    ...CD, id: 'pendolino', shows: 'SC 505 Brno', name: 'SC Pendolino', engine: 'tilt', type: '680', max: 750, front: '#0b3f7d', body: '#dfe4e8', stripe: '#2f9fdc', skirt: '#0b3f7d',
    brand: 'SuperCity Pendolino', cars: ['coach', 'bistro', 'coach'], firstClass: true, slant: '#2f9fdc',
  },
  {
    ...CD, id: 'cdrailjet', shows: 'RJ 75 Graz Hbf', name: 'ČD Railjet', engine: 'box', type: '1216 Taurus', max: 720, loco: '#0b3f7d', locoLow: '#08294f', locoText: 'railjet', locoTextSize: 1.2,
    body: '#0b3f7d', band: '#0a1c33', stripe: '#2f9fdc', skirt: '#08294f', door: '#2f9fdc', text: '#ffffff', brand: 'railjet', roof: '#5a6470',
    cars: ['coach', 'bistro', 'coach'], slant: '#2f9fdc', firstClass: true,
  },
  {
    ...CD, id: 'comfortjet', shows: 'EC 176 Berlin', name: 'ComfortJet', engine: 'box', face: 'vectron', type: '193 Vectron', max: 700, slant: '#0b3f7d', locoText: 'ComfortJet', locoTextSize: 0.9,
    body: '#1c6fb8', band: '#0d2036', stripe: '#8fd0f2', skirt: '#0b3f7d', door: '#0b3f7d', text: '#ffffff', brand: 'ComfortJet', roof: '#59646f',
    cars: ['coach', 'bistro', 'coach'], firstClass: true,
  },
  {
    ...CD, id: 'panter', shows: 'Os Tábor', name: 'RegioPanter', engine: 'blunt', type: '650', max: 480, front: '#2f9fdc', brand: 'RegioPanter', slant: '#2f9fdc', cars: ['coach', 'coach'],
  },
  {
    ...CD, id: 'elefant', shows: 'S 1 Praha hl.n.', name: 'CityElefant', engine: 'flat', type: '471', max: 440, double: true, front: '#0b3f7d', body: '#c9d3db', brand: 'CityElefant',
    slant: '#0b3f7d',
  },
  {
    ...CD, id: 'shark', shows: 'Sp Kutná Hora', name: 'RegioShark', engine: 'round', type: '844', max: 360, diesel: true, front: '#2f9fdc', brand: 'RegioShark', slant: '#2f9fdc', cars: ['coach'],
  },
  {
    ...CD, id: 'brejlovec', name: 'Brejlovec', engine: 'box', face: 'goggles', type: '754 Brejlovec', max: 360, diesel: true, loco: '#b5202a', locoLow: '#e4b43a',
    locoText: 'ČD', locoTextSize: 0.9, line: '#f1ead2', length: 17.2, body: '#2f6b4a', band: '#24523a', stripe: '#e8dfc0', skirt: '#1f3f2e', door: '#2f6b4a',
    text: '#f1ead2', brand: 'ČD', seat: '#7a3a2a',
  },
  {
    ...CD, id: 'eso', name: 'Eso', engine: 'box', face: 'classic', type: '362 Eso', max: 460, slant: '#0b3f7d', length: 17.6, cars: ['coach', 'coach', 'bistro'], firstClass: true,
  },
  {
    ...CD, id: 'bobina', name: 'Bobina', engine: 'box', face: 'classic', type: 'E 499.0', max: 380, loco: '#2c6a4f', locoLow: '#2c6a4f', line: '#e8c94a', portholes: true,
    locoText: 'ČSD', locoTextSize: 0.7, length: 16.6, body: '#2f5f46', band: '#244a37', stripe: '#e0d9b8', skirt: '#1c3a2b', door: '#244a37', text: '#efe6c2',
    brand: 'ČSD', roof: '#8b877c', seat: '#6b4a2a', old: true,
  },
  {
    ...CD, id: 'railbus', name: '810 Railbus', engine: 'flat', type: '810', max: 260, diesel: true, length: 14.8, carLength: 14.8, front: '#c8202c', body: '#c8202c',
    band: '#a81a24', stripe: '#f1ead2', skirt: '#f1ead2', door: '#a81a24', text: '#ffffff', brand: 'ČD', roof: '#8b949c', seat: '#a33a2a', cars: ['coach'],
  },
  {
    ...CD, id: 'albatros', name: 'Albatros', engine: 'steam', type: '498.1', max: 550, loco: '#1d4f91', locoLow: '#1d4f91', locoText: '498.106', cover: '#2a62ad',
    wheels: '#c8202c', body: '#2f5f46', band: '#244a37', stripe: '#e0d9b8', skirt: '#1c3a2b', door: '#244a37', text: '#efe6c2', brand: 'ČSD', roof: '#8b877c',
    seat: '#6b4a2a', old: true, cars: ['coach', 'coach', 'bistro'],
  },
  {
    ...CD, id: 'cdcargo', name: 'ČD Cargo', engine: 'box', face: 'vectron', type: '383 Vectron', max: 420, locoText: 'ČD Cargo', locoTextSize: 0.95, freight: true,
    cars: ['autos', 'container', 'container', 'tank', 'hopper'],
  },
  // DB
  { ...DB, id: 'ice3', name: 'ICE 3', engine: 'ice', type: '403', max: 800, shows: 'ICE 596 Berlin', cars: ['coach', 'bistro', 'coach', 'coach'], firstClass: true },
  { ...DB, id: 'ice4', name: 'ICE 4', engine: 'wedge', type: '412', max: 750, shows: 'ICE 800 München', cars: ['coach', 'bistro', 'coach', 'coach'], firstClass: true, skirt: '#7d848a' },
  { ...DB, id: 'icet', name: 'ICE T tilting train', engine: 'ice', type: '411', max: 700, shows: 'ICE 91 Wien', cars: ['coach', 'bistro'], firstClass: true, skirt: '#7d848a' },
  {
    ...DB, id: 'br101', name: 'InterCity', engine: 'box', type: '101 013', max: 600, body: '#f3f3f0', brand: 'InterCity', shows: 'IC 2083 Köln', cars: ['coach', 'bistro', 'coach'], firstClass: true,
  },
  {
    ...DB, id: 'ic2', name: 'IC 2 double-deck', engine: 'blunt', type: '4110', max: 560, double: true, brand: 'IC', shows: 'IC 2 Stuttgart', cars: ['coach', 'coach', 'coach'], firstClass: true,
  },
  {
    ...DB, id: 'br103', name: 'Rheingold', engine: 'box', face: 'rounded', type: '103 118', max: 620, loco: '#ece0bd', locoLow: '#8e1f2f', locoSkirt: '#4a4d50', line: '#ece0bd', sixAxles: true, length: 20.2,
    body: '#ece0bd', band: '#8e1f2f', stripe: '#8e1f2f', lowStripe: undefined, skirt: '#8e1f2f', door: '#8e1f2f', text: '#8e1f2f', brand: 'RHEINGOLD', seat: '#8a4a34', shows: undefined, cars: ['coach', 'bistro', 'coach'], firstClass: true,
  },
  {
    ...DB, id: 'br218', name: 'Regional diesel', engine: 'box', face: 'classic', type: '218 460', max: 380, diesel: true, line: '#f3f3f0', length: 16.4, body: '#e2001a', band: '#b30017', stripe: '#f3f3f0', lowStripe: undefined,
    skirt: '#6d7177', door: '#f3f3f0', text: '#ffffff', brand: 'DB Regio', seat: '#27548f', shows: 'RB 57 Prien',
  },
  {
    ...DB, id: 'et423', name: 'S-Bahn München', engine: 'round', type: '423', max: 420, front: '#e2001a', body: '#e2001a', band: '#20252b', stripe: '#e2001a', lowStripe: '#f3f3f0', skirt: '#9aa0a5', door: '#f3f3f0',
    text: '#ffffff', brand: 'S-Bahn München', shows: 'S 1 Flughafen', seat: '#2f5f9f',
  },
  {
    ...DB, id: 'br01', name: 'Express steam', engine: 'steam', type: '01 150', max: 480, loco: '#1b1d20', locoLow: '#1b1d20', locoText: '01 150', wheels: '#c0281e', body: '#3f4f3a', band: '#33402f', stripe: '#d9c58a',
    lowStripe: undefined, skirt: '#26301f', door: '#33402f', text: '#e8d9a0', brand: 'Deutsche Reichsbahn', seat: '#6b4a2a', roof: '#7f8076', old: true, cars: ['coach', 'coach', 'bistro'],
  },
  {
    ...DB, id: 'dbcargo', name: 'DB Cargo', engine: 'box', type: '185 142', max: 420, locoText: 'DB Cargo', locoTextSize: 0.95, freight: true, cars: ['container', 'autos', 'autos', 'tank', 'hopper'],
  },
  // S-Bahn Wien
  { ...OBB, ...SCHNELLBAHN, id: '4020', name: 'Schnellbahn 4020', engine: 'flat', type: '4020', max: 380, brand: 'Schnellbahn', sbahn: true, shows: 'S7 Flughafen Wien' },
  {
    ...OBB, id: 'cat', name: 'City Airport Train', engine: 'box', type: '1016 CAT', max: 480, sbahn: true, double: true, loco: '#8fc31f', locoLow: '#5b6167', locoText: 'CAT', locoTextSize: 1.3,
    body: '#5b6167', band: '#23282c', stripe: '#8fc31f', skirt: '#8fc31f', door: '#8fc31f', text: '#ffffff', brand: 'City Airport Train', roof: '#7c8287', seat: '#6f9a1c', shows: 'CAT Flughafen Wien', cars: ['coach', 'coach'],
  },
];

const NOSE_LENGTH: Record<Nose, number> = { sharp: 4.8, tilt: 3.8, round: 2.7, blunt: 1.7, flat: 0.6, arrow: 3.6, ice: 5.2, wedge: 4.2 };
export const isUnit = (t: Train) => t.engine in NOSE_LENGTH;
export const noseLength = (t: Train) => NOSE_LENGTH[t.engine as Nose];

const ENGINE_PITCH = { box: 19.6, crocodile: 20.4, steam: 23.4 };
const CAR_PITCH = { coach: 22.8, bistro: 22.8, container: 17.6, timber: 17.6, tank: 17.6, hopper: 15.6, autos: 22.8 };

/** Length from coupling to coupling. */
export function pitchOf(t: Train, kind: Kind) {
  if (kind === 'loco') return t.length ?? ENGINE_PITCH[t.engine as keyof typeof ENGINE_PITCH] ?? CAR_PITCH.coach;
  return (kind === 'coach' || kind === 'bistro' ? t.carLength : undefined) ?? CAR_PITCH[kind];
}

export function seatsOf(t: Train, kind: Kind) {
  if (kind === 'coach') return t.double ? 20 : 12;
  if (kind === 'bistro') return 6;
  return kind === 'loco' && isUnit(t) ? 8 : 0;
}

/** Door positions along the vehicle, measured from its centre. `last` cars of a unit have a cab at the back. */
export function doorOffsets(t: Train, kind: Kind, last: boolean): number[] {
  if (!seatsOf(t, kind)) return [];
  const half = (pitchOf(t, kind) - 0.8) / 2;
  const end = half > 8 ? half - 2.7 : half - 2.3;
  const cabDoor = isUnit(t) ? half - noseLength(t) - (half > 8 ? 3.4 : 1.8) : 0;
  const cabFront = kind === 'loco';
  const cabBack = last && isUnit(t);
  return [cabBack ? -cabDoor : -end, cabFront ? cabDoor : end];
}
