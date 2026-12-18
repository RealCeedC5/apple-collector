/* Apple Collector - image loading, sprite helpers and crisp pixel text. */
(function (root) {
  'use strict';
  var AC = (root.AC = root.AC || {});

  var IMAGES = {
    floor: 'assets/backgrounds/wood_floor.png',
    apples: 'assets/sprites/apples.png',
    appleShadows: 'assets/sprites/apple_shadows.png',
    walls: 'assets/sprites/walls.png',
    hole: 'assets/sprites/hole.png',
    holeBig: 'assets/sprites/hole_big.png',
    spikes: 'assets/sprites/spikes.png',
    bumper: 'assets/sprites/bumper.png',
    blackhole: 'assets/sprites/blackhole.png',
    basket: 'assets/sprites/basket.png',
    crate: 'assets/sprites/crate.png',
    ball: 'assets/sprites/ball.png',
    hub: 'assets/sprites/hub.png',
    cursor: 'assets/sprites/cursor.png'
  };

  var Assets = {
    img: {},
    load: function (onProgress) {
      var self = this;
      var keys = Object.keys(IMAGES);
      var done = 0;
      return Promise.all(keys.map(function (k) {
        return new Promise(function (resolve, reject) {
          var im = new Image();
          im.onload = function () {
            self.img[k] = im;
            done++;
            if (onProgress) onProgress(done / keys.length);
            resolve();
          };
          im.onerror = function () {
            reject(new Error('Could not load ' + IMAGES[k]));
          };
          im.src = IMAGES[k];
        });
      }));
    }
  };

  // ---------------------------------------------------------------------
  // Pixel text: the font is rendered once, thresholded to hard pixels and
  // outlined, then cached as a small canvas.
  // ---------------------------------------------------------------------
  var textCache = {};
  var FONT = '8px "Press Start 2P", monospace';

  function hexToRgb(h) {
    h = h.replace('#', '');
    return [parseInt(h.substr(0, 2), 16), parseInt(h.substr(2, 2), 16), parseInt(h.substr(4, 2), 16)];
  }

  function makeText(str, color, outline) {
    var w = str.length * 8 + 4;
    var h = 12;
    var c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    var g = c.getContext('2d');
    g.font = FONT;
    g.textBaseline = 'top';
    g.fillStyle = '#fff';
    g.fillText(str, 1, 1);
    var src = g.getImageData(0, 0, w, h);
    var mask = new Uint8Array(w * h);
    for (var i = 0; i < w * h; i++) mask[i] = src.data[i * 4 + 3] > 110 ? 1 : 0;
    var out = g.createImageData(w, h);
    var fc = hexToRgb(color);
    var oc = outline ? hexToRgb(outline) : null;
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var k = y * w + x;
        var col = null;
        if (mask[k]) col = fc;
        else if (oc) {
          var n = (x > 0 && mask[k - 1]) || (x < w - 1 && mask[k + 1]) || (y > 0 && mask[k - w]) || (y < h - 1 && mask[k + w]) ||
            (x > 0 && y > 0 && mask[k - w - 1]);
          if (n) col = oc;
        }
        if (col) {
          out.data[k * 4] = col[0];
          out.data[k * 4 + 1] = col[1];
          out.data[k * 4 + 2] = col[2];
          out.data[k * 4 + 3] = 255;
        }
      }
    }
    g.clearRect(0, 0, w, h);
    g.putImageData(out, 0, 0);
    return c;
  }

  var Sprites = {
    text: function (str, color, outline) {
      var key = str + '|' + color + '|' + (outline || '');
      if (!textCache[key]) textCache[key] = makeText(str, color || '#fff1d6', outline);
      return textCache[key];
    },

    clearTextCache: function () {
      textCache = {};
    },

    // Apples: 24x24 cells, body centre at (12, 13) inside the cell.
    drawApple: function (ctx, row, frame, x, y) {
      ctx.drawImage(Assets.img.apples, frame * 24, row * 24, 24, 24, Math.round(x) - 12, Math.round(y) - 13, 24, 24);
    },

    drawAppleShadow: function (ctx, row, x, y, r) {
      ctx.drawImage(Assets.img.appleShadows, row * 24, 0, 24, 24, Math.round(x) - 12 + 1, Math.round(y) - 12 + Math.round(r * 0.55), 24, 24);
    },

    drawCentered: function (ctx, img, frame, fw, fh, x, y) {
      ctx.drawImage(img, frame * fw, 0, fw, fh, Math.round(x - fw / 2), Math.round(y - fh / 2), fw, fh);
    }
  };

  AC.Assets = Assets;
  AC.Sprites = Sprites;
})(window);
