// Convierte el HTML de Foundry a marcado ligero y resuelve enrichers.

export interface TextContext {
  ownerName: string;
  ownerDoc?: any;
  itemFeatures?: Record<string, any> | null;
  itemFeatureKey?: string;
  itemFeatureConfig?: any;
  allDocsById?: Map<string, any>;
  lang?: any;
  warnings: string[];
  attackDamageFormula?: string | null;
  hordeDamage?: string | null;
  attackDamageType?: string | null;
}

interface HtmlNode {
  tag: string;
  attrs: string;
  children: Array<HtmlNode | string>;
}

interface Run {
  text: string;
  bold: boolean;
  italic: boolean;
}

const INLINE_TAGS = new Set(['strong', 'b', 'em', 'i', 'code', 'br', 'span', 'a', 'sub', 'sup']);
const BLOCK_TAGS = new Set(['p', 'div', 'section', 'blockquote', 'ul', 'ol', 'table', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr']);

export function lookupLang(lang: any, key: string): string | null {
  if (!lang || !key) return null;
  const parts = key.split('.');
  let cur: any = lang;
  for (const part of parts) {
    if (cur && typeof cur === 'object' && part in cur) cur = cur[part];
    else return null;
  }
  if (typeof cur === 'string') return cur;
  if (cur && typeof cur === 'object' && typeof cur.name === 'string') return cur.name;
  return null;
}

export function resolveLangString(value: unknown, lang: any): string {
  if (typeof value !== 'string') return value === null || value === undefined ? '' : String(value);
  if (value.startsWith('DAGGERHEART.')) {
    const found = lookupLang(lang, value);
    if (found !== null) return found;
  }
  return value;
}

function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&gt;/gi, '>')
    .replace(/&lt;/gi, '')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/&#(\d+);/g, (_m, n: string) => {
      const code = Number(n);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
    });
}

function extractRefId(ref: string): string | null {
  if (!ref) return null;
  const trimmed = ref.trim();
  const parts = trimmed.split('.');
  return parts.length > 0 ? parts[parts.length - 1] : null;
}

function getByPath(obj: any, path: string): any {
  let cur = obj;
  for (const part of path.split('.')) {
    if (cur === null || cur === undefined) return undefined;
    if (typeof cur !== 'object' && typeof cur !== 'string') return undefined;
    cur = cur[part];
  }
  return cur;
}

function formatConfigValue(value: any, ctx: TextContext): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') {
    if (value.startsWith('@item.tier')) {
      const tier = ctx.ownerDoc?.system?.tier;
      if (tier !== undefined && tier !== null) return String(tier);
    }
    return value.replace(/^@/, '');
  }
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.map((v) => formatConfigValue(v, ctx)).join(', ');
  if (typeof value === 'object') {
    const dice = value.dice ? String(value.dice) : '';
    const bonus = value.bonus !== null && value.bonus !== undefined && value.bonus !== '' ? Number(value.bonus) : null;
    const parts: string[] = [];
    const count = value.multiplier === 'flat' ? Number(value.flatMultiplier ?? 1) : null;
    if (dice) parts.push(`${count !== null ? count : ''}${dice}`.replace(/^0d/, 'd'));
    if (bonus !== null && Number.isFinite(bonus) && bonus !== 0) parts.push(bonus > 0 ? `+ ${bonus}` : `- ${Math.abs(bonus)}`);
    if (Array.isArray(value.type) && value.type.length > 0) parts.push(value.type.join('/'));
    if (parts.length > 0) return parts.join(' ');
    if (typeof value.value === 'string') return formatConfigValue(value.value, ctx);
    return '';
  }
  return String(value);
}

function resolveConfigToken(token: string, ctx: TextContext): { found: boolean; value: string } {
  const m = token.match(/^@?item\.itemFeatures\.([^.]+)\.config(?:\.(.+))?$/);
  if (!m) return { found: false, value: '' };
  const key = m[1];
  const path = m[2] ?? '';
  const features = ctx.itemFeatures ?? ctx.ownerDoc?.system?.itemFeatures;
  if (!features || typeof features !== 'object') return { found: false, value: '' };
  let entry: any = features[key];
  if (!entry) {
    for (const candidate of Object.values(features) as any[]) {
      if (candidate && candidate.value === key) {
        entry = candidate;
        break;
      }
    }
  }
  if (!entry) return { found: false, value: '' };
  let value = path ? getByPath(entry.config ?? {}, path) : entry.config;
  if ((value === undefined || value === null) && path) value = getByPath(entry, path);
  if (value === undefined || value === null) return { found: false, value: '' };
  return { found: true, value: formatConfigValue(value, ctx) };
}

function resolveDocName(target: string, ctx: TextContext): string {
  const id = extractRefId(target);
  if (!id) return '';
  const doc = ctx.allDocsById?.get(id);
  if (doc && typeof doc.name === 'string') return doc.name;
  return id;
}

