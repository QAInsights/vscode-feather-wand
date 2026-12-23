import { describe, expect, it } from 'vitest';
import { parseJavaMajorVersion } from '../src/runtime/javaDetector';

describe('parseJavaMajorVersion', () => {
  it('parses OpenJDK 21 version output', () => {
    expect(parseJavaMajorVersion('openjdk version "21.0.13" 2026-10-20')).toBe(21);
  });

  it('parses OpenJDK 17 version output', () => {
    expect(parseJavaMajorVersion('openjdk version "17.0.12" 2024-07-16')).toBe(17);
  });

  it('parses Java 11 version output', () => {
    expect(parseJavaMajorVersion('java version "11.0.24" 2024-07-16 LTS')).toBe(11);
  });

  it('parses legacy Java 8 1.x version output', () => {
    expect(parseJavaMajorVersion('java version "1.8.0_402"')).toBe(8);
  });

  it('returns null for unrecognized output', () => {
    expect(parseJavaMajorVersion('not a java binary')).toBeNull();
    expect(parseJavaMajorVersion('')).toBeNull();
  });
});
