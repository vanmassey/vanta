export const WEAPONS = {
  k5: {
    id: 'k5', name: 'K5 TOKAREV', slot: 1, price: 0,
    damage: 24, rpm: 260, auto: false, mag: 12, spread: 0.012,
    reload: 1.1, range: 120, pellets: 1, ammoStart: 96, shotSound: 'pistol'
  },
  vespa: {
    id: 'vespa', name: 'VESPA-9 SMG', slot: 2, price: 400,
    damage: 13, rpm: 780, auto: true, mag: 32, spread: 0.035,
    reload: 1.6, range: 90, pellets: 1, ammoStart: 160, shotSound: 'smg'
  },
  havoc: {
    id: 'havoc', name: 'HAVOC-12', slot: 3, price: 650,
    damage: 11, rpm: 75, auto: false, mag: 6, spread: 0.075,
    reload: 2.2, range: 40, pellets: 8, ammoStart: 36, shotSound: 'shotgun'
  },
  lance: {
    id: 'lance', name: 'LANCE DMR', slot: 4, price: 900,
    damage: 62, rpm: 110, auto: false, mag: 8, spread: 0.004,
    reload: 1.9, range: 220, pellets: 1, ammoStart: 40, shotSound: 'dmr'
  }
};

export const SHOP_ITEMS = [
  { kind: 'weapon', id: 'vespa' },
  { kind: 'weapon', id: 'havoc' },
  { kind: 'weapon', id: 'lance' },
  { kind: 'upgrade', id: 'weave', name: 'DERMAL WEAVE', price: 350, desc: '+50 max health' },
  { kind: 'upgrade', id: 'mags', name: 'EXTENDED MAGS', price: 300, desc: '+50% magazine size' },
  { kind: 'supply', id: 'ammo', name: 'AMMO PACK', price: 120, desc: 'Refill all reserves' },
  { kind: 'supply', id: 'medkit', name: 'MEDKIT', price: 80, desc: 'Full health' }
];