function resolveLookup(pathWithOptions: string, label: string | undefined, ctx: TextContext): string {
  const path = pathWithOptions.split('|')[0].trim();
  if (path === '@name') return ctx.ownerName;
  if (path === '@system.attack.damageFormula') return ctx.attackDamageFormula ?? '';
  if (path === '@system.typeData.hordeDamage') return ctx.hordeDamage ?? '';
  if (path === '@system.attackDamageType') return ctx.attackDamageType ?? '';

  if (path.startsWith('@item.itemFeatures')) {
    const cfg = resolveConfigToken(path.replace(/\|[^|]*$/, ''), ctx);
    if (cfg.found) return cfg.value;
    return label ?? '';
  }
  if (path === '@item.tier') {
    const tier = ctx.ownerDoc?.system?.tier;
    if (tier !== undefined && tier !== null) return String(tier);
  }

  if (path.startsWith('@') && ctx.ownerDoc) {
    const rawPath = path.slice(1);
    const val = getByPath(ctx.ownerDoc, rawPath);
    if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
      return String(val);
    }
  }
  if (label !== undefined && label !== '') return label;
  return '';
}

function resolveEnrichers(input: string, ctx: TextContext): string {
  let s = resolveLangString(input, ctx.lang);

  // UUID y el formato viejo @Compendium.
  s = s.replace(/@UUID\[([^\]]*)\](?:\{([^}]*)\})?/g, (_m, target: string, label?: string) => {
    if (label !== undefined && label !== '') return label;
    return resolveDocName(target, ctx);
  });
  s = s.replace(/@Compendium\[([^\]]*)\](?:\{([^}]*)\})?/g, (_m, target: string, label?: string) => {
    if (label !== undefined && label !== '') return label;
    return resolveDocName(target, ctx);
  });

  s = s.replace(/@Template\[[^\]]*\]/g, '');

  // @Resolve: usa la etiqueta, salvo que apunte a config de un rasgo de objeto.
  s = s.replace(/@Resolve\[([^\]]*)\](?:\{([^}]*)\})?/g, (_m, _expr: string, label?: string) => {
    if (label !== undefined) return label;
    return '';
  });

  // @Lookup con etiqueta opcional.
  s = s.replace(/@Lookup\[([^\]]*)\](?:\{([^}]*)\})?/g, (_m, path: string, label?: string) => {
    return resolveLookup(path, label, ctx);
  });

  // Tiradas: [[/r X]] y [[/r X]]{etiqueta}.
  s = s.replace(/\[\[\/r\s+([^\]]*?)\]\](?:\{([^}]*)\})?/g, (_m, formula: string, label?: string) => {
    if (label !== undefined && label !== '') return label;
    const inner = formula.trim();
    const brace = inner.match(/^(.*)\{([^}]*)\}$/);
    if (brace) return brace[2];
    return inner;
  });

  // Tiradas de dificultad de Daggerheart: [[/dr trait=... difficulty=...]].
  s = s.replace(/\[\[\/dr\s+([^\]]*)\]\]/g, (_m, attrs: string) => {
    const traitMatch = attrs.match(/trait=["']?([A-Za-z]+)["']?/);
    const diffMatch = attrs.match(/difficulty=["']?(\d+)["']?/);
    const trait = traitMatch ? traitMatch[1].charAt(0).toUpperCase() + traitMatch[1].slice(1) : 'Trait';
    const diff = diffMatch ? ` (${diffMatch[1]})` : '';
    return `${trait} Roll${diff}`;
  });

  // Cualquier otro enricher de tirada se retira.
  s = s.replace(/\[\[[^\]]*\]\]/g, '');

  // @Lookup/@Resolve u otros enrichers genéricos que hayan quedado.
  s = s.replace(/@[A-Za-z]+\[[^\]]*\](?:\{[^}]*\})?/g, (_m) => {
    const label = _m.match(/\{([^}]*)\}$/);
    return label ? label[1] : '';
  });

  return decodeEntities(s);
}

function parseHtml(html: string): HtmlNode {
  const root: HtmlNode = { tag: 'root', attrs: '', children: [] };
  const stack: HtmlNode[] = [root];
  const tokens = html.match(/<[^>]*>|[^<]+/g) ?? [];
  for (const token of tokens) {
    if (!token) continue;
    if (token.startsWith('<')) {
      if (/^<!--/.test(token)) continue;
      const closing = /^<\s*\/\s*([A-Za-z0-9]+)/.exec(token);
      if (closing) {
        const name = closing[1].toLowerCase();
        for (let i = stack.length - 1; i > 0; i -= 1) {
          if (stack[i].tag === name) {
            stack.length = i;
            break;
          }
        }
        continue;
      }
      const opening = /^<\s*([A-Za-z0-9]+)([\s\S]*?)\/?\s*>$/.exec(token);
      if (!opening) continue;
      const name = opening[1].toLowerCase();
      if (name === '!doctype') continue;
      const attrs = opening[2] ?? '';
      const node: HtmlNode = { tag: name, attrs, children: [] };
      stack[stack.length - 1].children.push(node);
      if (name !== 'br' && name !== 'hr' && name !== 'img' && name !== 'input' && name !== 'meta' && name !== 'link') {
        stack.push(node);
      }
      continue;
    }
    stack[stack.length - 1].children.push(token);
  }
  return root;
}

