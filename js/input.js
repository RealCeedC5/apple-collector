/* Apple Collector - mouse, touch and keyboard input. */
(function (root) {
  'use strict';
  var AC = (root.AC = root.AC || {});
  var C = AC.CONFIG;

  var Input = {
    pointer: { x: -999, y: -999, down: false, visible: false, type: 'mouse', id: null },
    canvas: null,
    handlers: {},

    init: function (canvas, handlers) {
      this.canvas = canvas;
      this.handlers = handlers || {};
      var self = this;
      var P = this.pointer;

      function toBoard(e) {
        var rect = canvas.getBoundingClientRect();
        P.x = ((e.clientX - rect.left) / rect.width) * C.BOARD_W;
        P.y = ((e.clientY - rect.top) / rect.height) * C.BOARD_H;
      }

      canvas.addEventListener('pointerdown', function (e) {
        if (P.id !== null && P.id !== e.pointerId && P.down) return; // ignore extra fingers
        if ((e.pointerType || 'mouse') === 'mouse' && e.button !== 0) return;
        P.id = e.pointerId;
        P.type = e.pointerType || 'mouse';
        toBoard(e);
        P.down = true;
        P.visible = true;
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch (err) {
          /* ignore */
        }
        if (self.handlers.down) self.handlers.down(P);
        e.preventDefault();
      });

      canvas.addEventListener('pointermove', function (e) {
        if (P.down && P.id !== null && e.pointerId !== P.id) return;
        P.type = e.pointerType || 'mouse';
        toBoard(e);
        if (P.type === 'mouse') P.visible = true;
      });

      var release = function (e) {
        if (P.id !== null && e.pointerId !== P.id) return;
        P.down = false;
        P.id = null;
        if (P.type !== 'mouse') P.visible = false;
        if (self.handlers.up) self.handlers.up(P);
      };
      canvas.addEventListener('pointerup', release);
      canvas.addEventListener('pointercancel', release);
      canvas.addEventListener('lostpointercapture', function (e) {
        if (P.down && e.pointerId === P.id) release(e);
      });
      canvas.addEventListener('pointerleave', function (e) {
        if (!P.down && (e.pointerType || 'mouse') === 'mouse') P.visible = false;
      });
      canvas.addEventListener('contextmenu', function (e) {
        e.preventDefault();
      });

      root.addEventListener('blur', function () {
        P.down = false;
        P.id = null;
      });

      root.addEventListener('keydown', function (e) {
        if (e.repeat) return;
        if (self.handlers.key && self.handlers.key(e.key, e) === true) e.preventDefault();
      });

      // stop iOS / Android page gestures from fighting the game
      document.addEventListener('touchmove', function (e) {
        if (e.target === canvas) e.preventDefault();
      }, { passive: false });
      document.addEventListener('gesturestart', function (e) {
        e.preventDefault();
      });
    },

    release: function () {
      this.pointer.down = false;
      this.pointer.id = null;
    }
  };

  AC.Input = Input;
})(window);
