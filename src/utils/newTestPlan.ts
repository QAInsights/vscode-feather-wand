import * as path from 'node:path';

export type FilenameValidationResult =
  | { ok: true; filename: string }
  | { ok: false; error: string };

const INVALID_FILENAME_CHARS = /[<>:"/\\|?*\x00-\x1f]/;

/**
 * Picks a non-colliding default `.jmx` filename in a directory
 * (`test-plan.jmx`, `test-plan-2.jmx`, `test-plan-3.jmx`, ...).
 */
export function suggestDefaultJmxName(existingNames: Iterable<string>): string {
  const lower = new Set<string>();
  for (const name of existingNames) {
    lower.add(name.toLowerCase());
  }
  if (!lower.has('test-plan.jmx')) {
    return 'test-plan.jmx';
  }
  let idx = 2;
  while (lower.has(`test-plan-${idx}.jmx`)) {
    idx += 1;
  }
  return `test-plan-${idx}.jmx`;
}

/**
 * Validates a user-entered single-segment `.jmx` filename and appends `.jmx`
 * when omitted. Rejects path traversal, path separators, empty stems, and
 * OS-invalid filename characters.
 */
export function normalizeJmxFilename(raw: string): FilenameValidationResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'Enter a filename for the JMeter test plan.' };
  }
  if (
    trimmed === '.' ||
    trimmed === '..' ||
    trimmed.includes('..') ||
    path.isAbsolute(trimmed) ||
    INVALID_FILENAME_CHARS.test(trimmed)
  ) {
    return {
      ok: false,
      error: 'Enter a valid filename without folder separators or special characters.',
    };
  }
  const hasExt = trimmed.toLowerCase().endsWith('.jmx');
  const stem = hasExt ? trimmed.slice(0, -4).trim() : trimmed;
  if (!stem || stem === '.' || stem === '..') {
    return { ok: false, error: 'Enter a filename before .jmx.' };
  }
  const filename = hasExt ? `${stem}.jmx` : `${trimmed}.jmx`;
  return { ok: true, filename };
}
