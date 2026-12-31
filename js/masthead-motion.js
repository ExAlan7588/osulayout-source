(function (global) {
  'use strict';

  const MILLISECONDS_PER_SECOND = 1000;
  const IDLE_PIXELS_PER_SECOND = 2;
  const SCROLL_GAIN = 0.8;
  const SETTLE_SECONDS = 0.65;
  const INERTIA_SECONDS = 0.22;
  const SETTLED_SPEED_DELTA = 0.05;
  const PIXELS_PER_LINE = 16;
  const LINE_DELTA_MODE = 1;
  const PAGE_DELTA_MODE = 2;
  const TRIANGLE_HEIGHT_RATIO = Math.sqrt(3) / 2;
  const MIN_OPACITY = 0.1;
  const MAX_OPACITY = 0.28;
  const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
  const LAYERS = Object.freeze([
    Object.freeze({ name: 'far', period: 360, depth: 0.45, minSize: 32, maxSize: 110, areaPerTriangle: 6800 }),
    Object.freeze({ name: 'near', period: 420, depth: 0.75, minSize: 24, maxSize: 96, areaPerTriangle: 9500 }),
    Object.freeze({ name: 'drift', period: 480, depth: 1, minSize: 10, maxSize: 44, areaPerTriangle: 13000 }),
  ]);

  function trianglePath({ x, y, width, height }) {
    return 'M' + x + ' ' + y + 'h' + width + 'l' + (-width / 2) + ' ' + height + 'z';
  }

  function wrappedTriangle({ x, y, width, height, tileWidth, period }) {
    const horizontal = x + width > tileWidth ? [0, -tileWidth] : [0];
    const vertical = y + height > period ? [0, -period] : [0];
    return horizontal.flatMap(dx => vertical.map(dy => trianglePath({
      x: x + dx, y: y + dy, width, height,
    }))).join('');
  }

  class MastheadMotion {
    constructor({ document, environment, random, preferences }) {
      Object.assign(this, { document, environment, random, preferences });
      this.layers = Object.freeze(LAYERS.map(layer => this.layer(layer)));
      document.querySelector('.masthead').replaceChildren(...this.layers.map(layer => layer.node));
      this.scatter();
      this.preference = environment.matchMedia('(prefers-reduced-motion: reduce)');
      this.direction = 1;
      this.velocity = IDLE_PIXELS_PER_SECOND;
      this.frame = null;
      this.tick = timestamp => this.animate(timestamp);
      environment.addEventListener('wheel', event => this.wheel(event), { passive: true });
      for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) {
        environment.addEventListener(type, event => this.touch(event), { passive: true });
      }
      environment.addEventListener('resize', () => this.scatter());
      this.preference.addEventListener('change', () => this.sync());
      preferences.onChange((next, previous) => { if (next.motion !== previous.motion) this.sync(); });
      document.addEventListener('visibilitychange', () => this.sync());
      this.sync();
    }

    layer(layer) {
      const node = this.document.createElementNS(SVG_NAMESPACE, 'svg');
      node.style.setProperty('--triangle-period', layer.period + 'px');
      const pattern = this.document.createElementNS(SVG_NAMESPACE, 'pattern');
      pattern.id = 'triangles-' + layer.name;
      pattern.setAttribute('height', layer.period);
      pattern.setAttribute('patternUnits', 'userSpaceOnUse');
      const field = this.document.createElementNS(SVG_NAMESPACE, 'rect');
      field.setAttribute('width', '100%');
      field.setAttribute('height', '100%');
      field.setAttribute('fill', 'url(#' + pattern.id + ')');
      node.append(pattern, field);
      const duration = MILLISECONDS_PER_SECOND * layer.period / (IDLE_PIXELS_PER_SECOND * layer.depth);
      const animation = node.animate([
        { transform: 'translate3d(0, 0, 0)' },
        { transform: 'translate3d(0, ' + layer.period + 'px, 0)' },
      ], { duration, iterations: Infinity });
      return Object.freeze({ ...layer, node, pattern, animation, duration });
    }

    scatter() {
      const tileWidth = this.environment.innerWidth;
      // Mobile browser controls resize the viewport vertically during a swipe.
      if (tileWidth === this.tileWidth) return;
      this.tileWidth = tileWidth;
      for (const layer of this.layers) {
        const count = Math.ceil(tileWidth * layer.period / layer.areaPerTriangle);
        layer.pattern.setAttribute('width', String(tileWidth));
        layer.pattern.replaceChildren(...Array.from({ length: count }, () => this.triangle({ layer, tileWidth })));
      }
    }

    triangle({ layer, tileWidth }) {
      const width = layer.minSize + this.random() * (layer.maxSize - layer.minSize);
      const path = this.document.createElementNS(SVG_NAMESPACE, 'path');
      path.setAttribute('d', wrappedTriangle({
        x: this.random() * tileWidth, y: this.random() * layer.period,
        width, height: width * TRIANGLE_HEIGHT_RATIO, tileWidth, period: layer.period,
      }));
      path.setAttribute('opacity', String(MIN_OPACITY + this.random() * (MAX_OPACITY - MIN_OPACITY)));
      return path;
    }

    wheel(event) {
      if (event.ctrlKey || event.defaultPrevented) return;
      let unit = 1;
      if (event.deltaMode === LINE_DELTA_MODE) unit = PIXELS_PER_LINE;
      if (event.deltaMode === PAGE_DELTA_MODE) unit = this.environment.innerHeight;
      this.scroll(event.deltaY * unit);
    }

    touch(event) {
      const previous = this.lastTouch;
      this.lastTouch = event.touches.length === 1 ? event.touches[0] : null;
      if (event.type !== 'touchmove' || event.defaultPrevented || !previous || !this.lastTouch) return;
      const delta = previous.clientY - this.lastTouch.clientY;
      if (Math.abs(delta) > Math.abs(previous.clientX - this.lastTouch.clientX)) this.scroll(delta);
    }

    scroll(delta) {
      if (!delta || this.reducedMotion() || this.document.hidden) return;
      const direction = Math.sign(delta);
      const target = this.direction === direction ? this.targetVelocity : direction * IDLE_PIXELS_PER_SECOND;
      this.targetVelocity = target + delta * SCROLL_GAIN;
      this.direction = direction;
      if (this.frame === null) {
        this.previousTime = this.document.timeline.currentTime;
        this.frame = this.environment.requestAnimationFrame(this.tick);
      }
    }

    sync() {
      if (this.frame !== null) this.environment.cancelAnimationFrame(this.frame);
      this.frame = null;
      this.lastTouch = null;
      this.targetVelocity = this.direction * IDLE_PIXELS_PER_SECOND;
      this.setVelocity(this.targetVelocity);
      const paused = this.reducedMotion() || this.document.hidden;
      for (const { animation } of this.layers) {
        if (paused) animation.pause();
        else animation.play();
      }
    }

    reducedMotion() { return this.preferences.reduceMotion(this.preference.matches); }

    setVelocity(velocity) {
      const reverse = velocity < 0;
      for (const { animation, duration } of this.layers) {
        if (reverse !== (this.velocity < 0)) {
          // Mirror the phase so reversing never jumps or runs into the start of the timeline.
          animation.currentTime = duration - animation.currentTime % duration;
          animation.effect.updateTiming({ direction: reverse ? 'reverse' : 'normal' });
        }
        animation.updatePlaybackRate(Math.abs(velocity) / IDLE_PIXELS_PER_SECOND);
      }
      this.velocity = velocity;
    }

    animate(timestamp) {
      const seconds = (timestamp - this.previousTime) / MILLISECONDS_PER_SECOND;
      this.previousTime = timestamp;
      const settling = Math.exp(-seconds / SETTLE_SECONDS);
      const inertia = Math.exp(-seconds / INERTIA_SECONDS);
      const idle = this.direction * IDLE_PIXELS_PER_SECOND;
      const impulse = (this.targetVelocity - idle) * SETTLE_SECONDS / (SETTLE_SECONDS - INERTIA_SECONDS);
      const momentum = this.velocity - idle - impulse;
      const velocity = idle + impulse * settling + momentum * inertia;
      this.targetVelocity = idle + (this.targetVelocity - idle) * settling;
      // The browser keeps moving each layer without a permanent JavaScript frame loop.
      if (Math.max(Math.abs(velocity - idle), Math.abs(this.targetVelocity - idle)) < SETTLED_SPEED_DELTA) {
        this.setVelocity(idle);
        this.targetVelocity = idle;
        this.frame = null;
        return;
      }
      this.setVelocity(velocity);
      this.frame = this.environment.requestAnimationFrame(this.tick);
    }
  }

  global.OsuMastheadMotion = MastheadMotion;
})(globalThis);
