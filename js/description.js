(function (global) {
  'use strict';

  const l10n = typeof module !== 'undefined' ? require('./localization') : globalThis.OsuLocalization;

  const LOCAL_ORIGIN = 'http://127.0.0.1:18764';
  const ID = /^[1-9]\d*$/;
  const SET_LINK = /^(?:https?:\/\/)?osu\.ppy\.sh\/(?:beatmapsets|s)\/([1-9]\d*)\/?(?:[?#][^\s]*)?$/i;

  function parseId(value) {
    const input = value.trim();
    const id = ID.test(input) ? input : SET_LINK.exec(input)?.[1];
    if (!id || !Number.isSafeInteger(Number(id))) throw l10n.error(() => (l10n.t("description.paste-an-osu-beatmapsets-url-or")));
    return id;
  }

  function descriptionOf(set, id) {
    if (!ID.test(id) || String(set?.id) !== id) throw l10n.error(() => (l10n.t("description.the-returned-beatmap-does-not-match")));
    const { artist, title, creator, description } = set;
    if (![artist, title, creator].every(value => typeof value === 'string')) throw l10n.error(() => (l10n.t("description.beatmap-information-is-incomplete")));
    if (description === null) throw l10n.error(() => (l10n.t("description.this-beatmap-has-no-public-description")));
    if (typeof description?.description !== 'string') throw l10n.error(() => (l10n.t("description.the-public-description-field-was-not")));
    return { id, artist, title, creator, html: description.description };
  }

  function wrap(tag, body, value) {
    const attribute = value === undefined ? '' : '=' + value;
    return '[' + tag + attribute + ']' + body + '[/' + tag + ']';
  }

  function address(value, link = false) {
    const protocols = link ? /^(?:https?:\/\/|mailto:|osu:\/\/|ftp:\/\/)/i : /^https?:\/\//i;
    if (!protocols.test(value) || /[\s<>"'\[\]]/.test(value) || !URL.canParse(value)) {
      throw l10n.error(() => (l10n.t("description.the-description-contains-an-invalid-image")));
    }
    return value;
  }

  function plain(value) {
    if (/\[\/?(?:img|url|audio|youtube|imagemap|profile|email|code)(?:=|\])/i.test(value)) {
      throw l10n.error(() => (l10n.t("description.the-text-contains-unescaped-media-or")));
    }
    return value;
  }

  function children(node) {
    return Array.from(node.childNodes, convert).join('');
  }

  function block(node, source) {
    if (!node.nextSibling) return source;
    return source + (node.matches('blockquote, ol, ul') ? '\n\n' : '\n');
  }

  function link(node) {
    const href = address(node.getAttribute('href'), true);
    const user = node.dataset.userId;
    if (ID.test(user) && href === 'https://osu.ppy.sh/users/' + user && !node.childElementCount) {
      return wrap('profile', plain(node.textContent), user);
    }
    return wrap('url', children(node), href);
  }

  function styled(node) {
    const style = node.getAttribute('style') ?? '';
    const body = children(node);
    if (node.classList.contains('spoiler')) return wrap('spoiler', body);
    const color = /^\s*color:\s*(#[\da-f]{3}(?:[\da-f]{3})?|[a-z]+)\s*;?\s*$/i.exec(style);
    if (color) return wrap('color', body, color[1]);
    const size = /^\s*font-size:\s*(\d+)%\s*;?\s*$/i.exec(style);
    if (size) return wrap('size', body, size[1]);
    if (style) throw l10n.error(() => (l10n.t("description.unable-to-reconstruct-this-text-style", [style])));
    return body;
  }

  function list(node) {
    if (node.matches('.bbcode__list-title')) return '';
    const previous = node.previousElementSibling;
    const title = previous?.matches('.bbcode__list-title') ? children(previous.firstElementChild) : '';
    const items = Array.from(node.children, item => '[*]' + children(item)).join('\n');
    const ordered = node.matches('ol:not(.unordered)');
    return block(node, wrap('list', title + items, ordered ? '1' : undefined));
  }

  function quote(node) {
    const heading = node.querySelector(':scope > h4:first-child');
    const name = heading?.textContent.replace(/ wrote:$/, '');
    if (name && /[\[\]\r\n]/.test(name)) throw l10n.error(() => (l10n.t("description.unable-to-reconstruct-the-quote-author")));
    const body = Array.from(node.childNodes).filter(item => item !== heading).map(convert).join('');
    return block(node, wrap('quote', body, name ? '"' + name + '"' : undefined));
  }

  function balancedTitle(title) {
    let depth = 0;
    for (const character of title) {
      if (character === '[') depth++;
      if (character === ']') depth--;
      if (depth < 0) return false;
    }
    return depth === 0;
  }

  function box(node) {
    const title = node.querySelector('.bbcode-spoilerbox__link-text')?.textContent;
    const body = node.querySelector(':scope > .bbcode-spoilerbox__body');
    if (!body || title === undefined || !balancedTitle(title)) throw l10n.error(() => (l10n.t("description.unable-to-reconstruct-the-collapsed-block")));
    return block(node, wrap('box', children(body), title));
  }

  function hotspot(node) {
    const coords = ['left', 'top', 'width', 'height'].map(key => {
      const match = /^(\d+(?:\.\d+)?)%$/.exec(node.style[key]);
      if (!match) throw l10n.error(() => (l10n.t("description.invalid-coordinates-in-an-image-link")));
      return match[1];
    });
    const href = node.getAttribute('href');
    const target = href && href !== '#' ? address(href, true) : '#';
    if (/[\[\]\r\n]/.test(node.title)) throw l10n.error(() => (l10n.t("description.invalid-title-in-an-image-link")));
    return [...coords, target, node.title].join(' ').trimEnd();
  }

  function imagemap(node) {
    const url = address(node.querySelector('.imagemap__image')?.getAttribute('src'));
    const links = Array.from(node.querySelectorAll('.imagemap__link'), hotspot);
    return block(node, wrap('imagemap', ['', url, ...links, ''].join('\n')));
  }

  function division(node) {
    if (node.matches('.bbcode')) return children(node);
    if (node.matches('.bbcode-spoilerbox')) return box(node);
    if (node.matches('.imagemap')) return imagemap(node);
    if (node.matches('.well')) return block(node, wrap('notice', children(node)));
    const alignment = ['centre', 'left', 'right'].find(key => node.classList.contains('bbcode__align-' + key));
    if (alignment) return block(node, wrap(alignment, children(node)));
    throw l10n.error(() => (l10n.t("description.unknown-description-block-value", [node.className])));
  }

  function youtube(node) {
    const match = /^https:\/\/www\.youtube\.com\/embed\/([\w-]+)(?:\?[^\s]*)?$/.exec(node.getAttribute('src'));
    if (!match) throw l10n.error(() => (l10n.t("description.unknown-embedded-video-format")));
    return wrap('youtube', match[1]);
  }

  const INLINE = { strong: 'b', b: 'b', i: 'i', em: 'i', u: 'u', del: 's', s: 's', code: 'c' };
  const ELEMENTS = {
    div: division, span: styled, a: link, ol: list, ul: list, blockquote: quote,
    br: () => '\n', img: node => wrap('img', address(node.getAttribute('src'))),
    h2: node => block(node, wrap('heading', children(node))),
    pre: node => block(node, wrap('code', node.textContent)),
    audio: node => wrap('audio', address(node.getAttribute('src'))), iframe: youtube,
  };

  function convert(node) {
    if (node.nodeType === node.TEXT_NODE) return plain(node.textContent);
    if (node.nodeType === node.COMMENT_NODE) return '';
    const tag = node.localName;
    if (Object.hasOwn(INLINE, tag)) return wrap(INLINE[tag], children(node));
    if (Object.hasOwn(ELEMENTS, tag)) return ELEMENTS[tag](node);
    throw l10n.error(() => (l10n.t("description.this-description-format-is-not-supported", [tag])));
  }

  function toBBCode(html, document) {
    if (typeof html !== 'string') throw l10n.error(() => (l10n.t("description.invalid-description-data")));
    const template = document.createElement('template');
    template.innerHTML = html;
    const text = children(template.content).trim();
    if (!text) throw l10n.error(() => (l10n.t("description.this-beatmap-has-no-public-description")));
    return text;
  }

  const api = { LOCAL_ORIGIN, parseId, descriptionOf, toBBCode };
  if (typeof module !== 'undefined') module.exports = api;
  else global.OsuDescription = api;
})(globalThis);
