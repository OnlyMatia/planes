export const MODE_LIST = [
  {
    id: 'ffa',
    name: 'Free-for-all',
    text: '20 jets above the mountains. Everyone fights everyone.',
    tips: ['You turn tightest at medium speed, not at full speed.', 'Hold the right mouse button to zoom in and aim better.', 'Press F to drop flares when a missile follows you.'],
  },
  {
    id: 'assault',
    name: 'Base assault',
    text: 'Fly to the enemy base, knock out its guns, then bomb the bunker.',
    tips: ['Stay low in the canyons. The base sees you later.', 'Press B to drop a guided bomb.', 'Press M for the map. It shows every target.'],
  },
  {
    id: 'ground',
    name: 'Ground war',
    text: 'You are a soldier. Every battle is a new mission in a new place.',
    tips: ['Hold Left Ctrl to crouch. Enemies notice you later.', 'Press G to take a grenade and scroll to change it. Hold left click to aim, then let go.', 'Press Space twice to climb on what is in front of you.', 'Press 2 for the pickaxe. Dig a trench or break a wall.', 'Pick up first aid kits and press H to heal.', 'Open chests with F. Gold things are the best, then purple, blue and green.', 'Click the middle mouse button twice to mark a place. A few soldiers go there.', 'A supply crate comes down with a parachute. Gold guns are inside, so be quick.', 'Take down 5 enemies in a row and you see where everyone is for a while.', 'In 2SC you start with a pistol. Win rounds and take enemies down to earn money for guns.', 'In 2SC walk instead of running near the enemy. They hear your steps.', 'In 2SC press F at a door to open or close it. V shows a trick with your knife.', 'A shotgun is for close fights, rifles are for the middle and snipers are for far away.', 'Look away when you throw a flash grenade.', 'When you are knocked down, a teammate comes to help you up.', 'Search fallen soldiers with F.', 'A gold radio calls an air strike. Press E where you look.'],
  },
  {
    id: 'race',
    name: 'Canyon race',
    text: 'Fly through 20 gates in the canyon. The fastest jet wins.',
    tips: ['Slow down a little before a sharp turn.', 'Hold Shift for the afterburner on the straight parts.', 'Look for the next gate before you pass this one.'],
  },
  {
    id: 'fleet',
    name: 'Fleet battle',
    text: 'Two teams in space. Get your bombers to the enemy ship seven times.',
    tips: ['Fly next to your bombers and keep enemies away.', 'Press M for the map. It shows both big ships.', 'Shoot the enemy bombers first.'],
  },
];

export const ONLINE_TEXT = {
  ffa: 'Fly with your friends above the mountains. Everyone fights everyone, and bots fill the sky.',
  assault: 'Fly to the enemy base together, knock out its guns, then bomb the bunker.',
  race: 'Race your friends through 20 gates. The race waits a little so everyone can join.',
  fleet: 'Play in the same fleet as your friends or against them. Seven bomb hits win.',
};

export const MODE_INFO = Object.fromEntries(MODE_LIST.map((m) => [m.id, m]));
