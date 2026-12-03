import { rrand, rpick, shuffle } from './utils.js';
import { ALL_HATS, FREE_HATS, PREMIUM_HATS, botLook } from './cosmetics.js';

export const NAMES = [
  'Pudding', 'Sir Wobbles', 'Gumdrop', 'Noodle', 'Biscuit', 'Mochi', 'Pickles', 'Zippy', 'Waffles',
  'Dumpling', 'Fizz', 'Taco', 'Bloop', 'Tofu', 'Muffin', 'Sprout', 'Nugget', 'Bubbles', 'Wiggles',
  'Pancake', 'Doodle', 'Marbles', 'Squish', 'Bonbon', 'Kazoo', 'Pretzel', 'Turnip', 'Puddle', 'Gizmo',
  'Ziggy', 'Cupcake', 'Sprinkles', 'Boop', 'Mango', 'Pebble', 'Socks', 'Capt. Plop', 'Fluff', 'Jiggles',
  'Meatball', 'Tater', 'Wonton', 'Zorp', 'Blimp', 'Toast', 'Bean Dip', 'Rolo', 'Pom Pom',
];

// The first colour is a classic peanut-shell tan, the default for new players.
export const COLORS = [
  '#d9a668', '#ff5fa2', '#ffd23f', '#3ec6ff', '#7b5cff', '#4be3a1', '#ff8a3d', '#ff4f5e', '#9b8cff',
  '#2fd3c9', '#ffb3d9', '#a3e635', '#f472b6', '#60a5fa', '#c084fc', '#34d399',
];

// Every hat a peanut can wear: the free ones plus the Shop's. Used to check names from the network.
export const HATS = ALL_HATS;

/**
 * `level` toughens the field for ranked play: 0 = Bronze/unranked … 5 = Master.
 * Pass a seeded `rng` and every machine in a party builds the same bots.
 */
export function makeBots(n, takenNames = [], level = 0, rng = Math.random) {
  const rand = (a, b) => rrand(rng, a, b);
  const pick = (arr) => rpick(rng, arr);
  const names = shuffle(NAMES.filter((x) => !takenNames.includes(x)), rng);
  const bots = [];
  for (let i = 0; i < n; i++) {
    bots.push({
      name: names[i % names.length],
      color: pick(COLORS),
      accent: pick(COLORS),
      hat: rng() < 0.2 ? 'none' : rng() < 0.72 ? pick(FREE_HATS.slice(1)) : pick(PREMIUM_HATS),
      look: botLook(rng),
      isPlayer: false,
      skill: Math.min(0.98, rand(0.25 + level * 0.07, 0.95 + level * 0.006)),
      speed: rand(6.7, 7.45) + level * 0.04,
      out: false,
    });
  }
  return bots;
}
