/* Apple Collector - shared configuration and tuning values. */
(function (root) {
  'use strict';
  var AC = (root.AC = root.AC || {});

  AC.CONFIG = {
    // Native pixel resolution. Everything is drawn at this size and scaled
    // up with nearest-neighbour filtering.
    STAGE_W: 384,
    STAGE_H: 240,
    HUD_H: 16,
    BOARD_W: 384,
    BOARD_H: 224,
    TILE: 16,
    COLS: 24,
    ROWS: 14,

    STEP_MS: 1000 / 60, // fixed physics step
    MAX_STEPS: 5, // max physics steps per rendered frame
    MAX_SPEED: 9, // px per step, prevents tunnelling

    // Mouse / touch attraction ("the magnet")
    ATTRACT: {
      radius: 64, // reach in px
      maxSpeed: 5.4, // fastest an apple is pulled (px / step)
      speedGain: 0.15, // desired speed per px of distance
      response: 0.16, // how quickly velocity bends toward the cursor
      minFalloff: 0.18, // strength at the edge of the reach
      secondary: 0.1, // pull on apples other than the grabbed one
      secondarySpeed: 1.3 // they never get dragged faster than this
    },

    // Apple varieties. weight scales how hard they are to pull.
    APPLES: {
      a: { kind: 'red', row: 0, r: 6.3, density: 0.0016, frictionAir: 0.022, restitution: 0.45, weight: 1.0, points: 100 },
      g: { kind: 'green', row: 1, r: 5.3, density: 0.001, frictionAir: 0.015, restitution: 0.8, weight: 0.7, points: 150 },
      G: { kind: 'gold', row: 2, r: 8.1, density: 0.004, frictionAir: 0.034, restitution: 0.22, weight: 2.1, points: 250 }
    },

    HOLE_R: 7.2,
    BIG_HOLE_R: 14.5,
    BASKET: { collectR: 10, funnelR: 28, funnel: 0.08 },
    BLACKHOLE: { radius: 56, strength: 0.17, swallowR: 6 },
    BUMPER: { r: 8.5, kick: 6.2 },
    BALL: { r: 5.6, speed: 2.6 },
    CRATE: { size: 14 },
    ROTOR: { thickness: 6 },

    SAVE_KEY: 'appleCollector.save.v1'
  };
})(typeof window !== 'undefined' ? window : globalThis);
