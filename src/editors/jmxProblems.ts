import { AMPERSAND, escapeBareAmpersands, findSyntaxProblem, OUTSIDE_PLAN, type JmxRange } from './jmxLocator';

/** The model answered, but its answer cannot be used. */
export class UnusableFixError extends Error {}

export interface JmxProblem extends JmxRange {
  kind: 'syntax' | 'value';
  message: string;
  /** End of the text a fix has to consider. */
  noticedAt: number;
}

interface NumberRule {
  label: string;
  min: number;
  required?: boolean;
}

const NUMBER_RULES: Record<string, NumberRule> = {
  'ThreadGroup.num_threads': { label: 'Number of threads', min: 0, required: true },
  'ThreadGroup.ramp_time': { label: 'Ramp-up period', min: 0 },
  'ThreadGroup.duration': { label: 'Duration', min: 0 },
  'ThreadGroup.delay': { label: 'Startup delay', min: 0 },
  'LoopController.loops': { label: 'Loop count', min: -1 },
  'HTTPSampler.port': { label: 'Port', min: 0 },
  'HTTPSampler.connect_timeout': { label: 'Connect timeout', min: 0 },
  'HTTPSampler.response_timeout': { label: 'Response timeout', min: 0 },
  'ConstantTimer.delay': { label: 'Timer delay', min: 0 },
};

const PROPERTY =
  /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<(stringProp|intProp|longProp|boolProp)\s+name\s*=\s*"([^"]*)"\s*(?:\/>|>([^<]*)<\/\1\s*>)/g;

function valueMessage(type: string, name: string, raw: string): string | undefined {
  const value = raw.trim();
  if (value.includes('${')) return undefined;
  if (type === 'boolProp') {
    return value === '' || /^(?:true|false)$/i.test(value) ? undefined : `${name} must be true or false, not "${value}".`;
  }
  const rule = Object.hasOwn(NUMBER_RULES, name) ? NUMBER_RULES[name] : undefined;
  const label = rule?.label ?? name;
  if (value === '') return rule?.required ? `${label} is empty.` : undefined;
  if (!rule && type === 'stringProp') return undefined;
  if (!/^[+-]?\d+$/.test(value)) return `${label} must be a whole number, not "${value}".`;
  if (rule && Number(value) < rule.min) return `${label} cannot be ${value}.`;
  return undefined;
}

/** Values are only checked once the tags are sound, because a broken tag makes later matches unreliable. */
export function findJmxProblems(xml: string): JmxProblem[] {
  const syntax = findSyntaxProblem(xml);
  if (syntax) return [{ ...syntax, kind: 'syntax' }];
  const problems: JmxProblem[] = [];
  for (const match of xml.matchAll(PROPERTY)) {
    if (!match[1]) continue;
    const message = valueMessage(match[1], match[2], match[3] ?? '');
    if (!message) continue;
    const end = match.index + match[0].length;
    problems.push({ kind: 'value', message, start: match.index, end, noticedAt: end });
  }
  return problems;
}

const CONTEXT_LINES = { syntax: 40, value: 12 };
export const MAX_EXCERPT = 50_000;

/** Whole lines around a problem, wide enough to reach the point where it was noticed. */
export function excerptRange(xml: string, problem: JmxProblem): JmxRange {
  let start = xml.lastIndexOf('\n', problem.start - 1) + 1;
  let end = xml.indexOf('\n', Math.max(problem.end, problem.noticedAt - 1));
  if (end < 0) end = xml.length;
  if (end - start > MAX_EXCERPT) {
    throw new Error('The affected part of the file is too large to fix with AI. Undo the last edit instead.');
  }
  for (let line = 0; line < CONTEXT_LINES[problem.kind]; line += 1) {
    const previous = start > 0 ? xml.lastIndexOf('\n', start - 2) + 1 : start;
    if (end - previous <= MAX_EXCERPT) start = previous;
    const next = end < xml.length ? xml.indexOf('\n', end + 1) : end;
    const nextEnd = next < 0 ? xml.length : next;
    if (nextEnd - start <= MAX_EXCERPT) end = nextEnd;
  }
  return { start, end };
}

