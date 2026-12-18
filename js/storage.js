/* Apple Collector - progress + settings persistence (localStorage). */
(function (root) {
  'use strict';
  var AC = (root.AC = root.AC || {});

  function defaults() {
    return {
      v: 1,
      unlocked: 1, // highest unlocked level (1-based)
      levels: {}, // "3": { stars: 2, best: 18.4 }
      settings: { sfx: true, music: true, shake: true, radius: true }
    };
  }

  function storageAvailable() {
    try {
      var k = '__ac_test__';
      root.localStorage.setItem(k, '1');
      root.localStorage.removeItem(k);
      return true;
    } catch (e) {
      return false;
    }
  }

  var Save = {
    data: defaults(),
    available: false,

    load: function () {
      this.available = storageAvailable();
      var d = defaults();
      if (this.available) {
        try {
          var raw = root.localStorage.getItem(AC.CONFIG.SAVE_KEY);
          if (raw) {
            var parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object') {
              d.unlocked = Math.max(1, Math.min(AC.LEVELS.length, parseInt(parsed.unlocked, 10) || 1));
              if (parsed.levels && typeof parsed.levels === 'object') {
                Object.keys(parsed.levels).forEach(function (k) {
                  var rec = parsed.levels[k];
                  if (rec && typeof rec.best === 'number' && isFinite(rec.best)) {
                    d.levels[k] = { stars: Math.max(0, Math.min(3, rec.stars | 0)), best: rec.best };
                  }
                });
              }
              if (parsed.settings) {
                Object.keys(d.settings).forEach(function (k) {
                  if (typeof parsed.settings[k] === 'boolean') d.settings[k] = parsed.settings[k];
                });
              }
            }
          }
        } catch (e) {
          /* corrupted save: start fresh */
        }
      }
      this.data = d;
      return d;
    },

    persist: function () {
      if (!this.available) return;
      try {
        root.localStorage.setItem(AC.CONFIG.SAVE_KEY, JSON.stringify(this.data));
      } catch (e) {
        /* storage full or blocked - keep playing */
      }
    },

    record: function (n) {
      return this.data.levels[String(n)] || null;
    },

    isUnlocked: function (n) {
      return n <= this.data.unlocked;
    },

    // Store a completed run. Returns info for the victory screen.
    recordWin: function (n, time, stars) {
      var key = String(n);
      var prev = this.data.levels[key] || null;
      var newBest = !prev || time < prev.best;
      this.data.levels[key] = {
        stars: Math.max(stars, prev ? prev.stars : 0),
        best: prev ? Math.min(prev.best, time) : time
      };
      if (n + 1 > this.data.unlocked && n < AC.LEVELS.length) this.data.unlocked = n + 1;
      this.persist();
      return { newBest: newBest, best: this.data.levels[key].best, prevBest: prev ? prev.best : null };
    },

    totalStars: function () {
      var t = 0;
      var lv = this.data.levels;
      Object.keys(lv).forEach(function (k) {
        t += lv[k].stars || 0;
      });
      return t;
    },

    completedCount: function () {
      return Object.keys(this.data.levels).length;
    },

    // first level that has not been completed yet (or the last one)
    nextLevel: function () {
      for (var i = 1; i <= AC.LEVELS.length; i++) {
        if (!this.data.levels[String(i)] && this.isUnlocked(i)) return i;
      }
      return Math.min(this.data.unlocked, AC.LEVELS.length);
    },

    setting: function (k) {
      return !!this.data.settings[k];
    },

    setSetting: function (k, v) {
      this.data.settings[k] = !!v;
      this.persist();
    },

    resetProgress: function () {
      var settings = this.data.settings;
      this.data = defaults();
      this.data.settings = settings;
      this.persist();
    }
  };

  AC.Save = Save;
})(typeof window !== 'undefined' ? window : globalThis);
