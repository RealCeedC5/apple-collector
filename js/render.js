/* Apple Collector - board renderer (native 384x224 canvas, pixel exact). */
(function (root) {
  'use strict';
  var AC = (root.AC = root.AC || {});
  var C = AC.CONFIG;
  var T = C.TILE;
  var TILE = AC.TILE;

  var PILE = [[0, 1], [-6, 1], [6, 1], [-3, -1], [3, -1], [-9, -1], [9, -1], [0, -2], [-6, -3], [6, -3], [-3, -4], [3, -4]];
  var SPARKLE_CYCLE = 240;

  // integer points of a circle, ordered by angle (for dashed rings)
  function circlePoints(R) {
    var pts = [];
    var x = R;
    var y = 0;
    var err = 1 - R;
    var raw = [];
    while (x >= y) {
      raw.push([x, y], [y, x], [-y, x], [-x, y], [-x, -y], [-y, -x], [y, -x], [x, -y]);
      y++;
      if (err < 0) err += 2 * y + 1;
      else {
        x--;
        err += 2 * (y - x) + 1;
      }
    }
    var seen = {};
    raw.forEach(function (p) {
      var k = p[0] + ',' + p[1];
      if (!seen[k]) {
        seen[k] = true;
        pts.push(p);
      }
    });
    pts.sort(function (a, b) {
      return Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0]);
    });
    return pts;
  }

  function hash2(c, r) {
    var n = (c * 374761393 + r * 668265263) >>> 0;
    n = ((n ^ (n >>> 13)) * 1274126177) >>> 0;
    return n % 997;
  }

  function Renderer(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;
    this.staticLayer = document.createElement('canvas');
    this.staticLayer.width = C.BOARD_W;
    this.staticLayer.height = C.BOARD_H;
    this.moverCache = {};
    this.ring = circlePoints(C.ATTRACT.radius);
    this.bhRings = {};
    this.world = null;
  }

  Renderer.prototype.buildStatic = function (world) {
    this.world = world;
    var img = AC.Assets.img;
    var g = this.staticLayer.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, C.BOARD_W, C.BOARD_H);
    g.drawImage(img.floor, 0, 0);
    var tiles = world.tiles;
    var r, c;

    // chasms
    for (r = 0; r < C.ROWS; r++) {
      for (c = 0; c < C.COLS; c++) {
        if (tiles[r][c] === TILE.CHASM) this.drawChasm(g, tiles, c, r);
      }
    }
    // holes
    world.holes.forEach(function (h) {
      var im = h.big ? img.holeBig : img.hole;
      g.drawImage(im, Math.round(h.x - im.width / 2), Math.round(h.y - im.height / 2));
    });

    // soft drop shadows below / right of walls
    var sh = document.createElement('canvas');
    sh.width = C.BOARD_W;
    sh.height = C.BOARD_H;
    var sg = sh.getContext('2d');
    sg.fillStyle = '#000';
    for (r = 0; r < C.ROWS; r++) {
      for (c = 0; c < C.COLS; c++) {
        var t = tiles[r][c];
        if (t === TILE.WALL || t === TILE.RUBBER) sg.fillRect(c * T + 3, r * T + 4, T, T);
      }
    }
    g.globalAlpha = 0.24;
    g.drawImage(sh, 0, 0);
    g.globalAlpha = 1;

    // walls (autotiled by same-material neighbours)
    for (r = 0; r < C.ROWS; r++) {
      for (c = 0; c < C.COLS; c++) {
        var code = tiles[r][c];
        if (code !== TILE.WALL && code !== TILE.RUBBER) continue;
        var same = function (cc, rr) {
          if (rr < 0 || cc < 0 || rr >= C.ROWS || cc >= C.COLS) return true;
          return tiles[rr][cc] === code;
        };
        var mask = (same(c, r - 1) ? 1 : 0) | (same(c + 1, r) ? 2 : 0) | (same(c, r + 1) ? 4 : 0) | (same(c - 1, r) ? 8 : 0);
        var row = code === TILE.RUBBER ? 1 : 0;
        g.drawImage(img.walls, mask * 16, row * 16, 16, 16, c * T, r * T, 16, 16);
      }
    }
  };

  Renderer.prototype.drawChasm = function (g, tiles, c, r) {
    var x = c * T;
    var y = r * T;
    var isCh = function (cc, rr) {
      if (rr < 0 || cc < 0 || rr >= C.ROWS || cc >= C.COLS) return false;
      return tiles[rr][cc] === TILE.CHASM;
    };
    g.fillStyle = '#160b05';
    g.fillRect(x, y, T, T);
    if (!isCh(c, r - 1)) {
      g.fillStyle = '#4a2a14';
      g.fillRect(x, y, T, 4);
      g.fillStyle = '#3a200f';
      g.fillRect(x, y + 4, T, 3);
      g.fillStyle = '#2b170b';
      for (var k = 2; k < T; k += 5) g.fillRect(x + k, y + 1, 1, 6);
      g.fillStyle = '#3a2212';
      g.fillRect(x, y, T, 1);
    }
    if (!isCh(c, r + 1)) {
      g.fillStyle = '#e8c07e';
      g.fillRect(x, y + T - 1, T, 1);
    }
    g.fillStyle = '#3a2212';
    if (!isCh(c - 1, r)) g.fillRect(x, y, 1, T);
    if (!isCh(c + 1, r)) g.fillRect(x + T - 1, y, 1, T);
  };

  Renderer.prototype.moverCanvas = function (w, h) {
    var key = w + 'x' + h;
    if (this.moverCache[key]) return this.moverCache[key];
    var cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    var g = cv.getContext('2d');
    var vertical = h > w;
    g.fillStyle = '#9a6a3a';
    g.fillRect(0, 0, w, h);
    // planks
    g.fillStyle = '#7f5530';
    var i;
    if (vertical) for (i = 8; i < h; i += 8) g.fillRect(1, i, w - 2, 1);
    else for (i = 8; i < w; i += 8) g.fillRect(i, 1, 1, h - 2);
    // bevel
    g.fillStyle = '#d29a5c';
    g.fillRect(1, 1, w - 2, 1);
    g.fillRect(1, 1, 1, h - 4);
    g.fillStyle = '#5c3719';
    g.fillRect(1, h - 4, w - 2, 3);
    g.fillRect(w - 2, 1, 1, h - 2);
    // hazard stripes on both ends
    var drawStripes = function (sx, sy, sw, sh) {
      for (var yy = 0; yy < sh; yy++) {
        for (var xx = 0; xx < sw; xx++) {
          g.fillStyle = ((xx + yy) >> 1) % 2 ? '#2b170b' : '#ffd84a';
          g.fillRect(sx + xx, sy + yy, 1, 1);
        }
      }
    };
    if (vertical) {
      drawStripes(2, 2, w - 4, 3);
      drawStripes(2, h - 7, w - 4, 3);
    } else {
      drawStripes(2, 2, 3, h - 6);
      drawStripes(w - 5, 2, 3, h - 6);
    }
    // rivets
    g.fillStyle = '#c6ced8';
    var rv = [[3, 6], [w - 5, 6], [3, h - 9], [w - 5, h - 9]];
    if (!vertical) rv = [[7, 4], [w - 9, 4], [7, h - 6], [w - 9, h - 6]];
    rv.forEach(function (p) {
      g.fillRect(p[0], p[1], 2, 2);
    });
    // outline
    g.fillStyle = '#2b170b';
    g.fillRect(0, 0, w, 1);
    g.fillRect(0, h - 1, w, 1);
    g.fillRect(0, 0, 1, h);
    g.fillRect(w - 1, 0, 1, h);
    this.moverCache[key] = cv;
    return cv;
  };

  // chunky pixel bar (rotating barrier) drawn by stamping octagons
  Renderer.prototype.drawBar = function (ctx, cx, cy, ang, len, shadow) {
    var c = Math.cos(ang);
    var s = Math.sin(ang);
    var half = len / 2;
    var t, x, y;
    var ox = shadow ? 2 : 0;
    var oy = shadow ? 3 : 0;
    ctx.fillStyle = shadow ? '#000' : '#2b170b';
    for (t = -half; t <= half; t += 1) {
      x = Math.round(cx + c * t) + ox;
      y = Math.round(cy + s * t) + oy;
      ctx.fillRect(x - 3, y - 2, 6, 4);
      ctx.fillRect(x - 2, y - 3, 4, 6);
    }
    if (shadow) return;
    ctx.fillStyle = '#c0523a';
    for (t = -half + 1; t <= half - 1; t += 1) {
      x = Math.round(cx + c * t);
      y = Math.round(cy + s * t);
      ctx.fillRect(x - 2, y - 1, 4, 2);
      ctx.fillRect(x - 1, y - 2, 2, 4);
    }
    ctx.fillStyle = '#f08a5f';
    for (t = -half + 1; t <= half - 1; t += 1) {
      x = Math.round(cx + c * t);
      y = Math.round(cy + s * t);
      ctx.fillRect(x - 1, y - 2, 1, 1);
    }
    // end caps
    ctx.fillStyle = '#ffd84a';
    [half - 2, -half + 2].forEach(function (tt) {
      ctx.fillRect(Math.round(cx + c * tt) - 1, Math.round(cy + s * tt) - 1, 2, 2);
    });
  };

  Renderer.prototype.bhRing = function (radius) {
    if (!this.bhRings[radius]) this.bhRings[radius] = circlePoints(Math.round(radius));
    return this.bhRings[radius];
  };

  Renderer.prototype.draw = function (world, fx, view) {
    var ctx = this.ctx;
    var img = AC.Assets.img;
    var Spr = AC.Sprites;
    var f = world.frame;
    var i, a;

    ctx.fillStyle = '#2b170b';
    ctx.fillRect(0, 0, C.BOARD_W, C.BOARD_H);
    var off = fx ? fx.offset() : { x: 0, y: 0 };
    ctx.save();
    ctx.translate(off.x, off.y);
    ctx.drawImage(this.staticLayer, 0, 0);

    // spikes (with an occasional glint)
    var tiles = world.tiles;
    for (var r = 0; r < C.ROWS; r++) {
      for (var c = 0; c < C.COLS; c++) {
        if (tiles[r][c] !== TILE.SPIKES) continue;
        var glint = (f + hash2(c, r)) % SPARKLE_CYCLE < 8 ? 1 : 0;
        ctx.drawImage(img.spikes, glint * 16, 0, 16, 16, c * T, r * T, 16, 16);
      }
    }

    // crates sinking into / plugging holes and chasms
    for (i = 0; i < world.sinking.length; i++) {
      var s = world.sinking[i];
      if (s.kind === 'void') {
        var vt = Math.min(1, s.t / 30);
        if (vt < 1 && s.t % 2 === 0) {
          var sx = s.x + (s.tx - s.x) * vt;
          var sy = s.y + (s.ty - s.y) * vt;
          var sz = Math.max(2, Math.round(16 * (1 - vt)));
          ctx.drawImage(img.crate, 0, 0, 16, 16, Math.round(sx - sz / 2), Math.round(sy - sz / 2), sz, sz);
        }
        continue;
      }
      var st = Math.min(1, s.t / 10);
      var px = s.x + (s.tx - s.x) * st;
      var py = s.y + (s.ty - s.y) * st;
      ctx.drawImage(img.crate, Math.round(px) - 8, Math.round(py) - 8);
      ctx.fillStyle = 'rgba(30,14,4,' + (0.15 + st * 0.3).toFixed(2) + ')';
      ctx.fillRect(Math.round(px) - 8, Math.round(py) - 8, 16, 16);
    }

    // black holes + their pull radius
    for (i = 0; i < world.blackholes.length; i++) {
      var bh = world.blackholes[i];
      var pts = this.bhRing(bh.radius);
      ctx.fillStyle = 'rgba(150,110,230,0.45)';
      var rot = (f >> 2) % 8;
      for (var k = 0; k < pts.length; k++) {
        if ((k + rot) % 8 !== 0) continue;
        ctx.fillRect(bh.x + pts[k][0], bh.y + pts[k][1], 1, 1);
      }
      Spr.drawCentered(ctx, img.blackhole, Math.floor(f / 5) % 8, 40, 40, bh.x, bh.y);
    }

    // basket (back layer, pile, incoming apples, front layer)
    var bk = world.basket;
    var bo = bk.bounce > 6 ? 1 : bk.bounce > 3 ? -1 : 0;
    var bx = Math.round(bk.x);
    var by = Math.round(bk.y) + bo;
    ctx.globalAlpha = 0.25;
    ctx.drawImage(img.appleShadows, 2 * 24, 0, 24, 24, bx - 12 + 2, by + 4, 24, 24);
    ctx.globalAlpha = 1;
    ctx.drawImage(img.basket, 0, 0, 38, 34, bx - 19, by - 13, 38, 34);
    for (i = 0; i < bk.pile.length; i++) {
      var pp = PILE[i % PILE.length];
      Spr.drawApple(ctx, C.APPLES[bk.pile[i]].row, 6, bx + pp[0], by + pp[1] + (i >= PILE.length ? -2 : 0));
    }
    for (i = 0; i < world.apples.length; i++) {
      a = world.apples[i];
      if (a.state !== 'collecting') continue;
      var ct = a.anim / 16;
      Spr.drawApple(ctx, a.cfg.row, ct < 0.4 ? 0 : ct < 0.75 ? 5 : 6, a.x, a.y);
    }
    ctx.drawImage(img.basket, 38, 0, 38, 34, bx - 19, by - 13, 38, 34);

    // shadows of everything that stands on the board
    ctx.globalAlpha = 0.26;
    for (i = 0; i < world.bumpers.length; i++) {
      Spr.drawAppleShadow(ctx, 2, world.bumpers[i].x, world.bumpers[i].y, 8);
    }
    for (i = 0; i < world.crates.length; i++) {
      var cr = world.crates[i];
      if (!cr.alive) continue;
      ctx.fillStyle = '#000';
      ctx.fillRect(Math.round(cr.x) - 6, Math.round(cr.y) - 4, 16, 14);
    }
    for (i = 0; i < world.balls.length; i++) Spr.drawAppleShadow(ctx, 0, world.balls[i].x, world.balls[i].y, 5.6);
    for (i = 0; i < world.movers.length; i++) {
      var mv = world.movers[i];
      ctx.fillStyle = '#000';
      ctx.fillRect(Math.round(mv.x - mv.w / 2) + 2, Math.round(mv.y - mv.h / 2) + 3, mv.w, mv.h);
    }
    for (i = 0; i < world.rotors.length; i++) {
      var ro = world.rotors[i];
      this.drawBar(ctx, ro.x, ro.y, ro.angle, ro.len, true);
      if (ro.arms === 2) this.drawBar(ctx, ro.x, ro.y, ro.angle + Math.PI / 2, ro.len, true);
    }
    for (i = 0; i < world.apples.length; i++) {
      a = world.apples[i];
      if (a.state === 'alive') Spr.drawAppleShadow(ctx, a.cfg.row, a.x, a.y, a.cfg.r);
    }
    ctx.globalAlpha = 1;

    // movers
    for (i = 0; i < world.movers.length; i++) {
      var m = world.movers[i];
      ctx.drawImage(this.moverCanvas(m.w, m.h), Math.round(m.x - m.w / 2), Math.round(m.y - m.h / 2));
    }
    // bumpers
    for (i = 0; i < world.bumpers.length; i++) {
      var bp = world.bumpers[i];
      Spr.drawCentered(ctx, img.bumper, bp.hit > 0 ? 1 : 0, 22, 22, bp.x, bp.y);
    }
    // rotors
    for (i = 0; i < world.rotors.length; i++) {
      var rr = world.rotors[i];
      this.drawBar(ctx, rr.x, rr.y, rr.angle, rr.len, false);
      if (rr.arms === 2) this.drawBar(ctx, rr.x, rr.y, rr.angle + Math.PI / 2, rr.len, false);
      ctx.drawImage(img.hub, Math.round(rr.x) - 6, Math.round(rr.y) - 6);
    }
    // crates
    for (i = 0; i < world.crates.length; i++) {
      var cc = world.crates[i];
      if (cc.alive) ctx.drawImage(img.crate, Math.round(cc.x) - 8, Math.round(cc.y) - 8);
    }
    // balls
    for (i = 0; i < world.balls.length; i++) {
      var bl = world.balls[i];
      ctx.drawImage(img.ball, Math.round(bl.x) - 7, Math.round(bl.y) - 7);
    }

    // apples falling / being swallowed (under live apples)
    for (i = 0; i < world.apples.length; i++) {
      a = world.apples[i];
      if (a.state === 'falling') {
        var ft = a.anim / 24;
        Spr.drawApple(ctx, a.cfg.row, Math.min(8, 5 + Math.floor(ft * 4.5)), a.x, a.y);
      } else if (a.state === 'swallowed') {
        var stt = a.anim / 36;
        Spr.drawApple(ctx, a.cfg.row, Math.min(8, 5 + Math.floor(stt * 4.5)), a.x, a.y);
      }
    }

    // tethers between the magnet and the apples it is pulling
    var P = world.pointer;
    if (P.down && view.showRadius) {
      for (i = 0; i < world.apples.length; i++) {
        a = world.apples[i];
        if (a.state !== 'alive' || a.attract < 0.05) continue;
        var dx = a.x - P.x;
        var dy = a.y - P.y;
        var d = Math.sqrt(dx * dx + dy * dy);
        if (d < 8) continue;
        var steps = Math.floor(d / (a.grabbed ? 4 : 6));
        var shift = (f % 5) / 5;
        ctx.fillStyle = a.grabbed ? '#ffd84a' : '#fff1d6';
        ctx.globalAlpha = a.grabbed ? 0.5 + a.attract * 0.5 : 0.3;
        for (var q = 1; q < steps; q++) {
          var tt = (q - shift) / steps;
          ctx.fillRect(Math.round(P.x + dx * tt), Math.round(P.y + dy * tt), 1, 1);
        }
        ctx.globalAlpha = 1;
      }
    }

    // live apples, sorted so lower ones overlap upper ones
    var live = [];
    for (i = 0; i < world.apples.length; i++) if (world.apples[i].state === 'alive') live.push(world.apples[i]);
    live.sort(function (p, q2) {
      return p.y - q2.y;
    });
    for (i = 0; i < live.length; i++) {
      a = live[i];
      var frame = 0;
      if (a.squash > 0) frame = a.squashH ? 4 : 3;
      else if (a.attract > 0.05 || a.speed > 1.2) frame = [0, 1, 0, 2][((f + a.id * 7) >> 3) % 4];
      if (a.spawnPop > 0) {
        frame = a.spawnPop > 6 ? 7 : a.spawnPop > 3 ? 6 : 5;
        a.spawnPop--;
      }
      Spr.drawApple(ctx, a.cfg.row, frame, a.x, a.y);
      if (a.type === 'G' && (f + a.id * 13) % 90 < 6) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(Math.round(a.x) - 4, Math.round(a.y) - 5, 1, 1);
        ctx.fillRect(Math.round(a.x) - 5, Math.round(a.y) - 4, 3, 1);
      }
    }

    // magnet reach ring
    if (P.down && view.showRadius) {
      var pr = this.ring;
      var spin = (f >> 1) % 8;
      ctx.fillStyle = '#fff1d6';
      ctx.globalAlpha = 0.5;
      for (i = 0; i < pr.length; i++) {
        if ((i + spin) % 8 < 4) ctx.fillRect(Math.round(P.x) + pr[i][0], Math.round(P.y) + pr[i][1], 1, 1);
      }
      ctx.globalAlpha = 1;
    }

    if (fx) fx.draw(ctx);

    // cursor
    if (view.pointer && view.pointer.visible) {
      var vp = view.pointer;
      if (vp.type === 'mouse') {
        ctx.drawImage(img.cursor, (P.down ? 1 : 0) * 20, 0, 20, 20, Math.round(vp.x) - 10, Math.round(vp.y) - 10, 20, 20);
      } else if (P.down) {
        ctx.fillStyle = '#fff1d6';
        var tx = Math.round(vp.x);
        var ty = Math.round(vp.y);
        ctx.fillRect(tx - 1, ty - 6, 3, 2);
        ctx.fillRect(tx - 1, ty + 5, 3, 2);
        ctx.fillRect(tx - 6, ty - 1, 2, 3);
        ctx.fillRect(tx + 5, ty - 1, 2, 3);
      }
    }
    ctx.restore();
  };

  AC.Renderer = Renderer;
})(window);
