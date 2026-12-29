/*
 * OsuBBCode — raw osu! BBCode -> safe HTML for the description editor preview.
 *
 * Mirrors the tags and HTML structure of ppy/osu-web (BBCodeForDB + BBCodeFromDB)
 * so the preview can reuse osu-web's bbcode styling, while parsing arbitrary
 * (possibly malformed) user input safely: every text run and attribute is
 * escaped, URLs are scheme-checked, and unknown/unclosed tags fall back to
 * literal text with a warning instead of producing broken markup.
 */
(function (global) {
  'use strict';

  const l10n = typeof module !== 'undefined' ? require('./localization') : globalThis.OsuLocalization;

  var RAW_TAGS = { code: 1, imagemap: 1, img: 1, audio: 1, youtube: 1, profile: 1, url: 1, email: 1 };

  var SIZE_KEYWORDS = { tiny: 50, small: 85, normal: 100, large: 150 };

  var TAG_RE = /\[(\/?)([A-Za-z][A-Za-z]*|\*)(?:=([^\]]*))?\]/y;

  var AUTOLINK_RE = /(?:https?:\/\/|ftp:\/\/|www\.)[^\s<>"']+|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

  var EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

  var ALLOWED_SCHEME_RE = /^(?:https?:\/\/|ftp:\/\/|mailto:|osu:\/\/)/i;

  // ------------------------------------------------------------------ helpers

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (ch) {
      switch (ch) {
        case '&': return '&amp;';
        case '<': return '&lt;';
        case '>': return '&gt;';
        case '"': return '&quot;';
        case "'": return '&#39;';
        default: return ch;
      }
    });
  }

  function isHttpUrl(url) {
    return /^(?:https?:\/\/|\/\/)[^\s<>"']+$/i.test(url);
  }

  function sanitizeUrl(url) {
    var value = String(url || '').trim();
    if (!value || /\s/.test(value)) return null;
    if (!ALLOWED_SCHEME_RE.test(value)) return null;
    // Require something after the scheme's `//` (or after `mailto:`).
    if (/^(?:https?|ftp|osu):\/\/$/i.test(value)) return null;
    if (/^mailto:$/i.test(value)) return null;
    return value;
  }

  function isEmail(value) {
    return EMAIL_RE.test(value);
  }

  function parseColor(raw) {
    if (raw == null) return null;
    var value = raw.trim();
    if (/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value)) return value;
    if (/^[A-Za-z]{3,20}$/.test(value) && value.toLowerCase() !== 'transparent') return value.toLowerCase();
    return null;
  }

  function parseSize(raw) {
    if (raw == null) return null;
    var value = raw.trim().toLowerCase();
    if (Object.prototype.hasOwnProperty.call(SIZE_KEYWORDS, value)) return SIZE_KEYWORDS[value];
    if (/^\d+$/.test(value)) {
      var n = parseInt(value, 10);
      return Math.min(200, Math.max(30, n));
    }
    return null;
  }

  function parseYoutubeId(raw) {
    var value = String(raw || '').trim();
    if (!value) return null;
    var match = /(?:youtu\.be\/|youtube\.com\/(?:embed\/|shorts\/|watch\?v=))([^?&#\s/]+)/i.exec(value);
    if (match) value = match[1];
    value = value.replace(/[?&].*$/, '');
    return /^[A-Za-z0-9_-]{6,20}$/.test(value) ? value : null;
  }

  function stripLeadingNewlines(value, max) {
    var count = 0;
    while (count < value.length && count < max && value.charAt(count) === '\n') count++;
    return count === 0 ? value : value.slice(count);
  }

  function pushText(chunks, text, start) {
    if (!text) return;
    var last = chunks.length ? chunks[chunks.length - 1] : null;
    if (last && last.text !== undefined) {
      last.text += text;
    } else {
      chunks.push({ text, start });
    }
  }

  function pushHtml(chunks, html) {
    if (!html) return;
    chunks.push({ html: html });
  }

  function trimStartChunks(chunks, mode) {
    var remaining = mode === 'one' ? 1 : mode === 'two' ? 2 : Infinity;
    while (chunks.length > 0) {
      var first = chunks[0];
      if (first.text === undefined) break;
      var s = first.text;
      var strip = 0;
      if (mode === 'ws') {
        var m = /^\s+/.exec(s);
        strip = m ? m[0].length : 0;
      } else {
        while (strip < s.length && strip < remaining && s.charAt(strip) === '\n') strip++;
      }
      if (strip === 0) {
        if (s === '') { chunks.shift(); continue; }
        break;
      }
      remaining -= strip;
      first.text = s.slice(strip);
      if (first.start != null) first.start += strip;
      if (first.text === '') {
        chunks.shift();
        if (remaining <= 0) break;
      } else {
        break;
      }
    }
  }

  function trimEndChunks(chunks, mode) {
    var remaining = mode === 'one' ? 1 : mode === 'two' ? 2 : Infinity;
    while (chunks.length > 0) {
      var last = chunks[chunks.length - 1];
      if (last.text === undefined) break;
      var s = last.text;
      var strip = 0;
      if (mode === 'ws') {
        var m = /\s+$/.exec(s);
        strip = m ? m[0].length : 0;
      } else {
        while (strip < s.length && strip < remaining && s.charAt(s.length - 1 - strip) === '\n') strip++;
      }
      if (strip === 0) {
        if (s === '') { chunks.pop(); continue; }
        break;
      }
      remaining -= strip;
      last.text = s.slice(0, s.length - strip);
      if (last.text === '') {
        chunks.pop();
        if (remaining <= 0) break;
      } else {
        break;
      }
    }
  }

  function lineOf(src, pos) {
    var line = 1;
    var limit = Math.min(pos, src.length);
    for (var i = 0; i < limit; i++) {
      if (src.charCodeAt(i) === 10) line++;
    }
    return line;
  }

  // ------------------------------------------------------------------ text

  function trimAutolink(candidate) {
    var t = candidate;
    for (;;) {
      if (!t) return '';
      var c = t.charAt(t.length - 1);
      if ('.,;:!?\'"'.indexOf(c) !== -1) { t = t.slice(0, -1); continue; }
      if (c === ')') {
        var close = (t.match(/\)/g) || []).length;
        var open = (t.match(/\(/g) || []).length;
        if (close > open) { t = t.slice(0, -1); continue; }
      }
      if (c === ']') {
        var closeB = (t.match(/\]/g) || []).length;
        var openB = (t.match(/\[/g) || []).length;
        if (closeB > openB) { t = t.slice(0, -1); continue; }
      }
      break;
    }
    if (/^(?:https?:\/\/|ftp:\/\/)$/i.test(t)) return '';
    return t;
  }

  function location(start, length) {
    return start == null ? '' : ' data-offset="' + start + '" data-length="' + length + '"';
  }

  function pairLocation(open, close) {
    return ' data-bb="' + open.name + '" data-range="' + [open.start, open.end, close.start, close.end].join(':') + '"';
  }

  function renderText(raw, ctx, start) {
    if (!raw) return '';
    function plain(text, offset) {
      const html = escapeHtml(text).replace(/\n/g, '<br>');
      if (!text || start == null) return html;
      return '<span' + location(start + offset, text.length) + '>' + html + '</span>';
    }
    if (ctx.inLink) return plain(raw, 0);
    var out = '';
    var last = 0;
    var match;
    AUTOLINK_RE.lastIndex = 0;
    while ((match = AUTOLINK_RE.exec(raw)) !== null) {
      var prev = match.index > 0 ? raw.charAt(match.index - 1) : '';
      if (prev && /[A-Za-z0-9_@./:-]/.test(prev)) {
        AUTOLINK_RE.lastIndex = match.index + 1;
        continue;
      }
      var candidate = trimAutolink(match[0]);
      if (!candidate) {
        AUTOLINK_RE.lastIndex = match.index + 1;
        continue;
      }
      out += plain(raw.slice(last, match.index), last);
      var href;
      if (/^www\./i.test(candidate)) {
        href = 'http://' + candidate;
      } else if (candidate.indexOf('@') !== -1 && !/^(?:https?|ftp):\/\//i.test(candidate)) {
        href = 'mailto:' + candidate;
      } else {
        href = candidate;
      }
      const attrs = start == null ? '' : location(start + match.index, candidate.length) + ' data-bb="auto"';
      out += '<a' + attrs + ' href="' + escapeHtml(href) + '" rel="nofollow noopener noreferrer" target="_blank">' +
        escapeHtml(candidate) + '</a>';
      last = match.index + candidate.length;
      AUTOLINK_RE.lastIndex = last;
    }
    out += plain(raw.slice(last), last);
    return out;
  }

  function locatedText(chunk, ctx) {
    let offset = chunk.start;
    return chunk.text.split('\n').map(line => {
      const start = offset;
      offset += line.length + 1;
      return renderText(line, ctx, start);
    }).join('<br>');
  }

  function finalizeChunks(chunks, ctx) {
    var out = '';
    for (var i = 0; i < chunks.length; i++) {
      var chunk = chunks[i];
      if (chunk.start != null) out += locatedText(chunk, ctx);
      else out += chunk.text !== undefined ? renderText(chunk.text, ctx) : chunk.html;
    }
    return out;
  }

  // ------------------------------------------------------------------ tokenizer

  function tokenize(src) {
    var tokens = [];
    var i = 0;
    var textStart = 0;

    function flush(end) {
      if (end > textStart) {
        tokens.push({ type: 'text', value: src.slice(textStart, end), start: textStart, end: end });
      }
    }

    while (i < src.length) {
      if (src.charCodeAt(i) !== 91 /* [ */) { i++; continue; }

      // [box=title]: allow balanced nested brackets in the title, like osu-web's parseBox.
      if (/^\[box=/i.test(src.slice(i, i + 5))) {
        var j = i + 5;
        var depth = 1;
        while (j < src.length) {
          var ch = src.charAt(j);
          if (ch === '[') depth++;
          else if (ch === ']') {
            depth--;
            if (depth === 0) break;
          }
          j++;
        }
        if (depth === 0) {
          flush(i);
          tokens.push({
            type: 'open',
            name: 'box',
            attr: src.slice(i + 5, j),
            raw: src.slice(i, j + 1),
            start: i,
            end: j + 1,
          });
          i = j + 1;
          textStart = i;
          continue;
        }
      }

      TAG_RE.lastIndex = i;
      var m = TAG_RE.exec(src);
      if (m) {
        flush(i);
        var raw = m[0];
        var name = m[2].toLowerCase();
        if (m[1] === '/') {
          tokens.push({ type: 'close', name: name, raw: raw, start: i, end: i + raw.length });
        } else {
          tokens.push({
            type: 'open',
            name: name,
            attr: m[3] === undefined ? null : m[3],
            raw: raw,
            start: i,
            end: i + raw.length,
          });
        }
        i += raw.length;
        textStart = i;
        continue;
      }
      i++;
    }
    flush(src.length);
    return tokens;
  }

  // trim whitespace-only text at both ends of a token list (copies boundary tokens)
  function trimTokens(tokens) {
    var out = tokens.slice();
    while (out.length > 0 && out[0].type === 'text') {
      var first = out[0];
      var v = first.value.replace(/^\s+/, '');
      if (!v) { out.shift(); continue; }
      if (v !== first.value) out[0] = { type: 'text', value: v, start: first.end - v.length, end: first.end };
      break;
    }
    while (out.length > 0 && out[out.length - 1].type === 'text') {
      var last = out[out.length - 1];
      var w = last.value.replace(/\s+$/, '');
      if (!w) { out.pop(); continue; }
      if (w !== last.value) out[out.length - 1] = { type: 'text', value: w, start: last.start, end: last.start + w.length };
      break;
    }
    return out;
  }

  function findCloseToken(tokens, fromIndex, name) {
    for (var j = fromIndex + 1; j < tokens.length; j++) {
      var tk = tokens[j];
      if (tk.type === 'close' && tk.name === name) return j;
    }
    return -1;
  }

  // ------------------------------------------------------------------ imagemap

  function renderImagemap(raw, offset) {
    var lines = raw.split('\n').map(function (line) { return line.trim(); }).filter(Boolean);
    if (lines.length < 2) return null;
    var imageUrl = lines[0];
    if (!isHttpUrl(imageUrl)) return null;
    var links = '';
    for (var i = 1; i < lines.length; i++) {
      var m = /^(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\S+)(?:\s+(.*))?$/.exec(lines[i]);
      if (!m) continue;
      var nums = [m[1], m[2], m[3], m[4]].map(function (n) {
        return Math.min(100, Math.max(0, parseFloat(n)));
      });
      var target = m[5];
      var title = m[6] || '';
      var style = 'left:' + nums[0] + '%;top:' + nums[1] + '%;width:' + nums[2] + '%;height:' + nums[3] + '%';
      const hint = title ? ' title="' + escapeHtml(title) + '"' : '';
      if (target === '#') {
        links += '<span class="imagemap__link" style="' + style + '"' + hint + '></span>';
      } else if (/^(?:https?:\/\/|mailto:)[^\s"'<>]+$/i.test(target)) {
        links += '<a class="imagemap__link" href="' + escapeHtml(target) + '" style="' + style + '"' +
          hint + ' aria-label="' + escapeHtml(title || target) + '"' +
          ' rel="nofollow noopener noreferrer" target="_blank"></a>';
      }
    }
    if (!links) return null;
    const location = offset == null ? '' : ` data-offset="${offset + raw.indexOf(imageUrl)}" data-length="${imageUrl.length}"`;
    return '<div class="imagemap"' + location + '><img class="imagemap__image" loading="lazy" referrerpolicy="no-referrer" src="' +
      escapeHtml(imageUrl) + '" alt="">' + links + '</div>';
  }

  // ------------------------------------------------------------------ parser

  function Renderer(src, options = {}) {
    this.src = String(src == null ? '' : src).replace(/\r\n?/g, '\n');
    this.tokens = tokenize(this.src);
    this.locate = options.locate;
    this.rootTokens = this.tokens;
    this.ranges = options.ranges;
    this.pos = 0;
    this.warnings = [];
  }

  Renderer.prototype.warn = function (message, pos) {
    if (this.warnings.length >= 40) return;
    var text = pos == null ? message : l10n.t("bbcode.line-value-value", [lineOf(this.src, pos), message]);
    if (this.warnings.indexOf(text) === -1) this.warnings.push(text);
  };

  Renderer.prototype.render = function () {
    var result = this.parseSequence(null, { inLink: false });
    return {
      html: finalizeChunks(result.chunks, { inLink: false }),
      warnings: this.warnings,
    };
  };

  /*
   * Parses tokens until the matching close tag in `stopInfo` (consumed) or EOF.
   * Returns chunks (raw text runs + rendered html runs) so callers can trim
   * boundary whitespace before text is escaped / turned into <br>.
   */
  Renderer.prototype.parseSequence = function (stopInfo, ctx) {
    var chunks = [];
    var pendingEat = 0;

    while (this.pos < this.tokens.length) {
      var t = this.tokens[this.pos];

      if (t.type === 'text') {
        var value = t.value;
        if (pendingEat > 0) {
          value = stripLeadingNewlines(value, pendingEat);
          pendingEat = 0;
          if (!value) { this.pos++; continue; }
        }
        pushText(chunks, value, this.locate ? t.end - value.length : undefined);
        this.pos++;
        continue;
      }

      pendingEat = 0;

      if (t.type === 'close') {
        if (stopInfo && t.name === stopInfo.name) {
          this.pos++;
          return { chunks: chunks, closed: true, closeRaw: t.raw };
        }
        this.warn(l10n.t("bbcode.unexpected-closing-tag-value", [t.raw]), t.start);
        pushHtml(chunks, escapeHtml(t.raw));
        this.pos++;
        continue;
      }

      // open tag
      var res = this.handleOpen(t, ctx);
      if (this.ranges && !stopInfo && this.tokens === this.rootTokens) {
        this.ranges.push({ start: t.start, end: this.tokens[this.pos - 1].end });
      }
      if (res) {
        if (res.html) pushHtml(chunks, res.html);
        if (res.eatAfter) pendingEat = res.eatAfter;
      }
    }

    if (stopInfo) this.warn(l10n.t("bbcode.value-is-not-closed", [stopInfo.name]), stopInfo.pos);
    return { chunks: chunks, closed: false };
  };

  Renderer.prototype.parseSubTokens = function (tokens, ctx) {
    var savedTokens = this.tokens;
    var savedPos = this.pos;
    this.tokens = tokens;
    this.pos = 0;
    try {
      return this.parseSequence(null, ctx).chunks;
    } finally {
      this.tokens = savedTokens;
      this.pos = savedPos;
    }
  };

  /*
   * Generic paired tag. `wrap(innerHtml)` returns the final html, or null to
   * render the opening/closing tags literally (invalid attributes, etc.).
   */
  Renderer.prototype.paired = function (t, ctx, opts) {
    opts = opts || {};
    var openPos = t.start;
    this.pos++;
    var childCtx = opts.childCtx || ctx;
    var closeName = opts.closeName || t.name;
    var inner = this.parseSequence({ name: closeName, pos: openPos }, childCtx);

    if (inner.closed) {
      var html = opts.wrap ? opts.wrap('') : null; // probe validity without side effects
      if (html == null) {
        return {
          html: escapeHtml(t.raw) + finalizeChunks(inner.chunks, childCtx) + escapeHtml(inner.closeRaw || ('[/' + closeName + ']')),
        };
      }
      if (opts.trimStart) trimStartChunks(inner.chunks, opts.trimStart);
      if (opts.trimEnd) trimEndChunks(inner.chunks, opts.trimEnd);
      const wrapped = opts.wrap(finalizeChunks(inner.chunks, childCtx));
      if (!this.locate || !['url', 'email', 'color'].includes(t.name)) return { html: wrapped, eatAfter: opts.eatAfter || 0 };
      const attrs = pairLocation(t, this.tokens[this.pos - 1]);
      return { html: wrapped.replace(/^<\w+/, tag => tag + attrs) };
    }

    // unclosed: keep the opening tag literal, contents stay parsed
    return { html: escapeHtml(t.raw) + finalizeChunks(inner.chunks, childCtx) };
  };

  Renderer.prototype.pairedLiteral = function (t, ctx, closeName) {
    var openPos = t.start;
    this.pos++;
    var inner = this.parseSequence({ name: closeName || t.name, pos: openPos }, ctx);
    var html = escapeHtml(t.raw) + finalizeChunks(inner.chunks, ctx);
    if (inner.closed) html += escapeHtml(inner.closeRaw || ('[/' + (closeName || t.name) + ']'));
    return { html: html };
  };

  Renderer.prototype.handleQuote = function (t, ctx) {
    var author = null;
    if (t.attr != null) {
      var a = t.attr.trim();
      if (a.length >= 2 && a.charAt(0) === '"' && a.charAt(a.length - 1) === '"') a = a.slice(1, -1);
      else if (a.length >= 12 && a.indexOf('&quot;') === 0 && a.slice(-6) === '&quot;') a = a.slice(6, -6);
      author = a.trim() || null;
    }
    var openTag = author == null
      ? '<blockquote>'
      : '<blockquote><h4>' + escapeHtml(author) + ' wrote:</h4>';
    return this.paired(t, ctx, {
      wrap: function (inner) { return openTag + inner + '</blockquote>'; },
      trimStart: 'ws',
      trimEnd: 'ws',
      eatAfter: 2,
    });
  };

  Renderer.prototype.handleBox = function (t, ctx) {
    var isSpoiler = t.name === 'spoilerbox';
    var title = isSpoiler || t.attr == null ? 'SPOILER' : t.attr.trim();
    const label = title ? '' : l10n.t("bbcode.aria-label-toggle-collapsed-content");
    var openPos = t.start;
    this.pos++;
    var inner = this.parseSequence({ name: t.name, pos: openPos }, ctx);

    function make(body) {
      return '<div class="js-spoilerbox bbcode-spoilerbox js-spoilerbox--open">' +
        '<a class="js-spoilerbox__link bbcode-spoilerbox__link" href="#" role="button" aria-expanded="true"' + label + '>' +
          '<span class="bbcode-spoilerbox__link-icon" aria-hidden="true"></span>' +
          '<span class="bbcode-spoilerbox__link-text">' + escapeHtml(title) + '</span>' +
        '</a>' +
        '<div class="js-spoilerbox__body bbcode-spoilerbox__body">' + body + '</div>' +
      '</div>';
    }

    if (inner.closed) {
      trimStartChunks(inner.chunks, 'newlines');
      trimEndChunks(inner.chunks, 'newlines');
      return { html: make(finalizeChunks(inner.chunks, ctx)), eatAfter: 1 };
    }
    return { html: escapeHtml(t.raw) + finalizeChunks(inner.chunks, ctx) };
  };

  Renderer.prototype.handleList = function (t, ctx) {
    var openPos = t.start;
    var ordered = t.attr != null && t.attr.trim() !== '';
    var tokens = this.tokens;

    // Locate the matching [/list], skipping nested lists and raw tag contents.
    var closeIdx = -1;
    var depth = 0;
    for (var j = this.pos + 1; j < tokens.length; j++) {
      var tk = tokens[j];
      if (tk.type === 'open') {
        if (RAW_TAGS[tk.name]) {
          var rc = findCloseToken(tokens, j, tk.name);
          if (rc !== -1) j = rc;
          continue;
        }
        if (tk.name === 'list') depth++;
      } else if (tk.type === 'close') {
        if (tk.name === 'list') {
          if (depth === 0) { closeIdx = j; break; }
          depth--;
        }
      }
    }

    if (closeIdx === -1) {
      this.warn(l10n.t("bbcode.list-is-not-closed"), openPos);
      this.pos++;
      return { html: escapeHtml(t.raw) };
    }

    // Split the list body into the optional title and items at top-level [*].
    var parts = [[]];
    depth = 0;
    for (var k = this.pos + 1; k < closeIdx; k++) {
      var tok = tokens[k];
      if (tok.type === 'open') {
        if (RAW_TAGS[tok.name]) {
          var r = findCloseToken(tokens, k, tok.name);
          var end = (r === -1 || r >= closeIdx) ? closeIdx - 1 : r;
          for (var n = k; n <= end; n++) parts[parts.length - 1].push(tokens[n]);
          k = end;
          continue;
        }
        if (tok.name === '*') {
          if (depth === 0) { parts.push([]); continue; }
        } else if (tok.name === 'list') {
          depth++;
        }
      } else if (tok.type === 'close') {
        if (tok.name === '*') {
          if (depth === 0) continue; // optional [/*] item terminator
        } else if (tok.name === 'list') {
          depth = Math.max(0, depth - 1);
        }
      }
      parts[parts.length - 1].push(tok);
    }

    this.pos = closeIdx + 1;

    var html = '';
    var titleTokens = trimTokens(parts[0]);
    if (titleTokens.length > 0) {
      var titleHtml = finalizeChunks(this.parseSubTokens(titleTokens, ctx), ctx);
      html += '<ul class="bbcode__list-title"><li>' + titleHtml + '</li></ul>';
    }

    html += ordered ? '<ol>' : '<ol class="unordered">';
    for (var p = 1; p < parts.length; p++) {
      var itemTokens = trimTokens(parts[p]);
      var itemHtml = itemTokens.length ? finalizeChunks(this.parseSubTokens(itemTokens, ctx), ctx) : '';
      html += '<li>' + itemHtml + '</li>';
    }
    html += '</ol>';
    return { html: html, eatAfter: 2 };
  };

  Renderer.prototype.handleRaw = function (t, ctx, kind) {
    var tokens = this.tokens;
    var closeIdx = findCloseToken(tokens, this.pos, t.name);
    if (closeIdx === -1) {
      this.warn(l10n.t("bbcode.value-is-not-closed", [t.name]), t.start);
      this.pos++;
      return { html: escapeHtml(t.raw) };
    }
    var closeTok = tokens[closeIdx];
    var raw = this.src.slice(t.end, closeTok.start);
    var literal = escapeHtml(this.src.slice(t.start, closeTok.end));
    this.pos = closeIdx + 1;
    const rawLocation = this.locate ? location(t.start, closeTok.end - t.start) + ' data-bb="atomic"' : '';

    switch (kind) {
      case 'img': {
        var imgUrl = raw.trim();
        if (!isHttpUrl(imgUrl)) {
          this.warn(l10n.t("bbcode.unable-to-parse-the-image-url"), t.start);
          return { html: literal };
        }
        const attrs = this.locate ? location(t.end + raw.indexOf(imgUrl), imgUrl.length) + pairLocation(t, closeTok) : '';
        return {
          get html() { return l10n.t("bbcode.unable-to-load-image-value", [attrs, escapeHtml(imgUrl), escapeHtml(imgUrl)]); },
        };
      }
      case 'audio': {
        var audioUrl = raw.trim();
        if (!isHttpUrl(audioUrl)) {
          this.warn(l10n.t("bbcode.unable-to-parse-the-audio-url"), t.start);
          return { html: literal };
        }
        return { html: '<audio controls preload="none" src="' + escapeHtml(audioUrl) + '"></audio>' };
      }
      case 'youtube': {
        var videoId = parseYoutubeId(raw);
        if (!videoId) {
          this.warn(l10n.t("bbcode.unable-to-parse-the-video-id"), t.start);
          return { html: literal };
        }
        return {
          get html() { return l10n.t("bbcode.pattern", [videoId]); },
        };
      }
      case 'code': {
        var content = raw.replace(/^\n+|\n+$/g, '');
        return { html: '<pre>' + escapeHtml(content) + '</pre>', eatAfter: 1 };
      }
      case 'imagemap': {
        var mapHtml = renderImagemap(raw, this.locate ? t.end : undefined);
        if (mapHtml == null) {
          this.warn(l10n.t("bbcode.unable-to-parse-imagemap"), t.start);
          return { html: literal };
        }
        return { html: mapHtml, eatAfter: 1 };
      }
      case 'profile': {
        if (ctx.inLink) return { html: literal };
        var id = (t.attr || '').trim();
        var profileName = raw.trim();
        // osu! only accepts a numeric user id in [profile=ID]; an invalid
        // attribute makes the website leave the tag as literal text.
        if (id && !/^\d+$/.test(id)) {
          this.warn(l10n.t("bbcode.unable-to-parse-profile-the-id"), t.start);
          return { html: literal };
        }
        if (!profileName && !id) {
          this.warn(l10n.t("bbcode.unable-to-parse-profile"), t.start);
          return { html: literal };
        }
        var href = id
          ? 'https://osu.ppy.sh/users/' + id
          : 'https://osu.ppy.sh/users/' + encodeURIComponent(profileName);
        var label = profileName || ('#' + id);
        return {
          html: '<a class="bbcode-profile"' + rawLocation + ' href="' + escapeHtml(href) +
            '" rel="nofollow noopener noreferrer" target="_blank">' + escapeHtml(label) + '</a>',
        };
      }
      case 'url': {
        var url = raw.trim();
        var urlHref = sanitizeUrl(url);
        if (!urlHref) {
          this.warn(l10n.t("bbcode.unable-to-parse-the-url-in"), t.start);
          return { html: literal };
        }
        return {
          html: '<a' + rawLocation + ' href="' + escapeHtml(urlHref) +
            '" rel="nofollow noopener noreferrer" target="_blank">' + escapeHtml(url) + '</a>',
        };
      }
      case 'email': {
        var addr = raw.trim();
        if (!isEmail(addr)) {
          this.warn(l10n.t("bbcode.unable-to-parse-the-address-in"), t.start);
          return { html: literal };
        }
        return { html: '<a' + rawLocation + ' href="mailto:' + escapeHtml(addr) + '" rel="nofollow">' + escapeHtml(addr) + '</a>' };
      }
      default:
        return { html: literal };
    }
  };

  Renderer.prototype.handleOpen = function (t, ctx) {
    var name = t.name;

    switch (name) {
      case 'b':
        return this.paired(t, ctx, { wrap: function (h) { return '<strong>' + h + '</strong>'; } });
      case 'i':
        return this.paired(t, ctx, { wrap: function (h) { return '<em>' + h + '</em>'; } });
      case 'u':
        return this.paired(t, ctx, { wrap: function (h) { return '<u>' + h + '</u>'; } });
      case 's':
      case 'strike':
        return this.paired(t, ctx, { wrap: function (h) { return '<del>' + h + '</del>'; } });
      case 'spoiler':
        return this.paired(t, ctx, { wrap: function (h) { return '<span class="spoiler">' + h + '</span>'; } });
      case 'c':
        return this.paired(t, ctx, { wrap: function (h) { return '<code>' + h + '</code>'; } });
      case 'heading':
        return this.paired(t, ctx, { wrap: function (h) { return '<h2>' + h + '</h2>'; }, eatAfter: 1 });
      case 'centre':
      case 'center':
      case 'left':
      case 'right': {
        var align = name === 'center' ? 'centre' : name;
        return this.paired(t, ctx, {
          wrap: function (h) { return '<div class="bbcode__align-' + align + '">' + h + '</div>'; },
          trimStart: 'one',
          eatAfter: 1,
        });
      }
      case 'color': {
        var color = parseColor(t.attr);
        if (!color) {
          this.warn(l10n.t("bbcode.unable-to-parse-the-color-in"), t.start);
          return this.pairedLiteral(t, ctx);
        }
        return this.paired(t, ctx, {
          wrap: function (h) { return '<span style="color:' + color + '">' + h + '</span>'; },
        });
      }
      case 'size': {
        var pct = parseSize(t.attr);
        if (pct == null) {
          this.warn(l10n.t("bbcode.unable-to-parse-the-font-size"), t.start);
          return this.pairedLiteral(t, ctx);
        }
        return this.paired(t, ctx, {
          wrap: function (h) { return '<span style="font-size:' + pct + '%">' + h + '</span>'; },
        });
      }
      case 'notice':
        return this.paired(t, ctx, {
          wrap: function (h) { return '<div class="well">' + h + '</div>'; },
          trimStart: 'newlines',
          trimEnd: 'newlines',
          eatAfter: 1,
        });
      case 'quote':
        return this.handleQuote(t, ctx);
      case 'box':
      case 'spoilerbox':
        return this.handleBox(t, ctx);
      case 'list':
        return this.handleList(t, ctx);
      case 'url': {
        if (t.attr == null) return this.handleRaw(t, ctx, 'url');
        if (ctx.inLink) return this.pairedLiteral(t, ctx);
        var href = sanitizeUrl(t.attr.trim());
        if (!href) {
          this.warn(l10n.t("bbcode.unable-to-parse-the-url-in"), t.start);
          return this.pairedLiteral(t, ctx);
        }
        return this.paired(t, ctx, {
          wrap: function (h) {
            // osu! hides links without display text; the preview falls back to
            // the href so [url=link][/url] stays visible while editing.
            return '<a href="' + escapeHtml(href) + '" rel="nofollow noopener noreferrer" target="_blank">' +
              (h.trim() ? h : escapeHtml(href)) + '</a>';
          },
          childCtx: { inLink: true },
        });
      }
      case 'email': {
        if (t.attr == null) return this.handleRaw(t, ctx, 'email');
        if (ctx.inLink) return this.pairedLiteral(t, ctx);
        var addr = t.attr.trim();
        if (!isEmail(addr)) {
          this.warn(l10n.t("bbcode.unable-to-parse-the-address-in"), t.start);
          return this.pairedLiteral(t, ctx);
        }
        return this.paired(t, ctx, {
          wrap: function (h) {
            return '<a href="mailto:' + escapeHtml(addr) + '" rel="nofollow">' +
              (h.trim() ? h : escapeHtml(addr)) + '</a>';
          },
          childCtx: { inLink: true },
        });
      }
      case 'profile':
      case 'img':
      case 'audio':
      case 'youtube':
      case 'code':
      case 'imagemap':
        return this.handleRaw(t, ctx, name);
      case '*':
        this.warn(l10n.t("bbcode.must-be-inside-list"), t.start);
        this.pos++;
        return { html: escapeHtml(t.raw) };
      default:
        this.warn(l10n.t("bbcode.unsupported-tag-value", [t.raw]), t.start);
        this.pos++;
        return { html: escapeHtml(t.raw) };
    }
  };

  // ------------------------------------------------------------------ public API

  function render(source, options) {
    var renderer = new Renderer(source, options);
    return renderer.render();
  }

  function paragraphs(source) {
    if (!source) return [];
    const ranges = [];
    const result = render(source, { ranges });
    if (result.warnings.length) return [{ value: source, gap: '' }];
    const parts = [];
    let index = 0;
    let start = 0;
    for (const newline of source.matchAll(/\n+/g)) {
      while (ranges[index]?.end <= newline.index) index++;
      if (ranges[index]?.start < newline.index || newline.index === start) continue;
      const end = newline.index + newline[0].length;
      if (end === source.length) break;
      parts.push({ value: source.slice(start, newline.index), gap: newline[0] });
      start = end;
    }
    return [...parts, { value: source.slice(start), gap: '' }];
  }

  var api = { render: render, paragraphs };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (global) global.OsuBBCode = api;
})(typeof window !== 'undefined' ? window : globalThis);
