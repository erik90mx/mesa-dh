// Normaliza las fórmulas de Foundry a la gramática de src/shared/types.ts.

export interface FormulaContext {
  warnings: string[];
  label: string;
  itemFeatures?: Record<string, any> | null;
  ownerDoc?: any;
  hordeDamage?: string | null;
}

const TRAITS = new Set(['agility', 'strength', 'finesse', 'instinct', 'presence', 'knowledge']);
const VARS = new Set([
  'prof', 'tier', 'level', 'cast', 'scale', 'stacks', 'itemTier',
  'agility', 'strength', 'finesse', 'instinct', 'presence', 'knowledge',
  'hpMax', 'hpMarked', 'stressMax', 'stressMarked', 'armorMax', 'armorMarked',
  'hope', 'fear', 'partySize', 'patronDie', 'comboDie',
]);

function getPath(obj: any, path: string): any {
  if (!path) return obj;
  let cur = obj;
  for (const part of path.split('.')) {
    if (cur === null || cur === undefined || typeof cur !== 'object') return undefined;
    cur = cur[part];
  }
  return cur;
}

function resolveItemConfigToken(token: string, ctx: FormulaContext): string | null {
  const m = token.match(/^@item\.itemFeatures\.([^.]+)\.config(?:\.(.+))?$/);
  if (!m) return null;
  const key = m[1];
  const path = m[2] ?? '';
  const features = ctx.itemFeatures ?? ctx.ownerDoc?.system?.itemFeatures;
  if (!features || typeof features !== 'object') return null;
  let entry = features[key];
  if (!entry) {
    for (const candidate of Object.values(features) as any[]) {
      if (candidate && candidate.value === key) {
        entry = candidate;
        break;
      }
    }
  }
  if (!entry) return null;
  let value = path ? getPath(entry.config ?? {}, path) : entry.config?.value ?? entry.value;
  if ((value === undefined || value === null) && path) value = getPath(entry, path);
  if (value === undefined || value === null) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return null;
}

export function isValidFormula(input: string): boolean {
  const s = input.trim();
  if (!s) return false;
  let i = 0;
  let depth = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      const m = /^(?:\d+(?:\.\d+)?|\.\d+)/.exec(s.slice(i));
      if (!m) return false;
      i += m[0].length;
      continue;
    }
    if (ch === '@') {
      const m = /^@([A-Za-z][A-Za-z0-9_]*)/.exec(s.slice(i));
      if (!m || !VARS.has(m[1])) return false;
      i += m[0].length;
      continue;
    }
    if (/[A-Za-z]/.test(ch)) {
      const rest = s.slice(i);
      let m = /^(max|min)\b/.exec(rest);
      if (m) {
        i += m[0].length;
        continue;
      }
      m = /^(kh1|kl1)\b/.exec(rest);
      if (m) {
        i += m[0].length;
        continue;
      }
      m = /^d(\d+)/.exec(rest);
      if (m) {
        i += m[0].length;
        continue;
      }
      if (/^d\(/.test(rest)) {
        i += 1;
        continue;
      }
      return false;
    }
    if (ch === '(') {
      depth += 1;
      i += 1;
      continue;
    }
    if (ch === ')') {
      depth -= 1;
      if (depth < 0) return false;
      i += 1;
      continue;
    }
    if (ch === ',' || ch === '+' || ch === '-' || ch === '*' || ch === '/') {
      i += 1;
      continue;
    }
    return false;
  }
  return depth === 0;
}

function normalizeFormulaText(raw: string, ctx: FormulaContext): string {
  let s = raw.trim();

  // Resolver primero las rutas de config de rasgos de objeto.
  s = s.replace(/@item\.itemFeatures\.[A-Za-z0-9_]+\.config(?:\.[A-Za-z0-9_]+)*/g, (tok) => {
    const resolved = resolveItemConfigToken(tok, ctx);
    return resolved ?? tok;
  });

  // Horda: el daño alternativo viene del typeData del adversario.
  if (/@?system\.typeData\.hordeDamage\b/.test(s)) {
    const hd = ctx.hordeDamage ?? ctx.ownerDoc?.system?.typeData?.hordeDamage;
    if (hd !== null && hd !== undefined && String(hd).trim() !== '') {
      const normalized = normalizeFormula(String(hd), {
        ...ctx,
        hordeDamage: null,
        label: `${ctx.label} (horda)`,
      });
      if (normalized) s = s.replace(/@?system\.typeData\.hordeDamage\b/g, normalized);
    }
  }

  // Marcadores genéricos que siempre terminan en la misma variable.
  s = s.replace(/@?[A-Za-z_][A-Za-z0-9_.]*comboDieFaces\b/g, '@comboDie');
  s = s.replace(/@?[A-Za-z_][A-Za-z0-9_.]*patronDie\b/g, '@patronDie');
  s = s.replace(/ITEM\.@system\.tier\b/g, '@itemTier');
  s = s.replace(/@item\.tier\b/g, '@itemTier');
  s = s.replace(/@?(?:system\.)?levelData\.level\.current\b/g, '@level');
  s = s.replace(/@?system\.tier\b/g, '@tier');
  s = s.replace(/@?(?:system\.)?resources\.hitPoints\.max\b/g, '@hpMax');
  s = s.replace(/@?(?:system\.)?resources\.hitPoints\.value\b/g, '@hpMarked');
  s = s.replace(/@?(?:system\.)?resources\.stress\.max\b/g, '@stressMax');
  s = s.replace(/@?(?:system\.)?resources\.stress\.value\b/g, '@stressMarked');
  s = s.replace(/@?(?:system\.)?resources\.hope\.value\b/g, '@hope');
  s = s.replace(/@?(?:system\.)?resources\.fear\.value\b/g, '@fear');
  s = s.replace(/@?(?:system\.)?armorScore\.max\b/g, '@armorMax');
  s = s.replace(/@?(?:system\.)?armorScore\.value\b/g, '@armorMarked');
  s = s.replace(/@?(?:system\.)?traits\.([a-z]+)\.value\b/g, (m, trait) =>
    TRAITS.has(trait) ? `@${trait}` : m,
  );
  s = s.replace(/@?(?:system\.)?proficiency\b/g, '@prof');
  s = s.replace(/\bproficiency\b/g, '@prof');

  // Notación compacta de dados: @profd8, @scaled20, @tierd@patronDie…
  s = s.replace(/@(prof|cast|tier|scale)d@patronDie\b/g, '(@$1)d(@patronDie)');
  s = s.replace(/\)d@patronDie\b/g, ')d(@patronDie)');
  s = s.replace(/(^|[^A-Za-z0-9_])d@patronDie\b/g, '$11d(@patronDie)');
  s = s.replace(/@(prof|cast|tier|scale)(d\d+)/g, '(@$1)$2');
  s = s.replace(/(d(?:\d+|\([^)]*\)))(kh|kl)(?![0-9A-Za-z])/g, '$1$21');

  return s.replace(/\s+/g, ' ').trim();
}