const SENSITIVE = String.raw`(?:pass(?:word|wd|phrase)?|secret|token|api[_-]?key|access[_-]?key|private[_-]?key|credentials?|authorization|cookie|session[_-]?id)`;
const NAMED = (name: string) => String.raw`\bname\s*=\s*(?:"[^"]*${name}[^"]*"|'[^']*${name}[^']*')`;
const VALUE_TAG = String.raw`<stringProp\b[^>]*${NAMED(String.raw`(?:Header|Argument)\.value`)}[^>]*>`;
const SECRET_PATTERNS = [
  // <stringProp name="...password">value</stringProp>
  new RegExp(String.raw`(<\w+Prop\b[^>]*${NAMED(SENSITIVE)}[^>]*>)([^<]+)`, 'gi'),
  // A name property followed by its value property: headers, arguments and user variables.
  new RegExp(
    String.raw`(<stringProp\b[^>]*${NAMED(String.raw`(?:Header|Argument)\.name`)}[^>]*>[^<]*${SENSITIVE}[^<]*<\/stringProp\s*>\s*${VALUE_TAG})([^<]+)`,
    'gi',
  ),
  new RegExp(String.raw`(<elementProp\b[^>]*${NAMED(SENSITIVE)}[^>]*>(?:(?!<\/elementProp)[\s\S])*?${VALUE_TAG})([^<]+)`, 'gi'),
  // Fields inside request bodies and URLs.
  new RegExp(String.raw`((?:"|&quot;)[\w-]*${SENSITIVE}[\w-]*(?:"|&quot;)\s*:\s*(?:"|&quot;))((?:(?!"|&quot;)[^<\n])+)`, 'gi'),
  new RegExp(String.raw`([?&;][\w-]*${SENSITIVE}[\w-]*=)([^&<"\s]+)`, 'gi'),
  // Assignments in scripts.
  new RegExp(String.raw`(\b\w*${SENSITIVE}\w*\s*=\s*(?:"|'|&quot;|&apos;))((?:(?!"|'|&quot;|&apos;)[^<\n])+)`, 'gi'),
  /(\b(?:Bearer|Basic)\s+)([\w.~+/=-]{8,})/gi,
];

export interface MaskedText {
  text: string;
  restore: (fixed: string) => string;
}

/** Replaces likely credentials with placeholders so they are not sent to the model. */
export function maskSecrets(source: string): MaskedText {
  const secrets: string[] = [];
  let text = source;
  for (const pattern of SECRET_PATTERNS) {
    text = text.replace(pattern, (match, lead: string, value: string) => {
      if (value.trim() === '' || value.includes('__FW_SECRET_') || /^\s*\$\{[^}]*\}\s*$/.test(value)) return match;
      secrets.push(value);
      return `${lead}__FW_SECRET_${secrets.length}__`;
    });
  }
  return {
    text,
    restore: (fixed) => {
      const seen = new Map<number, number>();
      const restored = fixed.replace(/__FW_SECRET_(\d+)__/g, (match, digits: string) => {
        const at = Number(digits);
        seen.set(at, (seen.get(at) ?? 0) + 1);
        return secrets[at - 1] ?? match;
      });
      if (seen.size !== secrets.length || secrets.some((_, at) => seen.get(at + 1) !== 1)) {
        throw new UnusableFixError('The suggested fix changed a masked password or token, so it was discarded. Try again.');
      }
      return restored;
    },
  };
}

const withoutProblem = (xml: string, problem: JmxProblem) => xml.slice(0, problem.start) + xml.slice(problem.end);

