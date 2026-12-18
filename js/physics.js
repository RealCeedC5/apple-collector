/*
 * Apple Collector - physics world (Matter.js).
 * Builds a level into rigid bodies and runs the game rules: magnetic
 * attraction, holes, spikes, black holes, bumpers, crates and the basket.
 */
(function (root) {
  'use strict';
  var AC = (root.AC = root.AC || {});
  var M = root.Matter;
  var Engine = M.Engine;
  var Bodies = M.Bodies;
  var Body = M.Body;
  var Composite = M.Composite;
  var Events = M.Events;
  var C = AC.CONFIG;
  var T = C.TILE;
  var TILE = AC.TILE;

  function hypot(x, y) {
    return Math.sqrt(x * x + y * y);
  }

  function mergeRects(tiles, code) {
    var rows = tiles.length;
    var cols = tiles[0].length;
    var used = [];
    var rects = [];
    var r, c;
    for (r = 0; r < rows; r++) used.push(new Array(cols).fill(false));
    for (r = 0; r < rows; r++) {
      for (c = 0; c < cols; c++) {
        if (tiles[r][c] !== code || used[r][c]) continue;
        var w = 1;
        while (c + w < cols && tiles[r][c + w] === code && !used[r][c + w]) w++;
        var h = 1;
        var grow = true;
        while (grow && r + h < rows) {
          for (var k = 0; k < w; k++) {
            if (tiles[r + h][c + k] !== code || used[r + h][c + k]) {
              grow = false;
              break;
            }
          }
          if (grow) h++;
        }
        for (var y = r; y < r + h; y++) for (var x = c; x < c + w; x++) used[y][x] = true;
        rects.push({ c: c, r: r, w: w, h: h });
      }
    }
    return rects;
  }

  function World(def, opts) {
    this.def = def;
    this.opts = opts || {};
    this.demo = !!this.opts.demo;
    var p = AC.parseLevel(def);
    this.parsed = p;
    this.tiles = p.tiles.map(function (row) {
      return row.slice();
    });
    this.plugged = {};
    this.engine = Engine.create({
      gravity: { x: 0, y: 0, scale: 0 },
      positionIterations: 10,
      velocityIterations: 8,
      enableSleeping: false
    });
    this.listeners = [];
    this.frame = 0;
    this.time = 0;
    this.started = this.demo;
    this.won = false;
    this.lost = null;
    this.pointer = { x: -999, y: -999, down: false };
    this.apples = [];
    this.total = 0;
    this.collected = 0;
    this.kicks = [];
    this.nextId = 1;
    this.basket = { x: p.basket.x, y: p.basket.y, pile: [], bounce: 0 };
    this.holes = p.holes.map(function (h) {
      return { x: h.x, y: h.y, r: h.r, big: h.big, plugged: false };
    });
    this.blackholes = p.blackholes.map(function (b) {
      return { x: b.x, y: b.y, radius: b.radius, strength: b.strength };
    });
    this.bumpers = [];
    this.rotors = [];
    this.movers = [];
    this.crates = [];
    this.balls = [];
    this.sinking = []; // crates sinking into holes / chasms (visual only)
    this.build();
  }

  World.prototype.on = function (fn) {
    this.listeners.push(fn);
  };

  World.prototype.emit = function (type, data) {
    for (var i = 0; i < this.listeners.length; i++) this.listeners[i](type, data || {}, this);
  };

  World.prototype.add = function (body) {
    Composite.add(this.engine.world, body);
  };

  World.prototype.remove = function (body) {
    Composite.remove(this.engine.world, body);
  };

  World.prototype.build = function () {
    var self = this;
    var p = this.parsed;

    // static walls, merged into as few bodies as possible
    mergeRects(this.tiles, TILE.WALL).forEach(function (q) {
      var b = Bodies.rectangle((q.c + q.w / 2) * T, (q.r + q.h / 2) * T, q.w * T, q.h * T, {
        isStatic: true, label: 'wall', restitution: 0.2, friction: 0.05
      });
      self.add(b);
    });
    mergeRects(this.tiles, TILE.RUBBER).forEach(function (q) {
      var b = Bodies.rectangle((q.c + q.w / 2) * T, (q.r + q.h / 2) * T, q.w * T, q.h * T, {
        isStatic: true, label: 'rubber', restitution: 1.0, friction: 0
      });
      self.add(b);
    });

    p.apples.forEach(function (a) {
      self.addApple(a.type, a.x, a.y);
    });

    p.bumpers.forEach(function (bp) {
      var body = Bodies.circle(bp.x, bp.y, C.BUMPER.r, { isStatic: true, label: 'bumper', restitution: 1 });
      var o = { x: bp.x, y: bp.y, hit: 0, body: body };
      body.owner = o;
      self.bumpers.push(o);
      self.add(body);
    });

    p.crates.forEach(function (cr) {
      var s = C.CRATE.size;
      var body = Bodies.rectangle(cr.x, cr.y, s, s, {
        label: 'crate', density: 0.004, frictionAir: 0.14, restitution: 0.1, friction: 0.2
      });
      Body.setInertia(body, Infinity);
      var o = { x: cr.x, y: cr.y, body: body, alive: true };
      body.owner = o;
      self.crates.push(o);
      self.add(body);
    });

    p.balls.forEach(function (bl) {
      var body = Bodies.circle(bl.x, bl.y, C.BALL.r, {
        label: 'ball', restitution: 1, friction: 0, frictionAir: 0, frictionStatic: 0, density: 0.002
      });
      Body.setInertia(body, Infinity);
      var ang = bl.n * 1.37 + 0.7;
      Body.setVelocity(body, { x: Math.cos(ang) * C.BALL.speed, y: Math.sin(ang) * C.BALL.speed });
      var o = { x: bl.x, y: bl.y, body: body };
      body.owner = o;
      self.balls.push(o);
      self.add(body);
    });

    p.objects.forEach(function (o) {
      if (o.type === 'rotor') self.addRotor(o);
      else if (o.type === 'mover') self.addMover(o);
    });

    Events.on(this.engine, 'collisionStart', function (ev) {
      for (var i = 0; i < ev.pairs.length; i++) self.onContact(ev.pairs[i]);
    });
  };

  World.prototype.addApple = function (type, x, y) {
    var cfg = C.APPLES[type];
    var body = Bodies.circle(x, y, cfg.r, {
      label: 'apple',
      density: cfg.density,
      frictionAir: cfg.frictionAir,
      restitution: cfg.restitution,
      friction: 0.02,
      frictionStatic: 0
    });
    var a = {
      id: this.nextId++,
      type: type,
      cfg: cfg,
      body: body,
      state: 'alive',
      x: x,
      y: y,
      spawnX: x,
      spawnY: y,
      attract: 0,
      squash: 0,
      squashH: false,
      anim: 0,
      speed: 0,
      born: this.frame
    };
    body.owner = a;
    this.apples.push(a);
    this.total++;
    this.add(body);
    return a;
  };

  World.prototype.addRotor = function (o) {
    var cx = o.x * T;
    var cy = o.y * T;
    var th = C.ROTOR.thickness;
    var body;
    if (o.arms === 2) {
      body = Body.create({ parts: [Bodies.rectangle(cx, cy, o.len, th), Bodies.rectangle(cx, cy, th, o.len)] });
    } else {
      body = Bodies.rectangle(cx, cy, o.len, th);
    }
    Body.setStatic(body, true);
    body.label = 'rotor';
    body.restitution = 0.35;
    body.friction = 0.02;
    var r = { x: cx, y: cy, len: o.len, arms: o.arms || 1, speed: (o.speed * Math.PI) / 180 / 60, angle: o.angle || 0, body: body };
    Body.setAngle(body, r.angle);
    body.owner = r;
    this.rotors.push(r);
    this.add(body);
  };

  World.prototype.addMover = function (o) {
    var w = o.w * T;
    var h = o.h * T;
    var x0 = (o.x + o.w / 2) * T;
    var y0 = (o.y + o.h / 2) * T;
    var m = {
      x0: x0, y0: y0, dx: (o.dx || 0) * T, dy: (o.dy || 0) * T, w: w, h: h,
      period: Math.max(30, (o.period || 3) * 60), phase: o.phase || 0, x: x0, y: y0, body: null
    };
    var pos = this.moverPos(m, 0);
    m.body = Bodies.rectangle(pos.x, pos.y, w, h, { isStatic: true, label: 'mover', restitution: 0.3, friction: 0.05 });
    m.body.owner = m;
    m.x = pos.x;
    m.y = pos.y;
    this.movers.push(m);
    this.add(m.body);
  };

  World.prototype.moverPos = function (m, frame) {
    var f = 0.5 - 0.5 * Math.cos(2 * Math.PI * (frame / m.period + m.phase));
    return { x: m.x0 + m.dx * f, y: m.y0 + m.dy * f };
  };

  // --------------------------------------------------------------------
  // contacts
  // --------------------------------------------------------------------
  World.prototype.onContact = function (pair) {
    var A = pair.bodyA.parent;
    var B = pair.bodyB.parent;
    var n = pair.collision.normal;
    var rel = Math.abs((A.velocity.x - B.velocity.x) * n.x + (A.velocity.y - B.velocity.y) * n.y);
    var sup = pair.collision.supports && pair.collision.supports[0];
    var px = sup ? sup.x : (A.position.x + B.position.x) / 2;
    var py = sup ? sup.y : (A.position.y + B.position.y) / 2;

    if (A.label === 'bumper' || B.label === 'bumper') {
      var bump = A.label === 'bumper' ? A : B;
      var other = bump === A ? B : A;
      if (!other.isStatic) {
        var dx = other.position.x - bump.position.x;
        var dy = other.position.y - bump.position.y;
        var d = hypot(dx, dy) || 1;
        var k = C.BUMPER.kick;
        this.kicks.push({ body: other, x: (dx / d) * k, y: (dy / d) * k });
        bump.owner.hit = 12;
        if (other.label === 'apple') {
          other.owner.squash = 7;
          other.owner.squashH = Math.abs(dx) > Math.abs(dy);
        }
        this.emit('bump', { x: bump.position.x, y: bump.position.y, kind: other.label });
      }
      return;
    }

    var apple = A.label === 'apple' ? A.owner : B.label === 'apple' ? B.owner : null;
    if (apple) {
      var otherBody = apple.body === A ? B : A;
      if (rel > 1.2) {
        apple.squash = 7;
        apple.squashH = Math.abs(n.x) > Math.abs(n.y);
      }
      // apple-apple pairs only report once
      this.emit('hit', { kind: otherBody.label, speed: rel, x: px, y: py, apple: apple });
    } else if ((A.label === 'crate' || B.label === 'crate') && rel > 1.5) {
      this.emit('hit', { kind: 'crate', speed: rel, x: px, y: py });
    }
  };

  // --------------------------------------------------------------------
  // helpers
  // --------------------------------------------------------------------
  World.prototype.tileAt = function (x, y) {
    var c = Math.floor(x / T);
    var r = Math.floor(y / T);
    if (r < 0 || c < 0 || r >= C.ROWS || c >= C.COLS) return TILE.WALL;
    return this.tiles[r][c];
  };

  World.prototype.isSolid = function (x, y) {
    var t = this.tileAt(x, y);
    return t === TILE.WALL || t === TILE.RUBBER;
  };

  World.prototype.isChasm = function (x, y) {
    var c = Math.floor(x / T);
    var r = Math.floor(y / T);
    return this.tileAt(x, y) === TILE.CHASM && !this.plugged[c + ',' + r];
  };

  // Moves a body that got squeezed into a wall back onto the nearest free tile.
  World.prototype.unstick = function (body) {
    var x = body.position.x;
    var y = body.position.y;
    var outside = x < 0 || y < 0 || x > C.BOARD_W || y > C.BOARD_H;
    if (!outside && !this.isSolid(x, y)) return false;
    var c0 = Math.floor(x / T);
    var r0 = Math.floor(y / T);
    for (var ring = 1; ring < 6; ring++) {
      var best = null;
      var bestD = 1e9;
      for (var r = r0 - ring; r <= r0 + ring; r++) {
        for (var c = c0 - ring; c <= c0 + ring; c++) {
          if (r < 0 || c < 0 || r >= C.ROWS || c >= C.COLS) continue;
          var code = this.tiles[r][c];
          if (code !== TILE.FLOOR) continue;
          var cx = c * T + T / 2;
          var cy = r * T + T / 2;
          var d = hypot(cx - x, cy - y);
          if (d < bestD) {
            bestD = d;
            best = { x: cx, y: cy };
          }
        }
      }
      if (best) {
        Body.setPosition(body, best);
        Body.setVelocity(body, { x: 0, y: 0 });
        return true;
      }
    }
    return false;
  };

  World.prototype.aliveApples = function () {
    return this.apples.filter(function (a) {
      return a.state === 'alive';
    });
  };

  // --------------------------------------------------------------------
  // simulation step
  // --------------------------------------------------------------------
  World.prototype.step = function () {
    this.frame++;
    if (!this.started && this.pointer.down) {
      this.started = true;
      this.emit('start', {});
    }
    if (this.started && !this.won && !this.lost) this.time += C.STEP_MS / 1000;

    var i;
    for (i = 0; i < this.rotors.length; i++) {
      var r = this.rotors[i];
      r.angle += r.speed;
      Body.setAngle(r.body, r.angle, true);
    }
    for (i = 0; i < this.movers.length; i++) {
      var m = this.movers[i];
      var pos = this.moverPos(m, this.frame);
      Body.setPosition(m.body, pos, true);
      m.x = pos.x;
      m.y = pos.y;
    }

    this.applyForces();
    Engine.update(this.engine, C.STEP_MS);

    for (i = 0; i < this.kicks.length; i++) {
      var k = this.kicks[i];
      Body.setVelocity(k.body, { x: k.x, y: k.y });
    }
    this.kicks.length = 0;

    this.postStep();
    this.animate();
  };

  // The magnet locks onto one apple (the closest one when you press) and
  // keeps it until you let go or it slips out of reach. Other apples in
  // reach only feel a weak tug, so you can steer precisely.
  World.prototype.updateGrab = function () {
    var P = this.pointer;
    var R = C.ATTRACT.radius;
    if (!P.down) {
      this.grab = null;
      this.prevDown = false;
      return;
    }
    if (!this.prevDown) this.grab = null;
    this.prevDown = true;
    var g = this.grab;
    if (g && (g.state !== 'alive' || hypot(g.body.position.x - P.x, g.body.position.y - P.y) > R)) g = null;
    if (!g) {
      var best = R;
      for (var i = 0; i < this.apples.length; i++) {
        var a = this.apples[i];
        if (a.state !== 'alive') continue;
        var d = hypot(a.body.position.x - P.x, a.body.position.y - P.y);
        if (d < best) {
          best = d;
          g = a;
        }
      }
    }
    this.grab = g;
  };

  World.prototype.applyForces = function () {
    var P = this.pointer;
    var A = C.ATTRACT;
    var bx = this.basket.x;
    var by = this.basket.y;
    this.updateGrab();
    for (var i = 0; i < this.apples.length; i++) {
      var a = this.apples[i];
      a.attract = 0;
      a.grabbed = false;
      if (a.state !== 'alive') continue;
      var b = a.body;
      var x = b.position.x;
      var y = b.position.y;
      var vx = b.velocity.x;
      var vy = b.velocity.y;
      var w = a.cfg.weight;
      var dx, dy, d, f, j;

      if (P.down) {
        dx = P.x - x;
        dy = P.y - y;
        d = hypot(dx, dy);
        if (d < A.radius) {
          var t = 1 - d / A.radius;
          var fall = A.minFalloff + (1 - A.minFalloff) * t * t;
          var primary = a === this.grab;
          var sp = Math.min(primary ? A.maxSpeed : A.secondarySpeed, d * A.speedGain);
          var ux = d > 0.001 ? dx / d : 0;
          var uy = d > 0.001 ? dy / d : 0;
          if (!primary) fall *= A.secondary;
          var kk = (A.response * fall) / w;
          vx += (ux * sp - vx) * kk;
          vy += (uy * sp - vy) * kk;
          a.attract = fall;
          a.grabbed = primary;
        }
      }

      for (j = 0; j < this.blackholes.length; j++) {
        var bh = this.blackholes[j];
        dx = bh.x - x;
        dy = bh.y - y;
        d = hypot(dx, dy);
        if (d < bh.radius && d > 0.01) {
          f = (bh.strength * Math.pow(1 - d / bh.radius, 1.6) + 0.008) / Math.sqrt(w);
          vx += (dx / d) * f - (dy / d) * f * 0.35;
          vy += (dy / d) * f + (dx / d) * f * 0.35;
        }
      }

      for (j = 0; j < this.holes.length; j++) {
        var h = this.holes[j];
        if (h.plugged) continue;
        dx = h.x - x;
        dy = h.y - y;
        d = hypot(dx, dy);
        var edge = h.r + a.cfg.r * 0.6;
        if (d < edge && d > 0.01) {
          f = 0.07 * (1 - d / edge);
          vx += (dx / d) * f;
          vy += (dy / d) * f;
        }
      }

      dx = bx - x;
      dy = by - y;
      d = hypot(dx, dy);
      if (d < C.BASKET.funnelR && d > 0.01) {
        f = C.BASKET.funnel * (1 - d / C.BASKET.funnelR);
        vx += (dx / d) * f;
        vy += (dy / d) * f;
      }

      if (vx !== b.velocity.x || vy !== b.velocity.y) Body.setVelocity(b, { x: vx, y: vy });
    }

    // black holes also tug on crates
    for (i = 0; i < this.crates.length; i++) {
      var cr = this.crates[i];
      if (!cr.alive) continue;
      for (var q = 0; q < this.blackholes.length; q++) {
        var bb = this.blackholes[q];
        var ddx = bb.x - cr.body.position.x;
        var ddy = bb.y - cr.body.position.y;
        var dd = hypot(ddx, ddy);
        if (dd < bb.radius && dd > 0.01) {
          var ff = bb.strength * 0.5 * Math.pow(1 - dd / bb.radius, 1.6);
          Body.setVelocity(cr.body, { x: cr.body.velocity.x + (ddx / dd) * ff, y: cr.body.velocity.y + (ddy / dd) * ff });
        }
      }
    }
  };

  World.prototype.postStep = function () {
    var i, j, a, b, x, y, sp;
    var MAX = C.MAX_SPEED;
    for (i = 0; i < this.apples.length; i++) {
      a = this.apples[i];
      if (a.state !== 'alive') continue;
      b = a.body;
      sp = hypot(b.velocity.x, b.velocity.y);
      if (sp > MAX) {
        Body.setVelocity(b, { x: (b.velocity.x / sp) * MAX, y: (b.velocity.y / sp) * MAX });
        sp = MAX;
      }
      this.unstick(b);
      x = b.position.x;
      y = b.position.y;
      a.x = x;
      a.y = y;
      a.speed = sp;

      // basket
      if (hypot(x - this.basket.x, y - this.basket.y) < C.BASKET.collectR) {
        this.collect(a);
        continue;
      }
      // holes
      var gone = false;
      for (j = 0; j < this.holes.length && !gone; j++) {
        var h = this.holes[j];
        if (!h.plugged && hypot(x - h.x, y - h.y) < h.r - a.cfg.r * 0.25) {
          this.lose(a, 'fall', h.x, h.y);
          gone = true;
        }
      }
      if (gone) continue;
      // chasm
      if (this.isChasm(x, y)) {
        this.lose(a, 'fall', x, y);
        continue;
      }
      // spikes
      var r = a.cfg.r;
      var c0 = Math.floor((x - r) / T);
      var c1 = Math.floor((x + r) / T);
      var r0 = Math.floor((y - r) / T);
      var r1 = Math.floor((y + r) / T);
      for (var tr = r0; tr <= r1 && !gone; tr++) {
        for (var tc = c0; tc <= c1 && !gone; tc++) {
          if (tr < 0 || tc < 0 || tr >= C.ROWS || tc >= C.COLS) continue;
          if (this.tiles[tr][tc] !== TILE.SPIKES) continue;
          var nx = Math.max(tc * T + 2, Math.min(x, tc * T + T - 2));
          var ny = Math.max(tr * T + 2, Math.min(y, tr * T + T - 2));
          if (hypot(x - nx, y - ny) < r * 0.8) {
            this.lose(a, 'pop', x, y);
            gone = true;
          }
        }
      }
      if (gone) continue;
      // black holes
      for (j = 0; j < this.blackholes.length; j++) {
        var bh = this.blackholes[j];
        if (hypot(x - bh.x, y - bh.y) < C.BLACKHOLE.swallowR) {
          this.lose(a, 'swallow', bh.x, bh.y);
          a.bh = bh;
          break;
        }
      }
    }

    // crates
    for (i = 0; i < this.crates.length; i++) {
      var cr = this.crates[i];
      if (!cr.alive) continue;
      b = cr.body;
      sp = hypot(b.velocity.x, b.velocity.y);
      if (sp > 6) Body.setVelocity(b, { x: (b.velocity.x / sp) * 6, y: (b.velocity.y / sp) * 6 });
      this.unstick(b);
      cr.x = b.position.x;
      cr.y = b.position.y;
      var sunk = false;
      for (j = 0; j < this.holes.length; j++) {
        var hh = this.holes[j];
        if (!hh.plugged && hypot(cr.x - hh.x, cr.y - hh.y) < hh.r * 0.6) {
          hh.plugged = true;
          this.sinkCrate(cr, hh.x, hh.y, hh.big ? 'hole-big' : 'hole');
          sunk = true;
          break;
        }
      }
      if (sunk) continue;
      if (this.isChasm(cr.x, cr.y)) {
        var pc = Math.floor(cr.x / T);
        var pr = Math.floor(cr.y / T);
        this.plugged[pc + ',' + pr] = true;
        this.sinkCrate(cr, pc * T + T / 2, pr * T + T / 2, 'chasm');
        continue;
      }
      for (j = 0; j < this.blackholes.length; j++) {
        var b2 = this.blackholes[j];
        if (hypot(cr.x - b2.x, cr.y - b2.y) < 8) {
          cr.alive = false;
          this.remove(cr.body);
          this.sinking.push({ x: cr.x, y: cr.y, tx: b2.x, ty: b2.y, kind: 'void', t: 0 });
          this.emit('swallowCrate', { x: b2.x, y: b2.y });
          break;
        }
      }
    }

    // balls keep a constant speed
    for (i = 0; i < this.balls.length; i++) {
      var bl = this.balls[i];
      b = bl.body;
      this.unstick(b);
      sp = hypot(b.velocity.x, b.velocity.y);
      var target = C.BALL.speed;
      if (sp < 0.2) {
        var ang = (this.frame * 0.618 + i) % (Math.PI * 2);
        Body.setVelocity(b, { x: Math.cos(ang) * target, y: Math.sin(ang) * target });
      } else if (Math.abs(sp - target) > 0.05) {
        var ns = sp + (target - sp) * 0.08;
        Body.setVelocity(b, { x: (b.velocity.x / sp) * ns, y: (b.velocity.y / sp) * ns });
      }
      bl.x = b.position.x;
      bl.y = b.position.y;
    }
  };

  World.prototype.sinkCrate = function (cr, tx, ty, kind) {
    cr.alive = false;
    this.remove(cr.body);
    this.sinking.push({ x: cr.x, y: cr.y, tx: tx, ty: ty, kind: kind, t: 0 });
    this.emit('plug', { x: tx, y: ty, kind: kind });
  };

  World.prototype.collect = function (a) {
    a.state = 'collecting';
    a.anim = 0;
    a.fromX = a.x;
    a.fromY = a.y;
    this.remove(a.body);
    this.collected++;
    this.emit('collect', { apple: a, x: a.x, y: a.y, count: this.collected, total: this.total });
    if (!this.demo && !this.won && !this.lost && this.collected >= this.total) {
      this.won = true;
      this.emit('win', { time: this.time });
    }
  };

  World.prototype.lose = function (a, kind, tx, ty) {
    if (a.state !== 'alive') return;
    a.state = kind === 'pop' ? 'popped' : kind === 'swallow' ? 'swallowed' : 'falling';
    a.anim = 0;
    a.fromX = a.x;
    a.fromY = a.y;
    a.toX = tx;
    a.toY = ty;
    this.remove(a.body);
    this.emit(kind, { apple: a, x: a.x, y: a.y });
    if (!this.demo && !this.lost && !this.won) {
      this.lost = { kind: kind, apple: a };
      this.emit('lose', { kind: kind });
    }
  };

  World.prototype.animate = function () {
    var bk = this.basket;
    if (bk.bounce > 0) bk.bounce--;
    var i, a, t;
    for (i = 0; i < this.apples.length; i++) {
      a = this.apples[i];
      if (a.squash > 0) a.squash--;
      if (a.state === 'collecting') {
        a.anim++;
        t = Math.min(1, a.anim / 16);
        var e = t * (2 - t);
        a.x = a.fromX + (bk.x - a.fromX) * e;
        a.y = a.fromY + (bk.y + 1 - a.fromY) * e - Math.sin(Math.PI * t) * 7;
        if (a.anim >= 16) {
          a.state = 'done';
          bk.pile.push(a.type);
          bk.bounce = 10;
          this.emit('landed', { apple: a });
        }
      } else if (a.state === 'falling') {
        a.anim++;
        t = Math.min(1, a.anim / 24);
        a.x = a.fromX + (a.toX - a.fromX) * Math.min(1, t * 2);
        a.y = a.fromY + (a.toY - a.fromY) * Math.min(1, t * 2);
        if (a.anim >= 24) a.state = 'gone';
      } else if (a.state === 'swallowed') {
        a.anim++;
        t = Math.min(1, a.anim / 36);
        var dist0 = hypot(a.fromX - a.toX, a.fromY - a.toY);
        var ang0 = Math.atan2(a.fromY - a.toY, a.fromX - a.toX);
        var ang = ang0 + t * Math.PI * 3;
        var rad = dist0 * (1 - t);
        a.x = a.toX + Math.cos(ang) * rad;
        a.y = a.toY + Math.sin(ang) * rad;
        if (a.anim >= 36) a.state = 'gone';
      } else if (a.state === 'popped') {
        a.state = 'gone';
      }
    }
    for (i = 0; i < this.bumpers.length; i++) if (this.bumpers[i].hit > 0) this.bumpers[i].hit--;
    for (i = this.sinking.length - 1; i >= 0; i--) {
      var s = this.sinking[i];
      s.t++;
      if (s.kind === 'void' && s.t > 30) this.sinking.splice(i, 1);
    }

    if (this.demo) this.demoUpkeep();
  };

  // menu background: keep the board stocked with apples
  World.prototype.demoUpkeep = function () {
    var alive = 0;
    for (var i = this.apples.length - 1; i >= 0; i--) {
      var a = this.apples[i];
      if (a.state === 'alive' || a.state === 'collecting') alive++;
      else if (a.state === 'gone' || a.state === 'done') {
        if (a.state === 'done' && this.basket.pile.length > 9) this.basket.pile.shift();
        this.apples.splice(i, 1);
      }
    }
    if (alive < 6 && this.frame % 70 === 0) {
      for (var tries = 0; tries < 30; tries++) {
        var c = 2 + Math.floor(Math.random() * 14);
        var r = 2 + Math.floor(Math.random() * 10);
        if (this.tiles[r][c] !== TILE.FLOOR) continue;
        var x = c * T + T / 2;
        var y = r * T + T / 2;
        var ok = true;
        for (var j = 0; j < this.apples.length; j++) {
          if (this.apples[j].state === 'alive' && hypot(this.apples[j].x - x, this.apples[j].y - y) < 20) ok = false;
        }
        this.bumpers.forEach(function (b) {
          if (hypot(b.x - x, b.y - y) < 22) ok = false;
        });
        if (!ok) continue;
        var types = ['a', 'a', 'a', 'g', 'G'];
        var na = this.addApple(types[Math.floor(Math.random() * types.length)], x, y);
        na.spawnPop = 10;
        this.emit('spawn', { apple: na });
        break;
      }
    }
  };

  World.prototype.destroy = function () {
    Events.off(this.engine);
    Composite.clear(this.engine.world, false);
    Engine.clear(this.engine);
    this.listeners.length = 0;
  };

  AC.World = World;
})(window);
