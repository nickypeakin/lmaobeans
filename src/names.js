import { rand, pick, shuffle } from './utils.js';

export const NAMES = [
  'Pudding', 'Sir Wobbles', 'Gumdrop', 'Noodle', 'Biscuit', 'Mochi', 'Pickles', 'Zippy', 'Waffles',
  'Dumpling', 'Fizz', 'Taco', 'Bloop', 'Tofu', 'Muffin', 'Sprout', 'Nugget', 'Bubbles', 'Wiggles',
  'Pancake', 'Doodle', 'Marbles', 'Squish', 'Bonbon', 'Kazoo', 'Pretzel', 'Turnip', 'Puddle', 'Gizmo',
  'Ziggy', 'Cupcake', 'Sprinkles', 'Boop', 'Mango', 'Pebble', 'Socks', 'Capt. Plop', 'Fluff', 'Jiggles',
  'Meatball', 'Tater', 'Wonton', 'Zorp', 'Blimp', 'Toast', 'Bean Dip', 'Rolo', 'Pom Pom',
];

export const COLORS = [
  '#ff5fa2', '#ffd23f', '#3ec6ff', '#7b5cff', '#4be3a1', '#ff8a3d', '#ff4f5e', '#9b8cff',
  '#2fd3c9', '#ffb3d9', '#a3e635', '#f472b6', '#60a5fa', '#fb923c', '#c084fc', '#34d399',
];

export const HATS = ['none', 'party', 'propeller', 'tophat', 'leaf', 'horns', 'bow', 'antenna'];

export function makeBots(n, takenNames = []) {
  const names = shuffle(NAMES.filter((x) => !takenNames.includes(x)));
  const bots = [];
  for (let i = 0; i < n; i++) {
    bots.push({
      name: names[i % names.length],
      color: pick(COLORS),
      accent: pick(COLORS),
      hat: Math.random() < 0.2 ? 'none' : pick(HATS),
      isPlayer: false,
      skill: rand(0.25, 0.95),
      speed: rand(6.7, 7.45),
      out: false,
    });
  }
  return bots;
}
