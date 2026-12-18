/* Apple Collector - game controller: boot, main loop, state machine. */
(function (root) {
  'use strict';
  var AC = (root.AC = root.AC || {});
  var C = AC.CONFIG;

  var JUICE = {
    a: ['#ff6b5a', '#d8383a', '#9e1f30', '#fff4e6'],
    g: ['#9ad850', '#69b33c', '#d6f590', '#fcffe8'],
    G: ['#ffd24a', '#e2a42b', '#fff1a0', '#ffffff']
  };
  var SPARKS = ['#ffd84a', '#fff3a0', '#ffffff', '#ffb347'];
  var WOOD_CHIPS = ['#e8c07e', '#c68f4c', '#8f5a2e'];
  var CONFETTI = ['#ffd84a', '#ff6b5a', '#8ad24f', '#5aa8ff', '#fff1d6', '#ff5fa2'];

  var LEVEL_STATES = { playing: 1, paused: 1, won: 1, lost: 1 };

  var Game = {
    state: 'loading',
    returnTo: 'menu', // where "back" from settings leads
    world: null,
    demo: null,
    levelNum: 0,
    acc: 0,
    last: 0,
    timers: [],
    loops: {},
    ghost: { x: 192, y: 112, down: false, mode: 'idle', target: null, rest: 30, t: 0 },

    boot: function () {
      var self = this;
      AC.Save.load();
      AC.UI.init(this);
      AC.Audio.init();
      AC.Audio.sfxOn = AC.Save.setting('sfx');
      AC.Audio.musicOn = AC.Save.setting('music');

      this.canvas = document.getElementById('board');
      this.renderer = new AC.Renderer(this.canvas);
      this.fx = new AC.Effects();
      this.fx.enabledShake = AC.Save.setting('shake');
      this.wipe = new AC.Transition(document.getElementById('wipe'));
      AC.Input.init(this.canvas, {
        down: function () {
          if (self.state === 'playing') AC.UI.showStartHint(false);
        },
        key: function (k) {
          return self.onKey(k);
        }
      });

      document.addEventListener('visibilitychange', function () {
        if (document.hidden) {
          if (self.state === 'playing') self.pause();
          if (AC.Audio.ctx && AC.Audio.ctx.state === 'running') AC.Audio.ctx.suspend().catch(function () {});
          if (AC.Audio.musicEl) AC.Audio.musicEl.pause();
        } else {
          if (AC.Audio.ctx && AC.Audio.unlocked) AC.Audio.ctx.resume().catch(function () {});
          if (AC.Audio.musicEl && AC.Audio.musicOn && AC.Audio.unlocked) AC.Audio.musicEl.play().catch(function () {});
        }
      });

      var prog = { img: 0, snd: 0 };
      var upd = function () {
        AC.UI.setLoad(prog.img * 0.6 + prog.snd * 0.4);
      };
      var fontReady = document.fonts && document.fonts.load
        ? Promise.race([
          document.fonts.load('8px "Press Start 2P"').catch(function () {}),
          new Promise(function (r) {
            setTimeout(r, 3000);
          })
        ])
        : Promise.resolve();

      this.frameBound = this.frame.bind(this);
      root.requestAnimationFrame(this.frameBound);

      Promise.all([
        AC.Assets.load(function (p) {
          prog.img = p;
          upd();
        }),
        AC.Audio.load(function (p) {
          prog.snd = p;
          upd();
        }).catch(function () {}),
        fontReady
      ]).then(function () {
        AC.Sprites.clearTextCache();
        self.loops.magnet = AC.Audio.loop('magnet');
        self.loops.roll = AC.Audio.loop('roll');
        self.startDemo();
        self.wipe.run(function () {
          self.state = 'menu';
          AC.UI.show('menu');
        });
      }).catch(function (err) {
        AC.UI.loadError(err && err.message);
      });
    },

    // ------------------------------------------------------------ loop
    frame: function (ts) {
      var dt = this.last ? Math.min(0.1, (ts - this.last) / 1000) : 1 / 60;
      this.last = ts;
      var w = this.activeWorld();

      if (w && this.simulating()) {
        this.acc += dt * 1000;
        var n = 0;
        while (this.acc >= C.STEP_MS && n < C.MAX_STEPS) {
          if (w === this.demo) this.updateGhost();
          else this.feedPointer(w);
          w.step();
          this.acc -= C.STEP_MS;
          n++;
        }
        if (n >= C.MAX_STEPS) this.acc = 0;
      }

      this.fx.update(dt);
      this.wipe.update(dt);
      this.updateTimers(dt);

      if (w) {
        if (this.renderer.world !== w) this.renderer.buildStatic(w);
        var inLevel = w === this.world;
        this.renderer.draw(w, this.fx, {
          showRadius: inLevel ? AC.Save.setting('radius') : true,
          pointer: inLevel && this.state !== 'paused' ? AC.Input.pointer : null
        });
      }
      if (this.world && LEVEL_STATES[this.state]) {
        AC.UI.updateHUD(this.world.collected, this.world.total, this.world.time);
      }
      this.updateLoops();
      root.requestAnimationFrame(this.frameBound);
    },

    activeWorld: function () {
      if (this.world && (LEVEL_STATES[this.state] || (this.state === 'settings' && this.returnTo === 'pause'))) return this.world;
      return this.demo;
    },

    simulating: function () {
      var s = this.state;
      if (s === 'playing' || s === 'won' || s === 'lost') return true;
      return s === 'menu' || s === 'levels' || (s === 'settings' && this.returnTo === 'menu');
    },

    feedPointer: function (w) {
      var P = AC.Input.pointer;
      w.pointer.x = P.x;
      w.pointer.y = P.y;
      w.pointer.down = this.state === 'playing' && P.down;
    },

    later: function (sec, fn) {
      this.timers.push({ t: sec, fn: fn });
    },

    updateTimers: function (dt) {
      for (var i = this.timers.length - 1; i >= 0; i--) {
        var t = this.timers[i];
        t.t -= dt;
        if (t.t <= 0) {
          this.timers.splice(i, 1);
          t.fn();
        }
      }
    },

    updateLoops: function () {
      var mag = this.loops.magnet;
      var roll = this.loops.roll;
      if (!mag || !roll) return;
      var w = this.world;
      if (!w || (this.state !== 'playing' && this.state !== 'won' && this.state !== 'lost')) {
        mag.update(0, 1);
        roll.update(0, 1);
        return;
      }
      var pull = 0;
      var count = 0;
      var speed = 0;
      for (var i = 0; i < w.apples.length; i++) {
        var a = w.apples[i];
        if (a.state !== 'alive') continue;
        if (a.attract > 0.05) {
          pull += a.attract;
          count++;
        }
        speed += a.speed;
      }
      if (w.pointer.down) mag.update(Math.min(0.45, 0.12 + pull * 0.22), 0.85 + Math.min(0.5, count * 0.12));
      else mag.update(0, 1);
      roll.update(Math.min(0.42, speed * 0.035), 0.8 + Math.min(0.7, speed * 0.05));
    },

    // ------------------------------------------------------- menu demo
    startDemo: function () {
      var self = this;
      this.demo = new AC.World(AC.DEMO_LEVEL, { demo: true });
      this.demo.on(function (type, d, w) {
        self.onWorldEvent(type, d, w);
      });
    },

    updateGhost: function () {
      var g = this.ghost;
      var w = this.demo;
      var bk = w.basket;
      g.t++;
      var move = function (tx, ty, sp) {
        var dx = tx - g.x;
        var dy = ty - g.y;
        var d = Math.sqrt(dx * dx + dy * dy);
        if (d > sp) {
          g.x += (dx / d) * sp;
          g.y += (dy / d) * sp;
        } else {
          g.x = tx;
          g.y = ty;
        }
        return d;
      };
      if (g.mode === 'idle' || !g.target || (g.target.state !== 'alive' && g.mode !== 'rest')) {
        var alive = w.aliveApples();
        g.down = false;
        if (alive.length) {
          g.target = alive[Math.floor(Math.random() * alive.length)];
          g.mode = 'seek';
          g.t = 0;
        } else {
          move(192, 112, 1);
        }
      }
      if (g.mode === 'seek' && g.target) {
        if (move(g.target.x, g.target.y, 2.4) < 6) {
          g.mode = 'carry';
          g.down = true;
          g.t = 0;
        }
      } else if (g.mode === 'carry') {
        var d = move(bk.x, bk.y, 1.7);
        if (d < 22 || g.t > 420 || (g.target && g.target.state !== 'alive')) {
          g.down = false;
          g.mode = 'rest';
          g.rest = 50;
        }
      } else if (g.mode === 'rest') {
        g.rest--;
        if (g.rest <= 0) g.mode = 'idle';
      }
      w.pointer.x = g.x;
      w.pointer.y = g.y;
      w.pointer.down = g.down;
    },

    // ------------------------------------------------------------ levels
    startLevel: function (n) {
      var self = this;
      n = Math.max(1, Math.min(AC.LEVELS.length, n));
      if (!AC.Save.isUnlocked(n)) return;
      this.wipe.run(function () {
        self.loadLevel(n);
      });
    },

    loadLevel: function (n) {
      var self = this;
      if (this.world) this.world.destroy();
      var def = AC.LEVELS[n - 1];
      this.levelNum = n;
      this.world = new AC.World(def);
      this.world.on(function (type, d, w) {
        self.onWorldEvent(type, d, w);
      });
      this.renderer.buildStatic(this.world);
      this.fx.clear();
      this.timers.length = 0;
      this.acc = 0;
      AC.Input.release();
      this.state = 'playing';
      this.returnTo = 'menu';
      AC.UI.hideScreens();
      AC.UI.showHUD(true);
      AC.UI.setHUDLevel(n, def, this.world.total);
      AC.UI.showBanner(n, def);
      AC.UI.showStartHint(true);
      AC.Audio.duck(false);
      AC.Audio.play('start', { volume: 0.7 });
    },

    restart: function () {
      if (this.levelNum) this.startLevel(this.levelNum);
    },

    pause: function () {
      if (this.state !== 'playing') return;
      this.state = 'paused';
      AC.Input.release();
      AC.UI.show('pause');
      AC.Audio.duck(true);
    },

    resume: function () {
      if (this.state !== 'paused') return;
      this.state = 'playing';
      AC.Input.release();
      this.acc = 0;
      AC.UI.hideScreens();
      AC.Audio.duck(false);
    },

    toMenu: function () {
      var self = this;
      this.wipe.run(function () {
        self.leaveLevel();
        self.state = 'menu';
        self.returnTo = 'menu';
        AC.UI.show('menu');
      });
    },

    toLevels: function () {
      var self = this;
      this.wipe.run(function () {
        self.leaveLevel();
        self.state = 'levels';
        self.returnTo = 'menu';
        AC.UI.show('levels');
      });
    },

    leaveLevel: function () {
      AC.UI.showHUD(false);
      AC.Audio.duck(false);
      this.timers.length = 0;
      this.fx.clear();
      if (this.world) {
        this.world.destroy();
        this.world = null;
      }
    },

    openSettings: function () {
      this.returnTo = this.state === 'paused' ? 'pause' : 'menu';
      this.state = 'settings';
      AC.UI.show('settings');
    },

    closeSettings: function () {
      if (this.returnTo === 'pause') {
        this.state = 'paused';
        AC.UI.show('pause');
      } else {
        this.state = 'menu';
        AC.UI.show('menu');
      }
    },

    setSetting: function (k, v) {
      AC.Save.setSetting(k, v);
      if (k === 'sfx') AC.Audio.setSfx(v);
      if (k === 'music') AC.Audio.setMusic(v);
      if (k === 'shake') this.fx.enabledShake = v;
      AC.UI.syncSettings();
    },

    toggleAllSound: function () {
      var on = !(AC.Save.setting('sfx') || AC.Save.setting('music'));
      this.setSetting('sfx', on);
      this.setSetting('music', on);
    },

    action: function (name) {
      switch (name) {
        case 'play':
          this.startLevel(AC.Save.nextLevel());
          break;
        case 'levels':
          if (this.state === 'menu') {
            this.state = 'levels';
            AC.UI.show('levels');
          } else this.toLevels();
          break;
        case 'menu':
          if (this.state === 'levels') {
            this.state = 'menu';
            AC.UI.show('menu');
          } else this.toMenu();
          break;
        case 'settings':
          this.openSettings();
          break;
        case 'back':
          this.closeSettings();
          break;
        case 'pause':
          this.pause();
          break;
        case 'resume':
          this.resume();
          break;
        case 'restart':
          this.restart();
          break;
        case 'next':
          if (this.levelNum < AC.LEVELS.length) this.startLevel(this.levelNum + 1);
          else this.toMenu();
          break;
        case 'toggle-sfx':
          this.setSetting('sfx', !AC.Save.setting('sfx'));
          break;
        case 'toggle-music':
          this.setSetting('music', !AC.Save.setting('music'));
          break;
        case 'reset':
          if (AC.UI.isResetArmed()) {
            AC.Save.resetProgress();
            AC.UI.disarmReset();
            AC.Audio.play('lose', { volume: 0.5 });
            AC.UI.el['btn-reset'].textContent = 'DONE';
          } else AC.UI.armReset();
          break;
      }
    },

    onKey: function (k) {
      var key = k.length === 1 ? k.toLowerCase() : k;
      var s = this.state;
      if (key === 'Escape' || key === 'p') {
        if (s === 'playing') this.pause();
        else if (s === 'paused') this.resume();
        else if (s === 'settings') this.closeSettings();
        else if (s === 'levels') this.action('menu');
        else return false;
        AC.Audio.play('click');
        return true;
      }
      if (key === 'r' && LEVEL_STATES[s]) {
        this.restart();
        return true;
      }
      if (key === 'm') {
        this.toggleAllSound();
        return true;
      }
      if (key === 'Enter' || key === ' ') {
        if (document.activeElement && document.activeElement.tagName === 'BUTTON') return false;
        if (s === 'won' && AC.UI.current === 'win') this.action('next');
        else if (s === 'lost' && AC.UI.current === 'lose') this.restart();
        else if (s === 'menu') this.action('play');
        else return false;
        AC.Audio.play('click');
        return true;
      }
      return false;
    },

    // ---------------------------------------------------- world events
    onWorldEvent: function (type, d, w) {
      var demo = w === this.demo;
      var fx = this.fx;
      var A = AC.Audio;
      var pan = d.x != null ? (d.x / (C.BOARD_W / 2) - 1) * 0.6 : 0;
      var loud = !demo;
      switch (type) {
        case 'start':
          AC.UI.showStartHint(false);
          break;
        case 'hit': {
          if (demo) return;
          var s = d.speed;
          if (d.kind === 'apple') {
            if (s > 0.9) A.play('tok', { volume: Math.min(1, s / 5), rate: 0.9 + Math.random() * 0.25, pan: pan });
          } else if (d.kind === 'rubber') {
            if (s > 0.8) A.play('bounce', { volume: Math.min(1, s / 4) * 0.8, rate: 0.9 + Math.random() * 0.2, pan: pan });
          } else if (d.kind === 'ball') {
            A.play('bounce', { volume: 0.6, rate: 1.35, pan: pan });
          } else if (s > 0.9) {
            A.play(Math.random() < 0.5 ? 'knock1' : 'knock2', { volume: Math.min(1, s / 6), rate: 0.85 + Math.random() * 0.3, pan: pan, minGap: 25 });
          }
          if (s > 4.5 && d.kind !== 'apple') {
            fx.shake(Math.min(3, s / 3), 0.16);
            fx.burst(d.x, d.y, WOOD_CHIPS, 5, { speed: 1.2, up: 1.6 });
          } else if (s > 5 && d.kind === 'apple') {
            fx.shake(1.5, 0.12);
          }
          break;
        }
        case 'bump':
          if (loud) A.play('boing', { pan: pan, rate: 0.95 + Math.random() * 0.1 });
          fx.burst(d.x, d.y, ['#ff5fa2', '#ffc2dc', '#fff1e0'], demo ? 4 : 8, { speed: 1.8, up: 1.8 });
          if (loud) fx.shake(1.5, 0.1);
          break;
        case 'collect': {
          var bk = w.basket;
          if (loud) {
            A.play('collect', { rate: 1 + (d.count - 1) * 0.07 });
            fx.text(d.count >= d.total ? 'ALL!' : d.count + '/' + d.total, bk.x, bk.y - 20, '#ffd84a');
            AC.UI.popApples();
          }
          fx.sparkle(bk.x, bk.y - 2, SPARKS.concat(JUICE[d.apple.type].slice(0, 2)), demo ? 8 : 14);
          break;
        }
        case 'landed':
          fx.burst(w.basket.x, w.basket.y, ['#f2cd8c', '#c98a45', '#fff1d6'], 4, { speed: 0.8, up: 1.4 });
          break;
        case 'fall':
          if (loud) A.play('fall', { pan: pan });
          fx.burst(d.x, d.y, ['#3a200f', '#6e4321', '#8f5a2e'], 6, { speed: 0.8, up: 1.2 });
          break;
        case 'pop':
          if (loud) A.play('pop', { pan: pan });
          fx.burst(d.x, d.y, JUICE[d.apple.type], 24, { speed: 2.3, up: 2.6, life: 0.8 });
          fx.burst(d.x, d.y, ['#4fa02f', '#2f6b1f'], 3, { speed: 1.5, up: 3 });
          if (loud) fx.shake(3, 0.25);
          break;
        case 'swallow':
          if (loud) A.play('swallow', { pan: pan });
          fx.burst(d.x, d.y, ['#b38bff', '#6a3fa0', '#f0e0ff'], 12, { speed: 1.4, up: 1.5 });
          if (loud) fx.shake(2, 0.3);
          break;
        case 'plug':
          if (loud) {
            A.play('knock1', { rate: 0.6 });
            fx.text('BRIDGE!', d.x, d.y - 12, '#8ad24f');
            fx.shake(2, 0.2);
          }
          fx.burst(d.x, d.y, WOOD_CHIPS.concat(['#3a200f']), 10, { speed: 1.4, up: 2 });
          break;
        case 'swallowCrate':
          if (loud) A.play('swallow', { rate: 1.3, volume: 0.6 });
          break;
        case 'spawn':
          fx.sparkle(d.apple.x, d.apple.y, ['#fff1d6', '#ffd84a'], 6);
          break;
        case 'win':
          this.onWin(w);
          break;
        case 'lose':
          this.onLose(d.kind);
          break;
      }
    },

    onWin: function (w) {
      var self = this;
      var n = this.levelNum;
      var def = AC.LEVELS[n - 1];
      var time = Math.round(w.time * 10) / 10;
      var stars = time <= def.par[0] ? 3 : time <= def.par[1] ? 2 : 1;
      var rec = AC.Save.recordWin(n, time, stars);
      this.state = 'won';
      AC.Input.release();
      this.later(0.55, function () {
        AC.Audio.play('win');
        self.fx.burst(w.basket.x, w.basket.y - 6, CONFETTI, 46, { speed: 2.8, up: 3.6, life: 1.3, gravity: 0.12 });
      });
      this.later(1.5, function () {
        if (self.state !== 'won') return;
        AC.Audio.duck(true);
        AC.UI.showWin({
          time: time,
          stars: stars,
          best: rec.best,
          newBest: rec.newBest,
          prevBest: rec.prevBest,
          par: def.par,
          isLast: n >= AC.LEVELS.length
        });
      });
    },

    onLose: function (kind) {
      var self = this;
      this.state = 'lost';
      AC.Input.release();
      this.later(1.1, function () {
        if (self.state !== 'lost') return;
        AC.Audio.play('lose');
        AC.Audio.duck(true);
        AC.UI.showLose(kind);
      });
    }
  };

  AC.Game = Game;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      Game.boot();
    });
  } else {
    Game.boot();
  }
})(window);