function collectRuns(node: HtmlNode | string, style: { bold: boolean; italic: boolean }, out: Run[], ctx: TextContext): void {
  if (typeof node === 'string') {
    const resolved = resolveEnrichers(node, ctx).replace(/[\t\r\n ]+/g, ' ');
    if (resolved) out.push({ text: resolved, bold: style.bold, italic: style.italic });
    return;
  }
  if (node.tag === 'br') {
    out.push({ text: '\n', bold: false, italic: false });
    return;
  }
  if (node.tag === 'strong' || node.tag === 'b') {
    for (const child of node.children) collectRuns(child, { ...style, bold: true }, out, ctx);
    return;
  }
  if (node.tag === 'em' || node.tag === 'i') {
    for (const child of node.children) collectRuns(child, { ...style, italic: true }, out, ctx);
    return;
  }
  if (node.tag === 'p' || node.tag === 'div' || node.tag === 'section' || node.tag === 'blockquote' || node.tag === 'li') {
    for (const child of node.children) collectRuns(child, style, out, ctx);
    out.push({ text: ' ', bold: false, italic: false });
    return;
  }
  for (const child of node.children) collectRuns(child, style, out, ctx);
}

function renderInline(nodes: Array<HtmlNode | string>, ctx: TextContext): string {
  const runs: Run[] = [];
  for (const node of nodes) collectRuns(node, { bold: false, italic: false }, runs, ctx);

  const merged: Run[] = [];
  for (const run of runs) {
    const last = merged[merged.length - 1];
    if (last && last.bold === run.bold && last.italic === run.italic && !last.text.includes('\n') && !run.text.includes('\n')) {
      last.text += run.text;
    } else {
      merged.push({ ...run });
    }
  }

  const rendered = merged
    .map((run) => {
      if (run.text === '\n') return '\n';
      const lead = /^\s*/.exec(run.text)?.[0] ?? '';
      const trail = /\s*$/.exec(run.text)?.[0] ?? '';
      const core = run.text.slice(lead.length, run.text.length - trail.length);
      if (!core) return run.text;
      let mark = '';
      if (run.bold) mark = '**';
      else if (run.italic) mark = '*';
      return `${lead}${mark}${core}${mark}${trail}`;
    })
    .join('')
    .replace(/ *\n */g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim();

  return rendered;
}

function renderList(node: HtmlNode, ctx: TextContext): string {
  const lines: string[] = [];
  const visit = (n: HtmlNode): void => {
    for (const child of n.children) {
      if (typeof child === 'string') continue;
      if (child.tag === 'li') {
        const blocks = renderBlocks(child, ctx);
        const content = blocks.join(' ').replace(/\s+/g, ' ').trim();
        if (content) lines.push(`- ${content}`);
      } else {
        visit(child);
      }
    }
  };
  visit(node);
  return lines.join('\n');
}

function renderTable(node: HtmlNode, ctx: TextContext): string {
  const rows: HtmlNode[] = [];
  const collectRows = (n: HtmlNode): void => {
    for (const child of n.children) {
      if (typeof child === 'string') continue;
      if (child.tag === 'tr') rows.push(child);
      else collectRows(child);
    }
  };
  collectRows(node);
  const lines: string[] = [];
  for (const row of rows) {
    const cells: string[] = [];
    for (const child of row.children) {
      if (typeof child === 'string') continue;
      if (child.tag === 'td' || child.tag === 'th') {
        cells.push(renderInline([child], ctx).replace(/\n/g, ' ').replace(/\s+/g, ' ').trim());
      }
    }
    if (cells.length > 0) lines.push(cells.join(' | '));
  }
  return lines.join('\n');
}

function renderBlocks(node: HtmlNode, ctx: TextContext): string[] {
  const blocks: string[] = [];
  let inlineNodes: Array<HtmlNode | string> = [];

  const flush = (): void => {
    if (inlineNodes.length === 0) return;
    const text = renderInline(inlineNodes, ctx);
    inlineNodes = [];
    if (text) blocks.push(text);
  };

  for (const child of node.children) {
    if (typeof child === 'string') {
      inlineNodes.push(child);
      continue;
    }
    if (INLINE_TAGS.has(child.tag)) {
      inlineNodes.push(child);
      continue;
    }
    if (child.tag === 'p') {
      flush();
      const text = renderInline([child], ctx);
      if (text) blocks.push(text);
      continue;
    }
    if (/^h[1-6]$/.test(child.tag)) {
      flush();
      const text = renderInline([child], ctx).replace(/\n/g, ' ').replace(/\s+/g, ' ').trim();
      if (text) blocks.push(`**${text.replace(/^\*+|\*+$/g, '')}**`);
      continue;
    }
    if (child.tag === 'ul' || child.tag === 'ol') {
      flush();
      const list = renderList(child, ctx);
      if (list) blocks.push(list);
      continue;
    }
    if (child.tag === 'table') {
      flush();
      const table = renderTable(child, ctx);
      if (table) blocks.push(table);
      continue;
    }
    if (child.tag === 'blockquote' || child.tag === 'section' || child.tag === 'div') {
      flush();
      const inner = renderBlocks(child, ctx);
      if (inner.length > 0) blocks.push(inner.join('\n\n'));
      continue;
    }
    if (child.tag === 'hr') {
      flush();
      continue;
    }
    if (BLOCK_TAGS.has(child.tag)) {
      flush();
      const inner = renderBlocks(child, ctx);
      if (inner.length > 0) blocks.push(inner.join('\n\n'));
      continue;
    }
    inlineNodes.push(child);
  }
  flush();
  return blocks;
}

export function finalCleanText(text: string): string {
  let s = text;
  s = s.replace(/<[^>]*>/g, '');
  s = s.replace(/<[^<]*$/g, '');
  s = s.replace(/</g, '');
  s = s.replace(/@/g, '');
  s = s.replace(/\[\[/g, '');
  s = s.replace(/\]\]/g, '');
  s = s.replace(/[ \t]+\n/g, '\n');
  s = s.replace(/[ \t]{2,}/g, ' ');
  s = s.replace(/\n{3,}/g, '\n\n');
  return s.trim();
}

export function replaceItemConfigPlaceholders(text: string, config: any, ctx: TextContext): string {
  if (!config || typeof config !== 'object') return text;
  return text.replace(/(?<!\]){([^{}]+)\}/g, (match, rawKey: string) => {
    const key = rawKey.trim();
    let value: any;
    if (Object.prototype.hasOwnProperty.call(config, key)) {
      value = config[key];
    } else {
      const foundKey = Object.keys(config).find((k) => k.toLowerCase() === key.toLowerCase());
      if (foundKey) value = config[foundKey];
    }
    if (value === undefined) return match;
    return formatConfigValue(value, ctx);
  });
}

