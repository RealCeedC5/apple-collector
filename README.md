# 🍎 Apple Collector

A cozy **pixel-art physics puzzle game** for the browser. Hold your magnet near an apple to pull it, let go to fling it, and roll every apple into the wicker basket without losing one to holes, spikes or black holes.

**▶ Play:** https://realceedc5.github.io/apple-collector/ (once GitHub Pages is switched on, see below)

![Gameplay](screenshots/gameplay.png)

| Main menu | Level select |
|---|---|
| ![Menu](screenshots/menu.png) | ![Levels](screenshots/levels.png) |

## How to play

- **Hold** the mouse button (or touch the screen) near an apple. The magnet locks onto the closest apple and pulls it toward the cursor.
- **Move** to steer it. Apples near the edge of the magnet's reach feel only a weak tug.
- **Release** to let go. Apples keep their momentum, so you can fling them.
- Get **every apple** into the basket. Losing one apple ends the run.
- Finish fast for **3 stars**. Your best time for each level is saved.

### Controls

| Action | Mouse / keyboard | Touch |
|---|---|---|
| Pull an apple | Hold left button | Hold finger |
| Pause / resume | `Esc` or `P` | ⏸ button |
| Restart level | `R` | ⟳ button |
| Mute / unmute everything | `M` | Settings |
| Next level / retry | `Enter` | Buttons |

## Features

- **24 handcrafted levels** that introduce one new mechanic at a time
- **Matter.js physics**: momentum, friction, collisions, bounces, crates you can push
- **Three apple types**:
  - 🍎 Red: balanced
  - 🍏 Green: light and very bouncy
  - 🌟 Gold: heavy and slow to pull
- **Obstacles**: wooden walls, narrow gaps, holes, chasms, spikes, black holes, bumpers, bouncy rubber walls, rotating barriers, moving blocks, bouncing balls and pushable crates (push one into a chasm to build a bridge)
- **Stars, timer, best times and unlocks**, saved in `localStorage`
- **Menus**: main menu with an auto-playing demo, level select, settings, pause menu, level-complete screen and game-over screen
- **Pixel-perfect rendering** at a native 384×240 resolution, scaled up with nearest-neighbour filtering (whole or half steps on large screens)
- **Effects**: pixel particles, juice splashes, sparkles, floating text, screen shake on hard hits, pixel diamond-wipe transitions
- **Chiptune audio**: rolling and magnet-hum loops, wood knocks, bumper boings, a collection chime, jingles and a looping background tune
- **Desktop and mobile**: mouse, touch and keyboard. On phones, play in landscape for the biggest board.

## Levels

| # | Name | New idea |
|---|---|---|
| 1 | First Pick | Pull apples with the magnet |
| 2 | Let It Roll | Momentum and flinging |
| 3 | Around the Bend | Narrow passages |
| 4 | Mind the Gap | Holes |
| 5 | Green and Gold | Light and heavy apples |
| 6 | Sharp Turns | Spikes |
| 7 | Boing! | Bumpers |
| 8 | Crate Escape | Crates and chasms |
| 9 | Sliding Doors | Moving blocks |
| 10 | Windmill | Rotating barriers |
| 11 | Event Horizon | Black holes |
| 12 | Rubber Room | Rubber walls |
| 13–24 | Picket Fence → Grand Harvest | Harder mixes of everything, plus bouncing balls |

## Deploy to GitHub Pages

The game is fully static: no build step, no backend and no external requests. Every path is relative, so it also works from a subfolder such as `https://<user>.github.io/apple-collector/`.

1. Push this repository to GitHub (already done for `RealCeedC5/apple-collector`).
2. On GitHub, open the repository's **Settings → Pages**.
3. Under **Build and deployment → Source**, choose **Deploy from a branch**.
4. Pick the **`main`** branch and the **`/ (root)`** folder, then click **Save**.
5. Wait about a minute. The game will be live at `https://realceedc5.github.io/apple-collector/`.

Every new push to `main` redeploys the site automatically. The empty `.nojekyll` file tells Pages to serve the files exactly as they are.

### วิธีเปิด GitHub Pages (ภาษาไทย)

1. เข้าไปที่ repo บน GitHub แล้วเปิด **Settings → Pages**
2. ที่ **Source** เลือก **Deploy from a branch**
3. เลือก branch **`main`** และโฟลเดอร์ **`/ (root)`** แล้วกด **Save**
4. รอประมาณ 1 นาที จากนั้นเล่นได้ที่ `https://realceedc5.github.io/apple-collector/`

## Run locally

Any static file server works. For example:

```bash
cd apple-collector
python3 -m http.server 8000
# then open http://localhost:8000
```

Opening `index.html` straight from disk also works, but audio then falls back to simpler `<audio>` playback, so a local server is recommended.

## Project structure

```
apple-collector/
├── index.html              # page, screens and HUD markup
├── favicon.png
├── css/style.css           # pixel UI (buttons, panels, HUD, scaling)
├── js/
│   ├── lib/matter.min.js   # Matter.js 0.20.0 (bundled locally)
│   ├── config.js           # resolution and physics tuning
│   ├── levels.js           # the 24 level maps and the map parser
│   ├── storage.js          # localStorage progress and settings
│   ├── audio.js            # Web Audio manager with an <audio> fallback
│   ├── sprites.js          # image loading and crisp pixel text
│   ├── effects.js          # particles, floating text, shake, wipes
│   ├── physics.js          # Matter.js world and game rules
│   ├── render.js           # board renderer
│   ├── input.js            # mouse, touch and keyboard input
│   ├── ui.js               # menus, HUD, level grid, scaling
│   └── main.js             # boot, game loop and state machine
├── assets/
│   ├── sprites/            # apples, basket, obstacles, icons, cursor
│   ├── backgrounds/        # wood floor and tablecloth
│   ├── audio/              # sound effects (.wav) and music (.mp3)
│   └── fonts/              # Press Start 2P (OFL)
├── tools/
│   ├── generate_sprites.py # regenerates every sprite
│   └── generate_audio.py   # regenerates every sound and the music
└── screenshots/
```

### Making new levels

Levels are 24×14 ASCII maps in `js/levels.js`. The legend is at the top of the file. Common symbols:

- `#` wall, `=` rubber wall
- `a`, `g`, `G` red, green and gold apples
- `U` basket
- `o` hole, `O` big hole, `~` chasm
- `^` spikes, `*` bumper, `@` black hole
- `x` crate, `b` bouncing ball

Rotating barriers and moving blocks go in each level's `objects` list. `par` sets the times needed for 3 stars and 2 stars.

### Regenerating the art and sound

All sprites and sounds are original and generated by the two scripts in `tools/`:

```bash
pip install pillow numpy
python3 tools/generate_sprites.py
python3 tools/generate_audio.py   # needs ffmpeg for music.mp3
```

## Credits

- Physics: [Matter.js](https://brm.io/matter-js/) by Liam Brummitt, MIT License (`js/lib/MATTER-LICENSE.txt`)
- Font: [Press Start 2P](https://fonts.google.com/specimen/Press+Start+2P) by CodeMan38, SIL Open Font License 1.1 (`assets/fonts/OFL-PressStart2P.txt`)
- All pixel art, sound effects and music were made for this game by the scripts in `tools/`.
