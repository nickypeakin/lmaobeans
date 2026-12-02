# Wobble Rumble

A 3D party-royale obstacle game that runs in the browser. You and 23 bots, all of you bananas with arms and legs, race, survive and scramble through three rounds. Only one banana takes the crown.

Built with [three.js](https://threejs.org/), which is vendored in `vendor/`. It uses plain ES modules, so there's no build step and nothing to install.

## Play it locally

Browsers block ES modules on `file://` URLs, so serve the folder over HTTP with any static server.

Python:

```bash
python3 -m http.server 8000
```

Or Node:

```bash
npx serve .
```

Then open http://localhost:8000. If you used `npx serve`, open the URL it prints instead.

### Host it on GitHub Pages

The game is fully static. In the repo, go to **Settings → Pages**, pick the branch and the `/ (root)` folder, and it's live.

## Controls

The game is played with a keyboard and mouse.

| Action | Control |
| --- | --- |
| Move | WASD / arrow keys |
| Look | Mouse (click to lock the pointer, or hold and drag), or Q / E |
| Jump | Space |
| Dive / tackle | Shift or left click |
| Pause | Esc / P |
| Mute | M |

Tips:
- Dive while you're in the air to stretch a jump.
- Diving into another banana knocks them over.
- You can stand on other players' heads.

## Ranked and Unranked

Pick a mode on the main menu before you play.

- **Unranked**: just for fun. Nothing is at stake.
- **Ranked**: climb from Bronze to Master with RP (ranked points). Master is the top rank.

Every ranked match costs an entry fee, so your match RP starts negative. Each round then pays out RP for how well you did.

| Tier | Starts at | Entry cost |
| --- | --- | --- |
| Bronze | 0 RP | −8 |
| Silver | 400 RP | −15 |
| Gold | 1,000 RP | −24 |
| Platinum | 1,800 RP | −32 |
| Diamond | 2,800 RP | −42 |
| Master | 4,000 RP | −52 |

| Round | RP |
| --- | --- |
| Wobble Run | Qualify +15, plus +15 / +12 / +10 for 1st / 2nd / 3rd, +6 for top 5, +3 for top 10. Miss the cut: +1 per checkpoint reached. |
| Meteor Mayhem | Survive +25, or +2 for each player you outlasted. |
| Summit Star | Grab the Golden Star +80, or +10 for making the final. |

How ranks work:
- Bronze to Diamond each have four divisions, IV to I.
- You can drop a division but never a whole tier.
- Rivals get tougher as you climb.
- RP is applied as you earn it, so quitting mid-match keeps the entry cost and whatever you've earned so far.

Where your rank is saved:
- Played inside Claude, your rank is saved privately to your Claude account.
- Anywhere else, it's saved in your browser.

The rules and numbers live in `src/ranked.js`.

## The lobby

After you hit **Play** you land in the lobby, a plaza where you can run around while the other players drop in. Climb the cake in the middle, use the bounce pads (one launches you onto the lookout tower) and practise jumping the spinner. When all 24 players are in, a short countdown starts Round 1. Press **Enter** to skip the wait.

## The rounds

1. **Wobble Run** (race). Get past three spinners, a punch bridge, sliding platforms over the goo, Boulder Hill, three turntables and the Piston Hop, then ride the bounce pad up to the finish. The top 16 qualify. Once you qualify, the camera switches to the racers still on the course.
2. **Meteor Mayhem** (survival). Meteors crack the tiled island and the edges keep crumbling away. Stay on until half the field is gone or the 75s timer runs out.
3. **Summit Star** (final). Climb the bumper ramp, cross the hammer bridge and the floating blocks, then grab the Golden Star on the summit to win.

If you're eliminated, you can keep spectating or head back to the menu. Your name, colour, hat and mute setting are saved in your browser.

## Project layout

```
index.html            page shell, HUD and menus
style.css             UI styling
vendor/               three.js r170 (MIT, see THREE_LICENSE)
src/
  main.js             entry point
  game.js             tournament flow, rounds, camera and HUD wiring
  physics.js          sphere-vs-box/cylinder/sphere collisions, moving platforms
  character.js        banana model (curved body, arms, legs), movement, tackles
  ai.js               bot brains (racing, gap jumping, hazard timing, survival)
  camera.js           third-person camera with wall avoidance
  input.js            keyboard and mouse
  audio.js            synthesized sound effects and music (WebAudio)
  particles.js        instanced puffs, sparks and confetti
  env.js              sky, clouds, goo sea and decorations
  materials.js        shared materials and canvas-generated textures
  ranked.js           ranked tiers, RP rules, badges and saving
  names.js, ui.js, utils.js
  levels/
    level.js          base class and building helpers
    menuStage.js      island behind the main menu
    lobby.js          pre-game lobby plaza
    wobbleRun.js      round 1
    meteorMayhem.js   round 2
    summitStar.js     round 3
```

### Adding a round

1. Subclass `Level`.
2. Build the course with `this.box(...)` and `this.cyl(...)`. Pass `poseAt(t, pos, quat)` to make a piece move. Bots can query future poses, which is how they time their jumps.
3. Fill in `spawns`, `waypoints` and `checkpoints`.
4. Add the round to `ROUNDS` in `src/game.js`.

### Publishing an update

`index.html` stamps every script with a version number (`?v=6`) through its import map, so players' browsers fetch fresh files instead of cached ones. Bump the number when you publish changes, and add any new module to the import map.

## Debug URL options

- `?auto` lets a bot drive your character, so you can watch a whole tournament hands-free.
- `?speed=2` runs the simulation at 2× speed.
- `window.__game` exposes the game object in the browser console.
