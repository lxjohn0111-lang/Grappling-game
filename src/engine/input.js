// Keyboard / mouse / pointer-lock / touch input with action bindings and edge detection.
export const BINDINGS = {
  forward: ['KeyW', 'ArrowUp', 'KeyZ_AZERTY'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft', 'KeyQ_AZERTY'],
  right: ['KeyD', 'ArrowRight'],
  jump: ['Space'],
  reel: ['ShiftLeft', 'ShiftRight'],
  crouch: ['ControlLeft', 'KeyC', 'ControlRight'],
  reload: ['KeyR'],
  grenade: ['KeyG'],
  melee: ['KeyF'],
  swap: ['KeyQ'],
  slot1: ['Digit1'],
  slot2: ['Digit2'],
  view: ['KeyV'],
  score: ['Tab'],
  zoom: ['KeyZ', 'AltLeft'],
  grapple: ['KeyE'],
  pause: ['Escape', 'KeyP'],
};

const PREVENT = new Set(['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'AltLeft', 'ControlLeft', 'KeyF', 'KeyG']);

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressedKeys = new Set();
    this.releasedKeys = new Set();
    this.mouseButtons = new Set();
    this.mousePressed = new Set();
    this.mouseReleased = new Set();
    this.dx = 0;
    this.dy = 0;
    this.wheel = 0;
    this.locked = false;
    this.enabled = true;
    this.isTouch = matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window && navigator.maxTouchPoints > 0);
    this.touch = { moveX: 0, moveY: 0, active: false, buttons: new Set(), pressed: new Set(), released: new Set() };
    this.onLockChange = null;
    // free-aim fallback for frames that refuse pointer lock (sandboxed iframes)
    this.onLockError = null;
    this.freeLook = false;
    this.everLocked = false;
    this._lockErrT = 0;
    this.lastUnlock = 0;

    window.addEventListener('keydown', (e) => {
      if (PREVENT.has(e.code) && this.shouldCapture()) e.preventDefault();
      if (!this.enabled && e.code !== 'Escape') return;
      if (e.repeat) return;
      this.keys.add(e.code);
      this.pressedKeys.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      if (PREVENT.has(e.code) && this.shouldCapture()) e.preventDefault();
      this.keys.delete(e.code);
      this.releasedKeys.add(e.code);
    });
    window.addEventListener('blur', () => this.clear());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.clear();
    });
    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      this.mouseButtons.add(e.button);
      this.mousePressed.add(e.button);
      if (e.button === 1) e.preventDefault();
    });
    window.addEventListener('mouseup', (e) => {
      if (this.mouseButtons.has(e.button)) this.mouseReleased.add(e.button);
      this.mouseButtons.delete(e.button);
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('mousemove', (e) => {
      if (!(this.locked || this.freeLook) || !this.enabled) return;
      const mx = e.movementX || 0;
      const my = e.movementY || 0;
      // discard browser glitch spikes
      if (Math.abs(mx) > 400 || Math.abs(my) > 400) return;
      this.dx += mx;
      this.dy += my;
    });
    window.addEventListener(
      'wheel',
      (e) => {
        if (!this.enabled) return;
        this.wheel += Math.sign(e.deltaY);
      },
      { passive: true }
    );
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === canvas;
      if (this.locked) {
        this.everLocked = true;
        this.freeLook = false;
      } else {
        this.lastUnlock = performance.now();
        this.mouseButtons.clear();
      }
      if (was !== this.locked && this.onLockChange) this.onLockChange(this.locked);
    });
    document.addEventListener('pointerlockerror', () => {
      this.locked = false;
      this.lockFailed();
    });
  }

  shouldCapture() {
    return this.locked || this.freeLook || this.isTouch || document.activeElement === document.body;
  }

  /** A lock request failed. If the lock never worked this session the frame refuses it: switch to free aim. */
  lockFailed() {
    clearTimeout(this._lockErrT);
    this._lockErrT = setTimeout(() => {
      if (!this.locked && !this.everLocked && !this.freeLook && this.onLockError) this.onLockError();
    }, 300);
  }

  requestLock() {
    if (this.isTouch || this.locked) return;
    if (!this.canvas.requestPointerLock) {
      this.lockFailed();
      return;
    }
    // Chrome refuses re-lock within ~1s of an exit
    try {
      const p = this.canvas.requestPointerLock({ unadjustedMovement: true });
      if (p && p.catch) {
        p.catch(() => {
          try {
            const p2 = this.canvas.requestPointerLock();
            if (p2 && p2.catch) p2.catch(() => this.lockFailed());
          } catch (e) {
            this.lockFailed();
          }
        });
      }
    } catch (e) {
      try {
        this.canvas.requestPointerLock();
      } catch (e2) {
        this.lockFailed();
      }
    }
  }

  exitLock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  clear() {
    this.keys.clear();
    this.mouseButtons.clear();
    this.touch.buttons.clear();
    this.touch.moveX = this.touch.moveY = 0;
  }

  down(action) {
    if (this.touch.buttons.has(action)) return true;
    const b = BINDINGS[action];
    if (b) for (const k of b) if (this.keys.has(k)) return true;
    return false;
  }

  pressed(action) {
    if (this.touch.pressed.has(action)) return true;
    const b = BINDINGS[action];
    if (b) for (const k of b) if (this.pressedKeys.has(k)) return true;
    return false;
  }

  released(action) {
    if (this.touch.released.has(action)) return true;
    const b = BINDINGS[action];
    if (b) for (const k of b) if (this.releasedKeys.has(k)) return true;
    return false;
  }

  mouse(btn) {
    return this.mouseButtons.has(btn);
  }
  mouseDown(btn) {
    return this.mousePressed.has(btn);
  }
  mouseUp(btn) {
    return this.mouseReleased.has(btn);
  }

  // movement axes in [-1,1]
  axes() {
    let x = 0;
    let z = 0;
    if (this.down('forward')) z += 1;
    if (this.down('back')) z -= 1;
    if (this.down('left')) x -= 1;
    if (this.down('right')) x += 1;
    if (this.touch.active) {
      x += this.touch.moveX;
      z += this.touch.moveY;
    }
    const l = Math.hypot(x, z);
    if (l > 1) {
      x /= l;
      z /= l;
    }
    return { x, z };
  }

  endFrame() {
    this.pressedKeys.clear();
    this.releasedKeys.clear();
    this.mousePressed.clear();
    this.mouseReleased.clear();
    this.touch.pressed.clear();
    this.touch.released.clear();
    this.dx = 0;
    this.dy = 0;
    this.wheel = 0;
  }

  // ---------- Touch controls ----------
  buildTouchUI(root) {
    if (!this.isTouch) return;
    const layer = document.createElement('div');
    layer.id = 'touch';
    layer.innerHTML = `
      <div class="t-stick" id="tStick"><div class="t-knob" id="tKnob"></div></div>
      <div class="t-btn t-fire" data-a="fire">FIRE</div>
      <div class="t-btn t-hook" data-a="grapple">HOOK</div>
      <div class="t-btn t-jump" data-a="jump">JUMP</div>
      <div class="t-btn t-reel" data-a="reel">REEL</div>
      <div class="t-btn t-reload" data-a="reload">R</div>
      <div class="t-btn t-swap" data-a="swap">⇄</div>
      <div class="t-btn t-slap" data-a="melee">SLAP</div>
      <div class="t-btn t-nade" data-a="grenade">💣</div>
      <div class="t-btn t-zoom" data-a="zoom">🔍</div>
      <div class="t-btn t-pause" data-a="pause">❚❚</div>
    `;
    root.appendChild(layer);
    this.touchLayer = layer;
    const stick = layer.querySelector('#tStick');
    const knob = layer.querySelector('#tKnob');
    let stickId = null;
    let lookId = null;
    let sx = 0;
    let sy = 0;
    let lx = 0;
    let ly = 0;
    const R = 60;
    const T = this.touch;
    for (const btn of layer.querySelectorAll('.t-btn')) {
      const a = btn.dataset.a;
      btn.addEventListener('touchstart', (e) => {
        e.preventDefault();
        if (!this.enabled && a !== 'pause') return;
        T.buttons.add(a);
        T.pressed.add(a);
        btn.classList.add('on');
        // fire button doubles as a look pad
        if (a === 'fire' && lookId === null) {
          const t = e.changedTouches[0];
          lookId = t.identifier;
          lx = t.clientX;
          ly = t.clientY;
        }
      });
      const end = (e) => {
        e.preventDefault();
        T.buttons.delete(a);
        T.released.add(a);
        btn.classList.remove('on');
        for (const t of e.changedTouches) if (t.identifier === lookId) lookId = null;
      };
      btn.addEventListener('touchend', end);
      btn.addEventListener('touchcancel', end);
    }
    const onStart = (e) => {
      for (const t of e.changedTouches) {
        if (t.target.closest && t.target.closest('.t-btn')) continue;
        if (t.clientX < window.innerWidth * 0.4 && stickId === null) {
          stickId = t.identifier;
          sx = t.clientX;
          sy = t.clientY;
          stick.style.left = `${sx - 70}px`;
          stick.style.top = `${sy - 70}px`;
          stick.classList.add('on');
          T.active = true;
        } else if (lookId === null) {
          lookId = t.identifier;
          lx = t.clientX;
          ly = t.clientY;
        }
      }
    };
    const onMove = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === stickId) {
          let dx = t.clientX - sx;
          let dy = t.clientY - sy;
          const l = Math.hypot(dx, dy);
          if (l > R) {
            dx = (dx / l) * R;
            dy = (dy / l) * R;
          }
          knob.style.transform = `translate(${dx}px, ${dy}px)`;
          T.moveX = dx / R;
          T.moveY = -dy / R;
        } else if (t.identifier === lookId) {
          this.dx += (t.clientX - lx) * 1.6;
          this.dy += (t.clientY - ly) * 1.6;
          lx = t.clientX;
          ly = t.clientY;
        }
      }
      e.preventDefault();
    };
    const onEnd = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === stickId) {
          stickId = null;
          T.moveX = T.moveY = 0;
          T.active = false;
          knob.style.transform = '';
          stick.classList.remove('on');
        }
        if (t.identifier === lookId) lookId = null;
      }
    };
    layer.addEventListener('touchstart', onStart, { passive: false });
    layer.addEventListener('touchmove', onMove, { passive: false });
    layer.addEventListener('touchend', onEnd);
    layer.addEventListener('touchcancel', onEnd);
  }

  setTouchVisible(v) {
    if (this.touchLayer) this.touchLayer.style.display = v ? 'block' : 'none';
  }
}
