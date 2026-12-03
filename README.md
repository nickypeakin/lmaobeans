# LMAObeans

A 3D party-royale obstacle game that runs in the browser. You and 23 bots, all of you peanuts with arms and legs, race, survive and scramble through three rounds. Only one peanut takes the crown.

Built with [three.js](https://threejs.org/), which is vendored in `vendor/`. It uses plain ES modules, so there's no build step and nothing to install.

## Play it locally

You need [Node.js](https://nodejs.org/) 16 or newer. Then:

```bash
git clone https://github.com/nickypeakin/lmaobeans.git
```

```bash
cd lmaobeans
```

```bash
npm install
```

```bash
npm start
```

`npm start` serves the game at http://localhost:8000 and opens it in your browser. If port 8000 is busy, it uses the next free port and prints the address. Press **Ctrl+C** to stop.

- The game has no dependencies, so `npm install` doesn't download anything. It's there so the usual steps just work.
- `npm run serve` does the same without opening the browser.
- `PORT=3000 npm start` picks another port.
- `HOST=0.0.0.0 npm start` lets other devices on your network (a phone, say) play too. Use this computer's address with the same port.
- To get the newest version later, run `git pull` in the `lmaobeans` folder, then `npm start` again.

On a Chromebook, turn on the Linux development environment first (**Settings → About ChromeOS → Developers → Linux development environment**). Then install Node and git in the Linux terminal:

```bash
sudo apt update && sudo apt install -y nodejs npm git
```

Any other static server works too, for example `python3 -m http.server 8000`. Opening `index.html` straight from disk doesn't, because browsers block ES modules on `file://` addresses.

### Play it in the browser

The game is fully static, so GitHub Pages can host it. In the repo, go to **Settings → Pages**, set **Source** to **Deploy from a branch**, pick `claude/happy-darwin-xaypjw` and the `/ (root)` folder, then press **Save**. After a minute or two the game is at **https://nickypeakin.github.io/lmaobeans/**, and every push to that branch updates it.

On the website, **Play** matches you with other people who are playing right now, and party codes let you play with friends (see [Playing online on the website](#playing-online-on-the-website)). Your RP and MMR are kept in your browser. Friend lists and the shared leaderboard need Claude, so they only work in the Claude artifact.

The empty `.nojekyll` file tells Pages to serve the files as they are, without running them through Jekyll.

## Controls

Play with a keyboard and mouse, a game controller or a touchscreen. The hints on screen follow whichever one you used last.

| Action | Keyboard and mouse | Controller | Touch |
| --- | --- | --- | --- |
| Move | WASD / arrow keys | Left stick | Drag on the left side (a stick appears under your thumb) |
| Look | Mouse (click to lock the pointer, or hold and drag) | Right stick | Drag on the right side |
| Turn the camera | Q / E | LB / RB | |
| Jump | Space | A | **Jump** button |
| Bellyflop | Space again in the air | A again in the air | **Jump** again in the air |
| Dive / tackle | Shift or left click | B, X or right trigger | **Dive** button |
| Start the lobby now | Enter | Y | **Start now** button |
| Skip a round's intro | Space or click | A | Tap |
| Switch who you watch | Space or click | A | Tap |
| Pause | Esc / P | Start | ❚❚ button |
| Mute | M | Back / Select | 🔊 button |

With a controller, **A** also presses **Play** on the menu, **Resume** when paused and the main button on the results screen. Controllers use the browser's standard layout (Xbox and PlayStation pads both work; press a button once so the browser notices it).

Tips:
- Dive while you're in the air to stretch a jump.
- Press jump twice to bellyflop: you belly-smack the floor with a thwack and bump nearby peanuts aside. Press jump again to get up quicker.
- The camera swings over (or under) signs above the course so they don't block your view. If you'd rather it stayed put, turn off **Camera: look past signs** in Settings (the ⚙️ button), or **Look past signs** in the pause menu.
- Diving into another peanut knocks them over.
- You can stand on other players' heads.

## The main lobby

The main menu is a simple studio. Your peanut stands big in the middle on a slowly turning platform, against a soft violet-to-pink backdrop with a few jelly beans drifting far behind. When friends join your party, little platforms pop up beside yours and their peanuts stand on them. The camera keeps everyone in the clear part of the screen: centred when you're on your own, beside a panel when one is open, and pulled back to fit the whole party.

- **Player card** (top left): your name, rank badge, progress to the next division, RP, MMR and wins. Click it to open your full card: your rank now, your peak rank (the highest you've reached), the ladder of tiers with both marked, your MMR, ranked matches, wins and win rate, and **Your records**.
- **Shop** (with your Beans next to it): spend Beans on cosmetics. See [Beans and the Shop](#beans-and-the-shop).
- **Customize**: change your name, color and hat, and pick the skin, face, back and trail you wear from the ones you own. Your peanut updates as you go. **Get more in the Shop** takes you to the Shop.
- **Practice**: play any of the twelve maps on its own against bots (the cards mark the ones only Ranked or only Unranked shows play), with no RP won or lost. You get the field you'd usually have by that round (24 peanuts in a race, 16 in survival, 8 in a final). After the round, **Try again**, **Pick another map** or go back to the menu.
- **Friends** (called **Online** on the website): your party and its code, friend requests, friends and who's online right now. On the website: your connection, your party and who's online. **Play with friends**, under the Play button, opens it at the party.
- **Leaderboard**: every player's rank, RP and MMR, sorted by RP.
- **How to play**: the rounds, the controls and the ranked rules.
- **Mode and Play** (bottom right): choose Unranked or Ranked, then play.
- **Version badge** (bottom left, or under the menu buttons on a phone): the version you're running. A green dot and **Latest version** mean you're up to date. If a newer version has come out, it turns yellow and says so: press **Update** to load it. **What's new** lists what changed in your version.

### Beans and the Shop

Beans are the game's money. You start with 200, and every show you play pays more when your show ends, whether you won it or got knocked out. Practice doesn't pay.

| You | Beans |
| --- | --- |
| Played a show | 15 |
| Got through a round | 25 each |
| Won the crown | 75 |
| Played your first show of the day | 50 extra |

The results screen shows what you earned and your new total.

The Shop sells 44 cosmetics of five kinds:

- **Hats**: 12 to buy, from a traffic cone to a royal crown. The 8 hats from before stay free.
- **Skins**: patterns on your shell, like racing stripes, zebra, galaxy, lava or solid gold.
- **Faces**: shades, a mustache, a monocle, heart glasses, a visor and more.
- **Backs**: a backpack, a balloon, a turtle shell, a cape, angel wings, a jetpack or dragon wings.
- **Trails**: bubbles, sparkles, confetti, fire or a rainbow behind you when you run and jump.

Each item is Common, Rare, Epic or Legendary, and costs more the rarer it is. Click anything to try it on your peanut (it turns round to show off backs), then press **Buy** and it goes straight on. Three **Daily deals** are 30% off, and they change at midnight. Your party and players online see what you're wearing.

Your Beans and what you've bought are saved in your browser, like your records. They don't move to another browser or device.

### Personal records

Your best on each map is saved in your browser, and it counts in every mode: shows (Ranked or Unranked), party matches and practice.

- **Races**: your best time to the finish, your best place, and how often you qualified.
- **Survival**: how often you lasted to the end.
- **Finals**: how many times you grabbed the Golden Star, and your fastest grab.

Beat a best and the game cheers it as a **New personal best!** The player card also counts the shows you've played to the end and your crowns (shows won). The practice cards show your best on each map.

### Leaderboard

The leaderboard needs the game opened in Claude, where it's shared by everyone who can play that copy. You get on it once you've played a ranked match. Only your name, color, hat, RP, MMR, wins and match count are shared. Anywhere else, the board shows only you.

## Playing online on the website

Anyone who opens **https://nickypeakin.github.io/lmaobeans/** can play with anyone else who has it open. There's nothing to sign up for.

- **Quick Play**: press **Play** and the game spends about 8 seconds looking for other people who pressed Play in the same mode (Ranked or Unranked). Whoever started looking first hosts, and up to 4 of you drop into the same 24-peanut show, with bots in the other spots. Press **Start now** to stop looking and go, or **Cancel**. If nobody turns up, you play with bots as usual.
- **Party codes**: press **Play with friends** (under Play), then **Make a party**. You get a 6-character code like `K7P-Q2M`. Friends press Play with friends, type the code and press **Join**. You can also **Copy link** and send that: opening it brings them straight in, and pasting it into the code box works too. The leader picks the mode and presses Play, the same as a party in Claude (see below).
- **Online now**: the Online tab lists who else has the game open. The party leader can **Invite** them.
- **Go offline**: turns online play off (remembered in your browser). Play then starts a show with bots straight away. **Go online** turns it back on.

How it works: the game talks to two free public MQTT servers (`broker.emqx.io` and `broker.hivemq.com`) over secure WebSockets, using topics under `lmaobeans/v1/`. It stays connected to both and sends everything to each, numbering every message so the second copy is thrown away. That way two friends play together as long as they can both reach one of the servers, even if one server is down or blocked on someone's network. (Before v20 the game used whichever server answered first, so friends could end up on different servers without seeing each other.) Each player repeats their presence every few seconds, and a party match is kept in step the same way as in Claude: the leader's game hosts it. The code is in `src/relay.js`.

Things to know:
- The server is public, so anyone can read what goes through it: your name, color, hat, the cosmetics you're wearing, RP and where your peanut is. Use a nickname, not your real name. Your browser keeps a random player id so other players can tell you apart; nothing else about you is sent.
- Players aren't verified the way they are in Claude, so someone could pretend to be someone else. It's a game, so the worst they can do is mess about in a match.
- Some school, work and public networks block the servers. If both are blocked, the Online tab says it can't connect, and you play with bots. If only one is, it says you're connected to 1 of 2: you'll meet friends who can reach that one.
- It's a free service with no promises: if it's down, the game carries on offline.
- Online play only runs on the website (or a local copy opened with `?online`). The Claude artifact keeps using Claude's own connection, with friends and the shared leaderboard.

## Friends and parties (in Claude)

Friends and parties work when the game is open in Claude. Everyone who plays needs to be able to open that copy of the game (share it from the Share menu).

- **Adding friends**: the Friends tab lists everyone who has the game open right now under **Online now**. You can also add people from the Leaderboard with **+**. Once you've both added each other, you're friends. Requests you get show up with a badge on the Friends tab.
- **Parties**: press **Play with friends**, then **Make a party**, and tell friends the party code. They press Play with friends, type it and press **Join** (they don't need to be on your friend list). Or invite an online friend from the Friends tab: they get an invite with **Join** and **Not now**. A party holds up to 4 players, and your party's peanuts stand next to yours on the menu stage. The leader can remove anyone.
- **Queueing together**: the leader picks Ranked or Unranked and presses Play. Everyone in the party drops into the same lobby and plays the same 24-peanut match, with bots filling the other spots. In Ranked, the bots match the highest-ranked player in the party, and each player gains or loses their own RP and MMR.
- **Leaving**: leave a party from the party strip above the Play button or from the Friends tab. The leader can remove players. If someone quits a party match, a bot takes over their peanut. If the leader quits, the match ends for everyone with no MMR lost.

The leader's game hosts the match: it runs the bots, the rules and the meteors, and shares them through Claude's live room. Each player's own peanut runs on their own screen, so controls feel instant. A party match keeps going while you have the pause menu open. Only your name, color, hat, RP and the people you've added are saved for friends.

## Ranked and Unranked

Pick a mode in the main lobby before you play.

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
| Race (round 1) | Qualify +15, plus +15 / +12 / +10 for 1st / 2nd / 3rd, +6 for top 5, +3 for top 10. Miss the cut: +1 per checkpoint reached. |
| Survival (round 2) | Survive +25, or +2 for each player you outlasted. |
| Final | Grab the Golden Star +80, or +10 for making the final. |

How ranks work:
- Bronze to Diamond each have four divisions, IV to I.
- You can drop a division but never a whole tier.
- Rivals are matched to your tier and MMR, so they get tougher as you climb.
- RP is applied as you earn it, so quitting mid-match keeps the entry cost and whatever you've earned so far.

MMR is a skill rating, separate from RP. It starts at 1000 and changes after every ranked match. The change depends on how far you got compared with what was expected against that lobby. You can gain RP and still lose MMR if a strong lobby was expected to go badly for you and went worse. Leaving a ranked match early counts as a loss for MMR.

Where your rank is saved:
- Played inside Claude, your rank is saved privately to your Claude account.
- Anywhere else, it's saved in your browser.

The rules and numbers live in `src/ranked.js`.

## The lobby

After you hit **Play** you land in the lobby, a plaza where you can run around while the other players drop in. Ride the merry-go-round cake in the middle up to its star, use the bounce pads (one launches you onto the lookout tower), practise jumping the spinner, and try a bellyflop off the diving board onto the jelly. When all 24 players are in, a short countdown starts Round 1. Press **Enter** (**Y** on a controller, **Start now** on a touchscreen) to skip the wait.

## The rounds

Every show has three rounds. Each round's map is picked at random when the show starts: one of the two maps both modes share, or the map only that mode has (Ranked and Unranked each have their own race, survival map and final). In a party, everyone gets the same maps.

**Round 1: race.** The top 16 qualify. Once you qualify, the camera switches to the racers still on the course.

Fall off in a race or a final and you're put back at your last checkpoint. There's one every stretch of the course (10 on Wobble Run, 9 on Sundae Split, 5 on Gearworks, 7 on Toybox Trek, 6 on Summit Star, 5 on Cloud Climb, 5 on Comet Causeway, 3 on Pillow Peak), and the game says **Checkpoint!** when you reach one.
- **Wobble Run**: get past three spinners, a punch bridge, sliding platforms over the goo, Boulder Hill, three turntables and the Piston Hop, then ride the bounce pad up to the finish.
- **Sundae Split**: squeeze through the gaps in the sliding wafer walls, then pick a path at the split (hop the bobbing scoops on the left or jump the spinners on the beam on the right). Bounce up the three-step ladder, cross the rocking bridge and get past the pop-up pegs to the finish.
- **Gearworks** (Ranked only): climb the turning cogs, run the backwards belt under the swinging hammers, slip past the windmills on the bridge, time your hops across the swinging gondolas, jump the clock's long hand and climb the gear stairs to the finish.
- **Toybox Trek** (Unranked only): hop the toy blocks, cross six lanes of toy-car traffic, dodge the spinning tops, cross the marble run (marbles roll along the tracks between three narrow walkways), time the pop-up punches in the alley, climb the turning ring stacker, play the xylophone down the scale under the mallets and bounce off the drums to the finish.

**Round 2: survival.** Stay on until half the field is gone or the timer runs out (75s, or 80s on Syrup Surge).
- **Meteor Mayhem**: meteors crack the tiled island and the edges keep crumbling away.
- **Puck Panic**: giant pucks slide round an ice rink and bump you off. The floor drops out in patterns (stripes, halves, rings and more) that flash red first, then comes back. The edge crumbles in four times, and a fourth puck drops in at 30s.
- **Syrup Surge** (Ranked only): pancake stacks of different heights stand in a plate that floods with syrup five times. Climb as it rises, and get off any pancake that starts to wobble before it flips you. After the last rise, the tall stacks keep flipping.
- **Popcorn Pan** (Unranked only): patches of kernels glow orange, then pop and fling whoever is standing on them into the air, leaving holes for a few seconds. The edge of the pan burns away four times.

**Round 3: the final.** First to grab the Golden Star wins. If time runs out, whoever is closest to it wins.
- **Summit Star**: climb the bumper ramp, cross the hammer bridge and the floating blocks, then grab the star on the summit.
- **Cloud Climb**: jump the rolling bars, ride the lifts up three floors, time the snap bridge (its pieces slide away and back) and get past the orbiting bumpers to the star.
- **Comet Causeway** (Ranked only): hop the bobbing moons, dodge the comet shower, slip through the sliding asteroids and ride the gravity pads up to the star.
- **Pillow Peak** (Unranked only): duck the swinging pillows, slip between the sliding pillow walls, ride the shaking duvet and bounce up the trampolines to the star, with two pillows circling it.

If you're eliminated, you can keep spectating or head back to the menu. Your name, color, hat, cosmetics and mute setting are saved in your browser.

## Project layout

```
index.html            page shell, HUD and menus
style.css             UI styling
server.js             tiny local server for `npm start` (no dependencies)
version.json          the newest version number, its date and what's new (read by the version badge)
vendor/               three.js r170 (MIT, see THREE_LICENSE)
src/
  main.js             entry point
  game.js             tournament flow, rounds, camera and HUD wiring
  physics.js          sphere-vs-box/cylinder/sphere collisions, moving platforms
  character.js        peanut model (two-lobed shell, arms, legs), movement, tackles
  cosmetics.js        the Shop's catalog and how each hat, skin, face, back and trail is built
  wallet.js           Beans, what you own, daily deals and what a show pays (saved in the browser)
  shop.js             the Shop panel: item pictures, try-on, buying
  ai.js               bot brains (racing, gap jumping, hazard timing, survival)
  camera.js           third-person camera that dodges walls and signs
  input.js            keyboard and mouse, game controllers and touch controls
  records.js          personal bests on each map (saved in the browser)
  health.js           checks the 3D view really shows, says why if not
  viewguard.js        keeps the 3D view visible if an extension hides canvases
  version.js          the menu's version badge and update check
  audio.js            synthesized sound effects and music (WebAudio)
  particles.js        instanced puffs, sparks and confetti
  env.js              sky, clouds, goo sea and decorations
  materials.js        shared materials and canvas-generated textures
  ranked.js           ranked tiers, RP and MMR rules, badges, saving, leaderboard
  net.js              online presence, friends, invites, parties and Quick Play
  relay.js            website online play: a small MQTT client for a public relay
  netmatch.js         keeps a party match in step (host state, puppets, hits)
  names.js, ui.js, utils.js
  levels/
    level.js          base class and building helpers
    menuStage.js      the studio behind the main menu
    lobby.js          pre-game lobby plaza
    wobbleRun.js      round 1 (race)
    sundaeSplit.js    round 1 (race)
    gearworks.js      round 1 (race, Ranked only)
    toyboxTrek.js     round 1 (race, Unranked only)
    meteorMayhem.js   round 2 (survival)
    puckPanic.js      round 2 (survival)
    syrupSurge.js     round 2 (survival, Ranked only)
    popcornPan.js     round 2 (survival, Unranked only)
    summitStar.js     round 3 (final)
    cloudClimb.js     round 3 (final)
    cometCauseway.js  round 3 (final, Ranked only)
    pillowPeak.js     round 3 (final, Unranked only)
```

### Adding a map

1. Subclass `Level` and give it a `static title` and a one-line `static blurb` (shown on its practice card).
2. Build the course with `this.box(...)` and `this.cyl(...)`. Pass `poseAt(t, pos, quat)` to make a piece move. Bots can query future poses, which is how they time their jumps. Because moving pieces depend only on the clock, party players see them in the same place without sending anything over the network.
3. Fill in `spawns`, `waypoints` and `checkpoints`. A final also needs `starPos` and a `star` mesh. A survival map needs `tileAt`, `solidTiles`, `pointDanger` and `meteorDanger` for the bots.
4. Add it to its round in `ROUNDS` in `src/game.js`: the `maps` list for both modes, or `ranked` / `unranked` for a map only that mode plays. Add it to the import map in `index.html` too.

### Publishing an update

`index.html` stamps every script with a version number (`?v=22`) through its import map, so players' browsers fetch fresh files instead of cached ones. When you publish changes:

1. Bump the number everywhere in `index.html` (it appears once per script, plus `style.css`), and add any new module to the import map.
2. Set the same number in `version.json`, with the date and a short list of what's new. Anyone still on an older version sees the badge turn yellow with an **Update** button.

## Debug URL options

- `?auto` lets a bot drive your character, so you can watch a whole tournament hands-free.
- `?speed=2` runs the simulation at 2× speed.
- `?map=sundae-split` always plays that map in its round (the map's name in lower case, with dashes). Ignored in party matches.
- `?round=2` starts the show at round 2 (or 3), so you can try a map without playing the rounds before it. Ignored in party matches.
- `?lowfps` draws only every 12th frame, for running several copies at once in automated tests.
- `?diag` shows the 3D-view check's details (graphics chip, frames drawn, sampled pixels) even when nothing is wrong.
- `?lowgfx` starts in low graphics for this visit only. The **Graphics** setting in Settings (the ⚙️ button) keeps it on.
- `?online` turns on website online play (the public relay) on a local copy.
- `?relay=ws://127.0.0.1:8883` uses an MQTT broker on this computer instead of the public ones, for testing (only `localhost` or `127.0.0.1` addresses are accepted). Separate several with commas to test players who reach different servers.
- `?party=<code>` joins that party once connected. Party links use this.
- `window.__game` exposes the game object in the browser console.
