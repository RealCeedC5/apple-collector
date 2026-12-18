/* Apple Collector - pixel particles, floating text, screen shake, wipes. */
(function (root) {
  'use strict';
  var AC = (root.AC = root.AC || {});

  function Effects() {
    this.particles = [];
    this.texts = [];
    this.shakeTime = 0;
    this.shakeMag = 0;
    this.enabledShake = true;
    this.tick = 0;
  }

  // Burst of square particles. Particles have a fake height (z) so they hop
  // up and fall back onto the board, which reads well from a top-down view.
  Effects.prototype.burst = function (x, y, colors, count, opts) {
    opts = opts || {};
    var speed = opts.speed || 1.6;
    var up = opts.up != null ? opts.up : 2.2;
    for (var i = 0; i < count; i++) {
      var a = Math.random() * Math.PI * 2;
      var s = speed * (0.35 + Math.random() * 0.65);
      var life = (opts.life || 0.6) * (0.6 + Math.random() * 0.6);
      this.particles.push({
        x: x,
        y: y,
        z: opts.z || 0,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s * 0.75,
        vz: up * (0.5 + Math.random() * 0.8),
        g: opts.gravity != null ? opts.gravity : 0.18,
        drag: opts.drag || 0.96,
        life: life,
        max: life,
        color: colors[(Math.random() * colors.length) | 0],
        size: opts.size || (Math.random() < 0.3 ? 2 : 1),
        bounce: opts.bounce != null ? opts.bounce : 0.35
      });
    }
    if (this.particles.length > 600) this.particles.splice(0, this.particles.length - 600);
  };

  // A ring of sparkles that drift upwards (collection)
  Effects.prototype.sparkle = function (x, y, colors, count) {
    for (var i = 0; i < count; i++) {
      var a = (i / count) * Math.PI * 2;
      this.particles.push({
        x: x + Math.cos(a) * 4,
        y: y + Math.sin(a) * 3,
        z: 4,
        vx: Math.cos(a) * 1.3,
        vy: Math.sin(a) * 0.9,
        vz: 1.2 + Math.random(),
        g: 0.05,
        drag: 0.93,
        life: 0.7,
        max: 0.7,
        color: colors[i % colors.length],
        size: i % 3 === 0 ? 2 : 1,
        bounce: 0
      });
    }
  };

  Effects.prototype.text = function (str, x, y, color, outline) {
    this.texts.push({ str: str, x: x, y: y, life: 1.0, max: 1.0, color: color || '#fff1d6', outline: outline || '#2b170b' });
  };

  Effects.prototype.shake = function (mag, time) {
    if (!this.enabledShake) return;
    this.shakeMag = Math.max(this.shakeMag, mag);
    this.shakeTime = Math.max(this.shakeTime, time || 0.2);
  };

  Effects.prototype.offset = function () {
    if (this.shakeTime <= 0) return { x: 0, y: 0 };
    var m = Math.ceil(this.shakeMag * Math.min(1, this.shakeTime * 6));
    return { x: Math.round((Math.random() * 2 - 1) * m), y: Math.round((Math.random() * 2 - 1) * m) };
  };

  Effects.prototype.clear = function () {
    this.particles.length = 0;
    this.texts.length = 0;
    this.shakeTime = 0;
  };

  Effects.prototype.update = function (dt) {
    var k = dt * 60;
    this.tick++;
    for (var i = this.particles.length - 1; i >= 0; i--) {
      var p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      var dr = Math.pow(p.drag, k);
      p.vx *= dr;
      p.vy *= dr;
      p.x += p.vx * k;
      p.y += p.vy * k;
      p.vz -= p.g * k;
      p.z += p.vz * k;
      if (p.z < 0) {
        p.z = 0;
        p.vz = -p.vz * p.bounce;
        p.vx *= 0.7;
        p.vy *= 0.7;
      }
    }
    for (var j = this.texts.length - 1; j >= 0; j--) {
      var t = this.texts[j];
      t.life -= dt;
      t.y -= 18 * dt;
      if (t.life <= 0) this.texts.splice(j, 1);
    }
    if (this.shakeTime > 0) this.shakeTime -= dt;
    else this.shakeMag = 0;
  };

  Effects.prototype.draw = function (ctx) {
    for (var i = 0; i < this.particles.length; i++) {
      var p = this.particles[i];
      // blink out during the last third of life (pixel-style fade)
      if (p.life < p.max * 0.3 && (this.tick + i) % 2 === 0) continue;
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x), Math.round(p.y - p.z), p.size, p.size);
    }
    for (var j = 0; j < this.texts.length; j++) {
      var t = this.texts[j];
      if (t.life < 0.25 && this.tick % 4 < 2) continue;
      var img = AC.Sprites.text(t.str, t.color, t.outline);
      ctx.drawImage(img, Math.round(t.x - img.width / 2), Math.round(t.y - 6));
    }
  };

  AC.Effects = Effects;

  // ------------------------------------------------------------------
  // Pixel diamond wipe used between screens.
  // ------------------------------------------------------------------
  function Transition(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.active = false;
    this.t = 0;
    this.phase = 'idle';
    this.onMid = null;
    this.onEnd = null;
    this.duration = 0.32;
  }

  Transition.prototype.run = function (onMid, onEnd) {
    if (this.active) {
      // a wipe is already running: just chain the new action at its middle
      var prevMid = this.onMid;
      if (this.phase === 'in') {
        this.onMid = function () {
          if (prevMid) prevMid();
          if (onMid) onMid();
        };
      } else if (onMid) onMid();
      return;
    }
    this.active = true;
    this.phase = 'in';
    this.t = 0;
    this.onMid = onMid;
    this.onEnd = onEnd;
    this.canvas.style.pointerEvents = 'auto';
  };

  Transition.prototype.update = function (dt) {
    if (!this.active) return;
    this.t += dt / this.duration;
    if (this.phase === 'in' && this.t >= 1) {
      this.t = 0;
      this.phase = 'out';
      var mid = this.onMid;
      this.onMid = null;
      if (mid) mid();
    } else if (this.phase === 'out' && this.t >= 1) {
      this.active = false;
      this.phase = 'idle';
      this.canvas.style.pointerEvents = 'none';
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      var end = this.onEnd;
      this.onEnd = null;
      if (end) end();
    }
    this.draw();
  };

  Transition.prototype.draw = function () {
    var ctx = this.ctx;
    var W = this.canvas.width;
    var H = this.canvas.height;
    ctx.clearRect(0, 0, W, H);
    if (!this.active) return;
    var cell = 16;
    var cols = W / cell;
    var rows = H / cell;
    var p = this.phase === 'in' ? this.t : 1 - this.t;
    ctx.fillStyle = '#2b170b';
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) {
        var delay = (c + r) / (cols + rows);
        var s = Math.max(0, Math.min(1, p * 2 - delay));
        if (s <= 0) continue;
        // a pixel diamond that grows until it fills its whole cell
        var half = s * cell;
        var cx = c * cell + cell / 2;
        var cy = r * cell + cell / 2;
        if (s >= 1) {
          ctx.fillRect(c * cell, r * cell, cell, cell);
        } else {
          for (var k = 0; k < cell / 2; k++) {
            var w = Math.min(cell, Math.round((half - k) * 2));
            if (w <= 0) break;
            ctx.fillRect(Math.round(cx - w / 2), cy - k - 1, w, 1);
            ctx.fillRect(Math.round(cx - w / 2), cy + k, w, 1);
          }
        }
      }
    }
  };

  AC.Transition = Transition;
})(window);