export function htmlToText(html: string, ctx: TextContext): string {
  if (!html) return '';
  const processed = html.includes('{') && ctx.itemFeatureConfig
    ? replaceItemConfigPlaceholders(html, ctx.itemFeatureConfig, ctx)
    : html;
  const root = parseHtml(processed);
  const blocks = renderBlocks(root, ctx);
  return finalCleanText(blocks.join('\n\n'));
}

export function extractSecretSections(html: string, ctx: TextContext): { mainHtml: string; questions: string[] } {
  if (!html) return { mainHtml: '', questions: [] };
  const questions: string[] = [];
  const re = /<section\b[^>]*class=["'][^"']*\bsecret\b[^"']*["'][^>]*>([\s\S]*?)<\/section>/gi;
  const mainHtml = html.replace(re, (_m, inner: string) => {
    const text = htmlToText(inner, ctx);
    if (text) questions.push(text);
    return '';
  });
  return { mainHtml, questions };
}

export function htmlToList(html: string, ctx: TextContext): string[] {
  if (!html) return [];
  const root = parseHtml(html);
  const items: string[] = [];
  const visit = (node: HtmlNode): void => {
    for (const child of node.children) {
      if (typeof child === 'string') continue;
      if (child.tag === 'li') {
        const text = htmlToTextFromNode(child, ctx);
        if (text) items.push(text.replace(/\s+/g, ' ').trim());
      } else {
        visit(child);
      }
    }
  };
  visit(root);
  if (items.length > 0) return items;
  const text = htmlToText(html, ctx);
  return text ? [text] : [];
}

function htmlToTextFromNode(node: HtmlNode, ctx: TextContext): string {
  const fake: HtmlNode = { tag: 'root', attrs: '', children: [node] };
  const blocks = renderBlocks(fake, ctx);
  return finalCleanText(blocks.join('\n\n'));
}

export function cleanPlainText(value: unknown, ctx: TextContext): string {
  if (value === null || value === undefined) return '';
  const s = resolveEnrichers(String(value), ctx);
  return finalCleanText(s).replace(/\s+/g, ' ').trim();
}
