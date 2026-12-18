/* Apple Collector - menus, HUD and screen management (DOM). */
(function (root) {
  'use strict';
  var AC = (root.AC = root.AC || {});
  var C = AC.CONFIG;

  function $(id) {
    return document.getElementById(id);
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function fmtTime(t) {
    if (t == null || !isFinite(t)) return '--';
    return t < 100 ? t.toFixed(1) : String(Math.floor(t));
  }

  var LOSE_TEXT = {
    fall: 'AN APPLE FELL<br>INTO A HOLE',
    pop: 'AN APPLE GOT<br>POPPED BY SPIKES',
    swallow: 'THE VOID SWALLOWED<br>AN APPLE'
  };

  var UI = {
    el: {},
    screens: {},
    current: null,
    hudCache: {},
    resetArmed: 0,

    init: function (game) {
      this.game = game;
      var el = this.el;
      ['stage', 'hud', 'hud-level', 'hud-name', 'hud-apples', 'hud-time', 'banner', 'start-hint', 'level-grid',
        'menu-stars', 'levels-stars', 'win-title', 'win-time', 'win-best', 'win-goal', 'btn-next', 'lose-reason',
        'load-fill', 'load-error', 'btn-reset', 'rotate-hint'].forEach(function (id) {
        el[id] = $(id);
      });
      var self = this;
      ['loading', 'menu', 'levels', 'settings', 'pause', 'win', 'lose'].forEach(function (n) {
        self.screens[n] = $('screen-' + n);
      });

      el.stage.addEventListener('click', function (e) {
        var t = e.target.closest('[data-action],[data-setting],[data-level]');
        if (!t || !el.stage.contains(t)) return;
        if (t.hasAttribute('data-level')) {
          var n = parseInt(t.getAttribute('data-level'), 10);
          if (AC.Save.isUnlocked(n)) {
            AC.Audio.play('confirm');
            game.startLevel(n);
          } else {
            AC.Audio.play('knock2', { rate: 0.7, volume: 0.6 });
          }
          return;
        }
        if (t.hasAttribute('data-setting')) {
          var k = t.getAttribute('data-setting');
          game.setSetting(k, !AC.Save.setting(k));
          AC.Audio.play('click');
          return;
        }
        AC.Audio.play('click');
        if (t.closest('#hud') && t.blur) t.blur();
        game.action(t.getAttribute('data-action'), t);
      });

      // a quiet tick when the mouse moves onto a button
      el.stage.addEventListener('pointerover', function (e) {
        if (e.pointerType !== 'mouse') return;
        var b = e.target.closest('button');
        if (b && b !== self.hovered && !b.classList.contains('locked')) {
          self.hovered = b;
          AC.Audio.play('tick', { volume: 0.4, minGap: 60 });
        } else if (!b) self.hovered = null;
      });

      el.banner.addEventListener('animationend', function () {
        el.banner.classList.add('hidden');
      });

      var refit = function () {
        self.fit();
      };
      root.addEventListener('resize', refit);
      root.addEventListener('orientationchange', function () {
        setTimeout(refit, 120);
      });
      if (root.visualViewport) root.visualViewport.addEventListener('resize', refit);
      this.fit();
    },

    // Scale the 384x240 stage to the window. Integer scales are used on
    // larger screens so pixels stay perfectly square.
    fit: function () {
      var vw = root.innerWidth;
      var vh = root.innerHeight;
      var hintVisible = this.el['rotate-hint'] && getComputedStyle(this.el['rotate-hint']).display !== 'none';
      var availH = vh - (hintVisible ? 56 : 0);
      var margin = 14;
      var s = Math.min((vw - margin) / C.STAGE_W, (availH - margin) / C.STAGE_H);
      // whole (or half) steps keep the pixels even on big screens
      if (s >= 2) s = s - Math.floor(s) >= 0.5 ? Math.floor(s) + 0.5 : Math.floor(s);
      s = Math.max(0.5, s);
      var left = Math.round((vw - C.STAGE_W * s) / 2);
      var top = Math.round((availH - C.STAGE_H * s) / 2);
      var st = this.el.stage.style;
      st.transform = 'scale(' + s + ')';
      st.left = left + 'px';
      st.top = Math.max(0, top) + 'px';
      document.documentElement.style.setProperty('--s', String(Math.max(1, Math.round(s))));
      this.scale = s;
    },

    setLoad: function (p) {
      this.el['load-fill'].style.width = Math.round(Math.max(0, Math.min(1, p)) * 156) + 'px';
    },

    loadError: function (msg) {
      var e = this.el['load-error'];
      e.innerHTML = 'COULD NOT LOAD THE GAME.<br>' + String(msg || '').toUpperCase().replace(/[<>&]/g, '') + '<br>PLEASE RELOAD THE PAGE.';
      e.classList.remove('hidden');
    },

    show: function (name) {
      var self = this;
      Object.keys(this.screens).forEach(function (n) {
        var s = self.screens[n];
        if (n === name) {
          s.classList.remove('hidden');
          s.classList.remove('enter');
          void s.offsetWidth;
          s.classList.add('enter');
        } else s.classList.add('hidden');
      });
      this.current = name;
      if (name === 'menu') this.refreshMenu();
      if (name === 'levels') this.buildLevelGrid();
      if (name === 'settings') this.syncSettings();
      this.hovered = null;
      var focusTarget = name && this.screens[name] && this.screens[name].querySelector('.btn-big, .lvl.current, .btn');
      if (focusTarget && document.activeElement && document.activeElement !== document.body) {
        try {
          focusTarget.focus({ preventScroll: true });
        } catch (e) {
          /* ignore */
        }
      }
    },

    hideScreens: function () {
      var self = this;
      Object.keys(this.screens).forEach(function (n) {
        self.screens[n].classList.add('hidden');
      });
      this.current = null;
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    },

    showHUD: function (on) {
      this.el.hud.classList.toggle('hidden', !on);
      this.el.stage.classList.toggle('in-level', !!on);
      if (!on) {
        this.el.banner.classList.add('hidden');
        this.el['start-hint'].classList.add('hidden');
      }
    },

    setHUDLevel: function (n, def, total) {
      this.el['hud-level'].textContent = pad2(n);
      this.el['hud-name'].textContent = def.name;
      this.hudCache = {};
      this.updateHUD(0, total, 0);
    },

    updateHUD: function (collected, total, time) {
      var a = collected + '/' + total;
      if (this.hudCache.a !== a) {
        this.hudCache.a = a;
        this.el['hud-apples'].textContent = a;
      }
      var t = fmtTime(time);
      if (this.hudCache.t !== t) {
        this.hudCache.t = t;
        this.el['hud-time'].textContent = t;
      }
    },

    popApples: function () {
      var e = this.el['hud-apples'];
      e.classList.remove('hud-pop');
      void e.offsetWidth;
      e.classList.add('hud-pop');
    },

    showBanner: function (n, def) {
      var b = this.el.banner;
      b.querySelector('.banner-lv').textContent = 'LEVEL ' + pad2(n);
      b.querySelector('.banner-name').textContent = def.name;
      var hint = b.querySelector('.banner-hint');
      hint.textContent = def.hint || '';
      hint.classList.toggle('hidden', !def.hint);
      b.classList.add('hidden');
      void b.offsetWidth;
      b.classList.remove('hidden');
    },

    showStartHint: function (on) {
      this.el['start-hint'].classList.toggle('hidden', !on);
    },

    refreshMenu: function () {
      var total = AC.LEVELS.length * 3;
      this.el['menu-stars'].textContent = AC.Save.totalStars() + '/' + total;
      var playBtn = $('btn-play');
      playBtn.textContent = AC.Save.completedCount() > 0 && AC.Save.completedCount() < AC.LEVELS.length ? 'CONTINUE' : 'PLAY';
      this.syncSoundIcons();
    },

    syncSoundIcons: function () {
      var sfx = AC.Save.setting('sfx');
      var music = AC.Save.setting('music');
      document.querySelectorAll('[data-action="toggle-sfx"] .icon').forEach(function (i) {
        i.className = 'icon ' + (sfx ? 'icon-sound-on' : 'icon-sound-off');
      });
      document.querySelectorAll('[data-action="toggle-music"] .icon').forEach(function (i) {
        i.className = 'icon ' + (music ? 'icon-music-on' : 'icon-music-off');
      });
    },

    syncSettings: function () {
      document.querySelectorAll('[data-setting]').forEach(function (b) {
        var on = AC.Save.setting(b.getAttribute('data-setting'));
        b.textContent = on ? 'ON' : 'OFF';
        b.classList.toggle('off', !on);
      });
      this.disarmReset();
      this.syncSoundIcons();
    },

    armReset: function () {
      this.resetArmed = Date.now();
      this.el['btn-reset'].textContent = 'SURE?';
    },

    disarmReset: function () {
      this.resetArmed = 0;
      this.el['btn-reset'].textContent = 'RESET';
    },

    isResetArmed: function () {
      return this.resetArmed && Date.now() - this.resetArmed < 4000;
    },

    buildLevelGrid: function () {
      var grid = this.el['level-grid'];
      var Save = AC.Save;
      var next = Save.nextLevel();
      var html = '';
      for (var i = 1; i <= AC.LEVELS.length; i++) {
        var rec = Save.record(i);
        var unlocked = Save.isUnlocked(i);
        var cls = 'lvl' + (!unlocked ? ' locked' : rec ? ' done' : '') + (unlocked && i === next && !rec ? ' current' : '');
        var title = AC.LEVELS[i - 1].name + (rec ? ' - BEST ' + fmtTime(rec.best) + 's' : unlocked ? '' : ' - LOCKED');
        html += '<button class="' + cls + '" data-level="' + i + '" title="' + title + '" aria-label="Level ' + i + ' ' + title + '">';
        html += '<span class="num">' + pad2(i) + '</span>';
        if (!unlocked) html += '<i class="icon icon-lock"></i>';
        else {
          html += '<span class="stars">';
          for (var s = 1; s <= 3; s++) html += '<i class="sstar' + (rec && rec.stars >= s ? '' : ' off') + '"></i>';
          html += '</span>';
        }
        html += '</button>';
      }
      grid.innerHTML = html;
      this.el['levels-stars'].textContent = Save.totalStars() + '/' + AC.LEVELS.length * 3;
    },

    showWin: function (info) {
      var el = this.el;
      el['win-title'].textContent = info.isLast ? 'ALL CLEAR!' : 'LEVEL CLEAR!';
      el['win-time'].textContent = fmtTime(info.time) + 's';
      el['win-best'].innerHTML = info.newBest && info.prevBest != null
        ? '<span class="new-best">NEW BEST!</span>'
        : 'BEST <span class="val">' + fmtTime(info.best) + 's</span>';
      if (info.stars >= 3) el['win-goal'].textContent = info.isLast ? 'YOU COLLECTED THEM ALL!' : 'PERFECT HARVEST!';
      else el['win-goal'].textContent = '3 STARS: UNDER ' + info.par[0] + 's';
      el['btn-next'].textContent = info.isLast ? 'MENU' : 'NEXT';
      var stars = this.screens.win.querySelectorAll('.bstar');
      stars.forEach(function (s) {
        s.className = 'bstar';
      });
      this.show('win');
      var timers = this.starTimers || [];
      timers.forEach(clearTimeout);
      this.starTimers = [];
      for (var i = 0; i < 3; i++) {
        (function (k, self) {
          self.starTimers.push(setTimeout(function () {
            if (k < info.stars) {
              stars[k].className = 'bstar on pop';
              AC.Audio.play('star', { rate: 1 + k * 0.12, minGap: 0 });
            } else {
              stars[k].className = 'bstar pop';
            }
          }, 280 + k * 260));
        })(i, this);
      }
    },

    showLose: function (kind) {
      this.el['lose-reason'].innerHTML = LOSE_TEXT[kind] || 'AN APPLE WAS LOST';
      this.show('lose');
    }
  };

  UI.fmtTime = fmtTime;
  AC.UI = UI;
})(window);
