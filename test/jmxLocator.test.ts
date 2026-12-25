import { describe, expect, it } from 'vitest';
import { hasBalancedTags, locateElement } from '../src/editors/jmxLocator';

const xml = `<?xml version="1.0"?>
<jmeterTestPlan version="1.2">
  <!-- <TestPlan testname="Commented"/> -->
  <hashTree>
    <TestPlan testname="Plan">
      <elementProp name="vars" testname="Nested"/>
    </TestPlan>
    <hashTree>
      <Arguments testname = "Vars"/>
      <hashTree/>
      <ThreadGroup testname="A &amp; B"></ThreadGroup>
      <hashTree>
        <JSR223Sampler testname="Script"><stringProp name="script"><![CDATA[<hashTree><x>]]></stringProp></JSR223Sampler>
        <hashTree/>
        <HTTPSamplerProxy testname="Login > in"/>
        <hashTree/>
      </hashTree>
    </hashTree>
  </hashTree>
</jmeterTestPlan>`;

const at = (path: number[], name: string) => {
  const range = locateElement(xml, path, name);
  return range && xml.slice(range.start, range.end);
};

describe('locateElement', () => {
  it('follows the child index at each level', () => {
    expect(at([0], 'Plan')).toBe('<TestPlan testname="Plan">');
    expect(at([0, 0], 'Vars')).toBe('<Arguments testname = "Vars"/>');
    expect(at([0, 1], 'A & B')).toBe('<ThreadGroup testname="A &amp; B">');
    expect(at([0, 1, 1], 'Login > in')).toBe('<HTTPSamplerProxy testname="Login > in"/>');
  });

  it('returns nothing when the text no longer matches the plan', () => {
    expect(at([0, 1], 'Renamed')).toBeUndefined();
    expect(at([0, 5], 'Vars')).toBeUndefined();
    expect(at([], 'Plan')).toBeUndefined();
  });
});

describe('hasBalancedTags', () => {
  it('accepts a complete plan', () => {
    expect(hasBalancedTags(xml)).toBe(true);
    expect(hasBalancedTags(`${xml}\n<!-- note -->\n`)).toBe(true);
    expect(hasBalancedTags(xml.replace('<jmeterTestPlan', '<!DOCTYPE jmeterTestPlan>\n<jmeterTestPlan'))).toBe(true);
  });

  it.each([
    ['a tag after the root', `${xml}\n<broken>`],
    ['text after the root', `${xml} text`],
    ['a tag left open before the root closes', xml.replace('</jmeterTestPlan>', '<unclosed></jmeterTestPlan>')],
    ['a missing closing tag', xml.replace('</ThreadGroup>', '')],
    ['a half-typed tag', xml.replace('<hashTree/>', '<hashTree <x/>')],
    ['a stray angle bracket', xml.replace('</stringProp>', '<</stringProp>')],
    ['a bare ampersand in a name', xml.replace('A &amp; B', 'A & B')],
    ['a bare ampersand in text', xml.replace('<hashTree/>', '<stringProp name="x">a&b</stringProp>')],
    ['no root', ''],
  ])('rejects %s', (_case, text) => {
    expect(hasBalancedTags(text)).toBe(false);
  });
});
