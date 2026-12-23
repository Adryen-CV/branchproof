import { parse, TYPE } from '@formatjs/icu-messageformat-parser';

// Build a joint input grid. Never assume that two languages name a branch alike.
function grid(trees, { samples, maxCases }) {
  const axes = new Map();
  function visit(nodes) {
    for (const node of nodes) {
      if (node.children) visit(node.children);
      if (![TYPE.select, TYPE.plural].includes(node.type)) continue;
      const key = node.value;
      const axis = axes.get(key) ?? { type: node.type, values: new Set() };
      if (axis.type !== node.type)
        throw Error('mixed numeric/text selector: ' + key);
      axes.set(key, axis);
      if (node.type === TYPE.plural) {
        for (const n of samples) {
          axis.values.add(n);
          axis.values.add(n + node.offset);
        }
      }
      for (const [name, option] of Object.entries(node.options)) {
        if (node.type === TYPE.select) axis.values.add(name);
        else if (name.startsWith('=')) {
          const value = Number(name.slice(1));
          if (!Number.isSafeInteger(value) || '=' + value !== name)
            throw Error('unsupported selector ' + name);
          axis.values.add(value);
        }
        visit(option.value);
      }
    }
  }
  trees.forEach(visit);
  let cases = [{}];
  for (const [name, { values }] of axes) {
    if (values.size * cases.length > maxCases)
      throw Error('probe grid exceeds ' + maxCases);
    const next = [];
    for (const prev of cases)
      for (const v of values) next.push({ ...prev, [name]: v });
    cases = next;
  }
  return cases;
}

function tracer(locale) {
  if (!Intl.PluralRules.supportedLocalesOf(locale).length)
    throw Error('unsupported locale: ' + locale);
  const plurals = {};
  return (nodes, args) => {
    const events = [],
      path = [];
    function walk(list, tags = [], owner) {
      for (const node of list) {
        const { type, value: name, options, pluralType, offset } = node;
        if (type === TYPE.literal) continue;
        if (type === TYPE.tag) {
          const nested = [...tags, name];
          events.push(['tag', ...nested]);
          walk(node.children, nested, owner);
        } else if (type === TYPE.select || type === TYPE.plural) {
          const input = args[name];
          let choice = input,
            active = owner;
          events.push(['control', name, pluralType ?? 'select', offset ?? 0]);
          if (type === TYPE.plural) {
            plurals[pluralType] ??= new Intl.PluralRules(locale, {
              type: pluralType,
            });
            choice = Object.hasOwn(options, '=' + input)
              ? '=' + input
              : plurals[pluralType].select(input - offset);
            active = [name, offset];
          }
          if (!Object.hasOwn(options, choice)) choice = 'other';
          path.push(name + ' → ' + choice);
          walk(options[choice].value, tags, active);
        } else {
          const token =
            type === TYPE.pound ? ['pound', ...owner] : [TYPE[type], name];
          events.push(token);
          if (tags.length) events.push(['scope', ...token, 'in', ...tags]);
        }
      }
    }
    walk(nodes);
    return { events, path };
  };
}

function delta(a, b, allowed) {
  const bag = new Map();
  for (const [events, direction] of [
    [a, 1],
    [b, -1],
  ]) {
    for (const event of events) {
      if (!allowed.includes(event[0])) continue;
      const key = JSON.stringify(event);
      bag.set(key, (bag.get(key) ?? 0) + direction);
    }
  }
  const missing = [],
    extra = [];
  for (const [key, count] of bag) {
    for (let i = 0; i < Math.abs(count); i++)
      (count > 0 ? missing : extra).push(JSON.parse(key));
  }
  return { missing, extra };
}

export function inspect(source, target, from, to, rules) {
  if ([source, target].some((s) => typeof s !== 'string' || s.length > 8192))
    throw Error('expected ICU strings up to 8192 characters');
  const trees = [parse(source), parse(target)];
  const cases = grid(trees, rules.witnessgrid);
  const left = tracer(from),
    right = tracer(to);
  const findings = [];
  for (const input of cases) {
    const a = left(trees[0], input),
      b = right(trees[1], input);
    for (const rule of [rules.valueflow, rules.tagcontext]) {
      if (findings.some((f) => f.rule === rule.id)) continue;
      const diff = delta(a.events, b.events, rule.compare);
      if (diff.missing.length || diff.extra.length) {
        findings.push({
          rule: rule.id,
          severity: rule.severity,
          input,
          sourcePath: a.path,
          targetPath: b.path,
          ...diff,
          receipt: rule.receipt,
        });
      }
    }
  }
  return { probes: cases.length, findings };
}

export function audit(source, target, from, to, rules) {
  for (const obj of [source, target]) {
    if (!obj || Array.isArray(obj) || typeof obj !== 'object')
      throw Error('expected flat JSON catalogs');
  }
  const keys = new Set([...Object.keys(source), ...Object.keys(target)]);
  if (!keys.size) throw Error('empty catalogs');
  return [...keys].map((key) => {
    try {
      if (!Object.hasOwn(source, key)) throw Error('extra translation');
      if (!Object.hasOwn(target, key)) throw Error('missing translation');
      const result = inspect(source[key], target[key], from, to, rules);
      const marks = result.findings.map((f) => f.severity);
      return {
        key,
        status: marks.includes('block')
          ? 'block'
          : marks.length
            ? 'review'
            : 'sampled',
        ...result,
      };
    } catch (e) {
      return { key, status: 'incomplete', error: e.message };
    }
  });
}
