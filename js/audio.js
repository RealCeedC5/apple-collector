/*
 * Apple Collector - audio manager.
 * Uses the Web Audio API when the files can be fetched (any web server,
 * including GitHub Pages). Falls back to <audio> elements when fetch is not
 * available (for example when index.html is opened straight from disk).
 */
(function (root) {
  'use strict';
  var AC = (root.AC = root.AC || {});

  var BASE = 'assets/audio/';
  var SFX = ['click', 'tick', 'knock1', 'knock2', 'tok', 'boing', 'bounce', 'collect', 'fall', 'pop',
    'swallow', 'start', 'star', 'win', 'lose', 'confirm', 'magnet', 'roll'];
  var MUSIC = 'music';
  var MUSIC_LOOP_END = 40.0; // exact loop length of music.mp3 in seconds

  function decode(ctx, buf) {
    return new Promise(function (resolve, reject) {
      var p = ctx.decodeAudioData(buf, resolve, reject);
      if (p && typeof p.then === 'function') p.then(resolve, reject);
    });
  }

  var Audio_ = {
    ctx: null,
    master: null,
    sfxGain: null,
    musicGain: null,
    buffers: {},
    elements: {},
    useElements: false,
    sfxOn: true,
    musicOn: true,
    musicSource: null,
    musicEl: null,
    lastPlayed: {},
    unlocked: false,

    init: function () {
      var Ctx = root.AudioContext || root.webkitAudioContext;
      if (Ctx) {
        try {
          this.ctx = new Ctx();
          this.master = this.ctx.createGain();
          this.master.gain.value = 0.9;
          this.master.connect(this.ctx.destination);
          this.sfxGain = this.ctx.createGain();
          this.sfxGain.connect(this.master);
          this.musicGain = this.ctx.createGain();
          this.musicGain.gain.value = 0.32;
          this.musicGain.connect(this.master);
        } catch (e) {
          this.ctx = null;
        }
      }
      var self = this;
      var unlock = function () {
        self.unlock();
      };
      ['pointerdown', 'keydown', 'touchend'].forEach(function (ev) {
        root.addEventListener(ev, unlock, { passive: true });
      });
    },

    load: function (onProgress) {
      var self = this;
      var names = SFX.concat([MUSIC]);
      var done = 0;
      var tick = function () {
        done++;
        if (onProgress) onProgress(done / names.length);
      };
      var canFetch = this.ctx && typeof root.fetch === 'function' && root.location.protocol !== 'file:';
      if (!canFetch) {
        this.useElements = true;
        names.forEach(function (n) {
          self.elements[n] = self.makeElement(n);
          tick();
        });
        return Promise.resolve();
      }
      return Promise.all(names.map(function (n) {
        var url = BASE + n + (n === MUSIC ? '.mp3' : '.wav');
        return root.fetch(url)
          .then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.arrayBuffer();
          })
          .then(function (ab) {
            return decode(self.ctx, ab);
          })
          .then(function (buf) {
            self.buffers[n] = buf;
          })
          .catch(function () {
            self.elements[n] = self.makeElement(n);
          })
          .then(tick);
      })).then(function () {
        // the player may have clicked while we were still loading
        if (self.unlocked && self.musicOn) self.startMusic();
      });
    },

    makeElement: function (n) {
      try {
        var el = new root.Audio(BASE + n + (n === MUSIC ? '.mp3' : '.wav'));
        el.preload = 'auto';
        return el;
      } catch (e) {
        return null;
      }
    },

    unlock: function () {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(function () {});
      }
      if (!this.unlocked) {
        this.unlocked = true;
        if (this.musicOn) this.startMusic();
      }
    },

    setSfx: function (on) {
      this.sfxOn = !!on;
      if (!on) this.silenceLoops();
    },

    setMusic: function (on) {
      this.musicOn = !!on;
      if (on) this.startMusic();
      else this.stopMusic();
    },

    // name, { volume, rate, pan, minGap }
    play: function (name, opts) {
      if (!this.sfxOn) return;
      opts = opts || {};
      var now = performance.now();
      var gap = opts.minGap != null ? opts.minGap : 35;
      if (this.lastPlayed[name] && now - this.lastPlayed[name] < gap) return;
      this.lastPlayed[name] = now;
      var vol = opts.volume != null ? opts.volume : 1;
      var buf = this.buffers[name];
      if (buf && this.ctx && this.ctx.state === 'running') {
        try {
          var src = this.ctx.createBufferSource();
          src.buffer = buf;
          src.playbackRate.value = opts.rate || 1;
          var g = this.ctx.createGain();
          g.gain.value = vol;
          src.connect(g);
          var tail = g;
          if (opts.pan != null && this.ctx.createStereoPanner) {
            var p = this.ctx.createStereoPanner();
            p.pan.value = Math.max(-1, Math.min(1, opts.pan));
            g.connect(p);
            tail = p;
          }
          tail.connect(this.sfxGain);
          src.start();
        } catch (e) {
          /* ignore */
        }
        return;
      }
      var el = this.elements[name];
      if (el && this.unlocked) {
        try {
          var c = el.cloneNode();
          c.volume = Math.max(0, Math.min(1, vol));
          c.playbackRate = opts.rate || 1;
          var pr = c.play();
          if (pr && pr.catch) pr.catch(function () {});
        } catch (e) {
          /* ignore */
        }
      }
    },

    // Continuous loop whose volume / pitch can be changed every frame.
    loop: function (name) {
      var self = this;
      var handle = { volume: 0, rate: 1, node: null, gain: null, el: null };
      handle.update = function (vol, rate) {
        vol = self.sfxOn ? Math.max(0, Math.min(1, vol)) : 0;
        rate = rate || 1;
        if (self.ctx && self.buffers[name]) {
          if (!handle.node && vol > 0.001 && self.ctx.state === 'running') {
            handle.gain = self.ctx.createGain();
            handle.gain.gain.value = 0;
            handle.gain.connect(self.sfxGain);
            handle.node = self.ctx.createBufferSource();
            handle.node.buffer = self.buffers[name];
            handle.node.loop = true;
            handle.node.connect(handle.gain);
            handle.node.start();
          }
          if (handle.node) {
            var t = self.ctx.currentTime;
            handle.gain.gain.setTargetAtTime(vol, t, 0.05);
            handle.node.playbackRate.setTargetAtTime(rate, t, 0.05);
          }
        } else if (self.elements[name] && self.unlocked) {
          if (!handle.el) {
            handle.el = self.elements[name].cloneNode();
            handle.el.loop = true;
          }
          handle.el.volume = vol;
          if (vol > 0.01 && handle.el.paused) {
            var pr = handle.el.play();
            if (pr && pr.catch) pr.catch(function () {});
          } else if (vol <= 0.01 && !handle.el.paused) {
            handle.el.pause();
          }
        }
      };
      handle.stop = function () {
        if (handle.node) {
          try {
            handle.node.stop();
          } catch (e) {
            /* ignore */
          }
          handle.node.disconnect();
          handle.gain.disconnect();
          handle.node = null;
        }
        if (handle.el) handle.el.pause();
      };
      this._loops = this._loops || [];
      this._loops.push(handle);
      return handle;
    },

    silenceLoops: function () {
      (this._loops || []).forEach(function (h) {
        h.update(0, 1);
      });
    },

    startMusic: function () {
      if (!this.musicOn || !this.unlocked) return;
      if (this.buffers[MUSIC] && this.ctx) {
        if (this.musicSource) return;
        var self = this;
        var go = function () {
          if (self.musicSource || !self.musicOn) return;
          var src = self.ctx.createBufferSource();
          src.buffer = self.buffers[MUSIC];
          src.loop = true;
          src.loopStart = 0;
          src.loopEnd = Math.min(MUSIC_LOOP_END, src.buffer.duration);
          src.connect(self.musicGain);
          src.start();
          self.musicSource = src;
        };
        if (this.ctx.state === 'running') go();
        else this.ctx.resume().then(go).catch(function () {});
      } else if (this.elements[MUSIC]) {
        var el = this.elements[MUSIC];
        el.loop = true;
        el.volume = 0.3;
        var pr = el.play();
        if (pr && pr.catch) pr.catch(function () {});
        this.musicEl = el;
      }
    },

    stopMusic: function () {
      if (this.musicSource) {
        try {
          this.musicSource.stop();
        } catch (e) {
          /* ignore */
        }
        this.musicSource.disconnect();
        this.musicSource = null;
      }
      if (this.musicEl) this.musicEl.pause();
    },

    // Duck the music a little while menus like pause are open.
    duck: function (on) {
      if (this.musicGain && this.ctx) {
        this.musicGain.gain.setTargetAtTime(on ? 0.14 : 0.32, this.ctx.currentTime, 0.15);
      } else if (this.musicEl) {
        this.musicEl.volume = on ? 0.12 : 0.3;
      }
    }
  };

  AC.Audio = Audio_;
})(window);