const elementNames = (xml: string) =>
  [...xml.matchAll(/\btestname\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map((match) => match[1] ?? match[2]);

/** Named elements that are in the plan before a fix but not after it, leaving out the broken tag itself. */
function losesElements(xml: string, result: string, problem: JmxProblem): boolean {
  const left = elementNames(result);
  return elementNames(withoutProblem(xml, problem)).some((name) => {
    const at = left.indexOf(name);
    if (at >= 0) left.splice(at, 1);
    return at < 0;
  });
}

/** Puts a corrected excerpt back, and rejects it when the problem it was meant to fix is still there. */
export function applyFix(xml: string, range: JmxRange, fixed: string, problem: JmxProblem): string {
  const eol = xml.includes('\r\n') ? '\r\n' : '\n';
  const result = xml.slice(0, range.start) + fixed.replace(/\r?\n/g, eol) + xml.slice(range.end);
  if (result === xml) throw new UnusableFixError('The model did not change anything.');
  const before = findJmxProblems(xml);
  const after = findJmxProblems(result);
  const [syntax] = after.filter((item) => item.kind === 'syntax');
  // A second typo further down is a separate problem; one inside the corrected text means the fix failed.
  const fixedEnd = result.length - (xml.length - range.end);
  const isValueFixed =
    result.startsWith(xml.slice(0, problem.start)) && !after.some((item) => item.start === problem.start);
  const isPlan = /<jmeterTestPlan[\s>]/.test(result) && /<\/jmeterTestPlan\s*>/.test(result);
  const solved = isPlan && (problem.kind === 'syntax' ? !syntax || syntax.start >= fixedEnd : !syntax && after.length < before.length && isValueFixed);
  if (!solved) {
    const left = syntax ? ` After it: ${syntax.message}` : '';
    throw new UnusableFixError(`The suggested fix did not solve the problem, so it was discarded.${left} Try again or use another model.`);
  }
  if (losesElements(xml, result, problem)) {
    throw new UnusableFixError('The suggested fix removed other elements from the plan, so it was discarded.');
  }
  return result;
}

/** Fixes that need no model: an unescaped "&", leftovers after a complete plan, and a stray tag used nowhere else in the file. */
export function fixLocally(xml: string, problem: JmxProblem): string | undefined {
  if (problem.kind !== 'syntax') return undefined;
  const before = xml.slice(0, problem.start);
  if (problem.message.endsWith(AMPERSAND)) {
    const next = xml.indexOf('<', problem.end);
    const end = xml[problem.start] === '<' || next < 0 ? problem.end : next;
    return before + escapeBareAmpersands(xml.slice(problem.start, end)) + xml.slice(end);
  }
  if (problem.message.endsWith(OUTSIDE_PLAN)) {
    if (!/<\/jmeterTestPlan\s*>/.test(before) || xml.includes('</jmeterTestPlan', problem.start)) return undefined;
    const result = `${before.trimEnd()}${xml.includes('\r\n') ? '\r\n' : '\n'}`;
    return findSyntaxProblem(result) ? undefined : result;
  }
  // Not for a closing tag, whose opening tag may be what was lost, or a tag with text, which has lost its end.
  const tag = /^<([\w.:-]+)\s*>$/.exec(xml.slice(problem.start, problem.end))?.[1];
  if (!tag || xml.split(tag).length !== 2 || !/^\s*</.test(xml.slice(problem.end))) return undefined;
  const lineStart = before.lastIndexOf('\n') + 1;
  const after = /^[ \t]*(?:\r?\n)/.exec(xml.slice(problem.end))?.[0];
  const ownLine = after !== undefined && before.slice(lineStart).trim() === '';
  const result = ownLine ? xml.slice(0, lineStart) + xml.slice(problem.end + after.length) : withoutProblem(xml, problem);
  return findSyntaxProblem(result) ? undefined : result;
}

/** What the model is told, including why an earlier attempt was not usable. */
export function describeProblem(xml: string, problem: JmxProblem, rejected?: string): string {
  const line = xml.slice(0, problem.start).split('\n').length;
  const text = xml.slice(problem.start, Math.min(problem.end, problem.start + 300));
  const outside = problem.message.endsWith(OUTSIDE_PLAN);
  const isRemovable = problem.kind === 'syntax' && !text.startsWith('</') && !findSyntaxProblem(withoutProblem(xml, problem));
  const advice = outside
    ? 'The plan is everything from <jmeterTestPlan> to </jmeterTestPlan>. Delete whatever is outside it, except the XML declaration.'
    : problem.kind === 'syntax'
      ? 'Correct every XML error in the excerpt, by restoring the missing or mistyped tag.' +
        (isRemovable ? ' Deleting only the text named above also makes the whole file valid XML, so do that if it is stray.' : '')
      : 'Replace the value with a sensible valid one.';
  return [`${problem.message} It is on line ${line} of the file: ${text}`, advice, ...(rejected ? [`An earlier attempt failed: ${rejected}`] : [])].join(
    '\n',
  );
}
