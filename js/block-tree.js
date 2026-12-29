/* The editor lists containers and children in the same order as the rendered description. */
(function (global) {
  'use strict';

  function outline(blocks) {
    const rows = [];
    function visit(items, parent) {
      return items.map((block, position) => {
        const path = [...(parent?.path ?? []), position];
        const muted = Boolean(parent?.muted || block.hidden);
        const row = { block, index: rows.length, parent: parent?.index ?? null, path, muted };
        rows.push(row);
        const children = block.type === 'notice' ? visit(block.children, row) : [];
        return { ...row, children };
      });
    }
    const roots = visit(blocks, null);
    return { roots, rows };
  }

  function editList(blocks, path, edit) {
    if (!path.length) return edit(blocks);
    const [index, ...tail] = path;
    const parent = blocks[index];
    const children = editList(parent.children, tail, edit);
    return blocks.with(index, { ...parent, children });
  }

  function replace(blocks, row, items) {
    return editList(blocks, row.path.slice(0, -1), list => list.toSpliced(row.path.at(-1), 1, ...items));
  }

  const contains = (path, other) => path.every((position, offset) => position === other[offset]);

  function destination(row, placement) {
    if (placement === 'inside') return { path: row.path, slot: row.block.children.length };
    const slot = row.path.at(-1) + Number(placement === 'after');
    return { path: row.path.slice(0, -1), slot };
  }

  // Removing a sibling can shift the destination itself or any of its ancestors.
  function afterRemoval(source, destination) {
    const level = source.length - 1;
    const earlier = contains(source.slice(0, -1), destination) && source[level] < destination[level];
    return earlier ? destination.with(level, destination[level] - 1) : destination;
  }

  function move(blocks, { source, target, placement }, reorder) {
    const { path, slot } = destination(target, placement);
    if (contains(source.path, path)) return { blocks, index: source.index };
    const newPath = afterRemoval(source.path, [...path, slot]);
    const to = newPath.at(-1);
    const from = source.path.at(-1);
    const siblings = path.length === source.path.length - 1 && contains(path, source.path);
    const updated = siblings
      ? editList(blocks, path, list => reorder(list, { from, to }))
      : editList(replace(blocks, source, []), newPath.slice(0, -1), list => list.toSpliced(to, 0, source.block));
    const index = outline(updated).rows.findIndex(row => row.path.length === newPath.length && contains(newPath, row.path));
    return { blocks: updated, index };
  }

  function unwrap(blocks, row) {
    const { children, hidden, gap } = row.block;
    const items = children.map((child, i) => ({
      ...child, hidden: child.hidden || hidden, gap: i === children.length - 1 ? gap : child.gap,
    }));
    return replace(blocks, row, items);
  }

  const api = { outline, contains, replace, move, unwrap };
  if (typeof module !== 'undefined') module.exports = api;
  else global.OsuBlockTree = api;
})(globalThis);