export function normalizeFormula(raw: unknown, ctx: FormulaContext): string | null {
  if (raw === null || raw === undefined) return null;
  let original: string;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return null;
    original = String(raw);
  } else if (typeof raw === 'boolean') {
    original = raw ? '1' : '0';
  } else {
    original = String(raw).trim();
  }
  if (!original) return null;
  const normalized = normalizeFormulaText(original, ctx);
  if (!isValidFormula(normalized)) {
    ctx.warnings.push(`${ctx.label}: fórmula fuera de la gramática omitida (${original})`);
    return null;
  }
  return normalized;
}

function parseBonus(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (typeof raw === 'string') {
    const t = raw.trim();
    if (!t) return null;
    if (/^[+-]?\d+(?:\.\d+)?$/.test(t)) return Number(t);
  }
  return null;
}

function normalizeDice(raw: unknown): string | null {
  if (raw === null || raw === undefined) return 'd6';
  let s = String(raw).trim().toLowerCase();
  if (!s) return 'd6';
  if (/^\d+$/.test(s)) s = `d${s}`;
  if (!/^d\d+$/.test(s)) return null;
  return s;
}

function joinBonus(base: string, bonus: number | null): string {
  if (bonus === null || bonus === 0) return base;
  if (!base) return String(bonus);
  return bonus > 0 ? `${base} + ${bonus}` : `${base} - ${Math.abs(bonus)}`;
}

export function formulaFromObject(f: any, ctx: FormulaContext): string | null {
  if (f === null || f === undefined) return null;
  if (typeof f === 'string' || typeof f === 'number') return normalizeFormula(f, ctx);
  if (typeof f !== 'object') return null;

  let customRaw: string | null = null;
  if (typeof f.custom === 'string' && f.custom.trim() !== '') {
    customRaw = f.custom;
  } else if (f.custom && typeof f.custom === 'object' && f.custom.enabled) {
    if (typeof f.custom.formula === 'string' && f.custom.formula.trim() !== '') {
      customRaw = f.custom.formula;
    } else {
      ctx.warnings.push(`${ctx.label}: fórmula personalizada vacía omitida`);
      return null;
    }
  }
  if (customRaw !== null) return normalizeFormula(customRaw, ctx);

  const multiplier = f.multiplier;
  const dice = normalizeDice(f.dice);
  if (!dice) {
    ctx.warnings.push(`${ctx.label}: dado no reconocido en fórmula (${String(f.dice)})`);
    return null;
  }
  const bonus = parseBonus(f.bonus);

  let result: string | null = null;
  if (multiplier === 'prof' || multiplier === 'cast' || multiplier === 'tier' || multiplier === 'scale') {
    result = joinBonus(`(@${multiplier})${dice}`, bonus);
  } else if (multiplier === 'flat') {
    const rawCount = f.flatMultiplier;
    const count = rawCount === null || rawCount === undefined || rawCount === '' ? 1 : Number(rawCount);
    if (!Number.isFinite(count) || count < 0) {
      ctx.warnings.push(`${ctx.label}: multiplicador plano no válido (${String(rawCount)})`);
      return null;
    }
    const base = count === 0 ? '' : `${count}${dice}`;
    result = joinBonus(base, bonus);
    if (!result) result = '0';
  } else if (multiplier === 'custom') {
    ctx.warnings.push(`${ctx.label}: multiplicador custom sin fórmula omitido`);
    return null;
  } else {
    ctx.warnings.push(`${ctx.label}: multiplicador desconocido (${String(multiplier)})`);
    return null;
  }

  if (!result || !result.trim()) {
    ctx.warnings.push(`${ctx.label}: fórmula vacía omitida`);
    return null;
  }
  if (!isValidFormula(result)) {
    ctx.warnings.push(`${ctx.label}: fórmula generada no válida (${result})`);
    return null;
  }
  return result;
}
