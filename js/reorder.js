(function (global) {
  'use strict';

  const DRAG_DISTANCE = 5;
  const SCROLL_EDGE = 26;
  const SCROLL_STEP = 7;
  const STEPS = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };

  function move(items, from, to) {
    const remaining = items.filter((_, index) => index !== from);
    return [...remaining.slice(0, to), items[from], ...remaining.slice(to)];
  }

  function moveVisible(items, visible, positions) {
    const order = move(visible, positions.from, positions.to);
    const slots = new Set(visible);
    let index = 0;
    return items.map(item => slots.has(item) ? order[index++] : item);
  }

  function nearest(list, point) {
    const bounds = list.getBoundingClientRect();
    const { clientX, clientY } = point;
    if (clientX < bounds.left || clientX > bounds.right || clientY < bounds.top || clientY > bounds.bottom) return;
    let best = Infinity;
    let target;
    for (const child of list.children) {
      if (child.hidden) continue;
      const rect = child.getBoundingClientRect();
      const horizontal = Math.max(rect.left - clientX, clientX - rect.right, 0);
      const vertical = Math.max(rect.top - clientY, clientY - rect.bottom, 0);
      const distance = Math.hypot(horizontal, vertical);
      if (distance >= best) continue;
      best = distance;
      target = child;
    }
    return target;
  }

  const dropClasses = ['drop-before', 'drop-after', 'drop-inside'];
  const defaultPlacement = ({ from, to }) => from > to ? 'before' : 'after';

  class Sortable {
    constructor(list, { item, handle, onMove, placement = defaultPlacement, onArrow, scroller = list }) {
      this.placement = placement;
      this.list = list;
      this.scroller = scroller;
      this.item = item;
      this.handle = handle;
      this.onMove = onMove;
      list.addEventListener('pointerdown', event => this.start(event));
      list.addEventListener('pointermove', event => this.track(event));
      list.addEventListener('pointerup', event => this.finish(event));
      list.addEventListener('touchmove', event => {
        if (this.drag?.point && event.cancelable) event.preventDefault();
      }, { passive: false });
      list.addEventListener('lostpointercapture', event => this.finish(event));
      list.addEventListener('click', event => {
        if (!this.ignoreClick || !event.detail) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        this.ignoreClick = false;
      }, true);
      list.addEventListener('keydown', event => {
        const source = event.target.closest(item);
        if (event.defaultPrevented || !source || !event.altKey || !STEPS[event.key]) return;
        event.preventDefault();
        const from = this.index(source);
        if (onArrow) return onArrow(from, event.key);
        const to = from + STEPS[event.key];
        if (list.children[to]) onMove(from, to);
      });
    }

    index(child) {
      return [...this.list.children].indexOf(child);
    }

    start(event) {
      this.ignoreClick = false;
      if (this.drag || !event.isPrimary || event.button !== 0 || !event.target.closest(this.handle)) return;
      const source = event.target.closest(this.item);
      if (!source || this.list.children.length < 2) return;
      this.drag = { source, start: event, pointerId: event.pointerId };
      event.target.setPointerCapture(event.pointerId);
    }

    track(event) {
      if (this.drag?.pointerId !== event.pointerId) return;
      const { start, point, source } = this.drag;
      if (!point && Math.hypot(start.clientX - event.clientX, start.clientY - event.clientY) < DRAG_DISTANCE) return;
      this.drag = { ...this.drag, point: event };
      if (point) return;
      source.classList.add('is-moving');
      this.list.classList.add('sorting');
      this.animate();
    }

    destination(source, point) {
      const target = nearest(this.list, point);
      if (!target || source === target) return {};
      const from = this.index(source);
      const to = this.index(target);
      const { top, height } = target.getBoundingClientRect();
      const placement = this.placement({ from, to, fraction: (point.clientY - top) / height });
      return { target, from, to, placement };
    }

    animate() {
      const { point, source, target } = this.drag;
      const { top, bottom } = this.scroller.getBoundingClientRect();
      if (point.clientY < top + SCROLL_EDGE) this.scroller.scrollBy(0, -SCROLL_STEP);
      else if (point.clientY > bottom - SCROLL_EDGE) this.scroller.scrollBy(0, SCROLL_STEP);
      const { target: next, placement } = this.destination(source, point);
      if (next !== target || placement !== this.drag.placement) {
        target?.classList.remove(...dropClasses);
        this.drag = { ...this.drag, target: next, placement };
        if (placement) next.classList.add('drop-' + placement);
      }
      this.frame = requestAnimationFrame(() => this.animate());
    }

    finish(event) {
      if (event.pointerId !== this.drag?.pointerId) return;
      cancelAnimationFrame(this.frame);
      const { point, source, target } = this.drag;
      source.classList.remove('is-moving');
      target?.classList.remove(...dropClasses);
      this.list.classList.remove('sorting');
      this.ignoreClick = Boolean(point);
      this.drag = null;
      if (!point || event.type !== 'pointerup') return;
      const { from, to, placement } = this.destination(source, event);
      if (placement) this.onMove(from, to, placement);
    }
  }

  const api = { bind: (list, options) => new Sortable(list, options), move, moveVisible };
  if (typeof module !== 'undefined') module.exports = api;
  else global.OsuReorder = api;
})(globalThis);
