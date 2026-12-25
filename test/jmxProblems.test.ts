import { describe, expect, it } from 'vitest';
import { applyFix, describeProblem, excerptRange, findJmxProblems, maskSecrets, MAX_EXCERPT, fixLocally } from '../src/editors/jmxProblems';

const plan = (threads = '5', extra = '') => `<?xml version="1.0"?>
<jmeterTestPlan version="1.2">
  <hashTree>
    <ThreadGroup testname="Users">
      <stringProp name="ThreadGroup.num_threads">${threads}</stringProp>
      <boolProp name="ThreadGroup.scheduler">false</boolProp>
${extra}    </ThreadGroup>
    <hashTree/>
  </hashTree>
</jmeterTestPlan>
`;
const messages = (xml: string) => findJmxProblems(xml).map((problem) => problem.message);

describe('findJmxProblems', () => {
  it('accepts numbers, variables and functions', () => {
    expect(messages(plan())).toEqual([]);
    expect(messages(plan('${users}'))).toEqual([]);
    expect(messages(plan('${__P(users,5)}'))).toEqual([]);
  });

  it('points at an invalid or missing value', () => {
    const xml = plan('abc');
    const [problem] = findJmxProblems(xml);
    expect(problem.message).toBe('Number of threads must be a whole number, not "abc".');
    expect(xml.slice(problem.start, problem.end)).toBe('<stringProp name="ThreadGroup.num_threads">abc</stringProp>');
    expect(messages(plan(''))).toEqual(['Number of threads is empty.']);
    expect(messages(plan('-3'))).toEqual(['Number of threads cannot be -3.']);
    expect(messages(plan('5', '<boolProp name="x">yes</boolProp>\n'))).toEqual(['x must be true or false, not "yes".']);
  });

  it('ignores markup inside comments and CDATA', () => {
    const bad = '<intProp name="x">y</intProp>';
    expect(messages(plan('5', `<!-- ${bad} --><stringProp name="s"><![CDATA[${bad}]]></stringProp>\n`))).toEqual([]);
  });

  it('reports the tag that was left open, before any value', () => {
    const xml = plan('abc', '      <unclosed>\n');
    const problems = findJmxProblems(xml);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({ kind: 'syntax', message: '<unclosed> is never closed.' });
    expect(xml.slice(problems[0].start, problems[0].end)).toBe('<unclosed>');
  });
});

describe('excerptRange', () => {
  it('covers whole lines around the problem', () => {
    const filler = '      <stringProp name="n">v</stringProp>\n'.repeat(100);
    const xml = plan('abc', filler);
    const range = excerptRange(xml, findJmxProblems(xml)[0]);
    const text = xml.slice(range.start, range.end);
    expect(text).toContain('>abc<');
    expect(text.length).toBeLessThan(xml.length / 2);
    expect(range.start === 0 || xml[range.start - 1] === '\n').toBe(true);
    expect(xml[range.end]).toBe('\n');
  });

  it('refuses a problem that spans too much text', () => {
    const xml = plan('5', `<unclosed>\n${'<stringProp name="n">v</stringProp>\n'.repeat(MAX_EXCERPT / 30)}`);
    expect(() => excerptRange(xml, findJmxProblems(xml)[0])).toThrow(/too large/);
  });
});

describe('maskSecrets', () => {
  const source = `<stringProp name="AuthManager.password">hunter2</stringProp>
<stringProp name="Header.name">Authorization</stringProp>
<stringProp name="Header.value">Bearer topsecret123</stringProp>
<elementProp name="api_key" elementType="Argument">
  <stringProp name="Argument.value">k-12345</stringProp>
</elementProp>
<stringProp name="Argument.value">{&quot;password&quot;: &quot;p4ss&quot;, &quot;user&quot;: &quot;nkn&quot;}</stringProp>
<stringProp name="HTTPSampler.path">/a?access_token=abc123&amp;page=2</stringProp>
<stringProp name="script">def clientSecret = "s3cr3t"</stringProp>
<stringProp name="Proxy.password">\${pw}</stringProp>`;

  it('hides credentials and puts them back exactly', () => {
    const { text, restore } = maskSecrets(source);
    for (const secret of ['hunter2', 'topsecret123', 'k-12345', 'p4ss', 'abc123', 's3cr3t']) {
      expect(text).not.toContain(secret);
    }
    expect(text).toContain('nkn');
    expect(text).toContain('page=2');
    expect(text).toContain('${pw}');
    expect(restore(text)).toBe(source);
  });

  it('hides header values whatever quotes the XML uses', () => {
    const header = `<elementProp name='' elementType='Header'>
<stringProp name='Header.name'>X-Api-Key</stringProp>
<stringProp name='Header.value'>k-98765</stringProp>`;
    expect(maskSecrets(header).text).not.toContain('k-98765');
  });

  it('hides values wrapped in CDATA', () => {
    const wrapped = '<stringProp name="Proxy.password"><![CDATA[a<b&c]]></stringProp>\n<stringProp name="Header.name">Authorization</stringProp>\n<stringProp name="Header.value">\n<![CDATA[Token k-55555]]></stringProp>';
    const { text, restore } = maskSecrets(wrapped);
    expect(text).not.toMatch(/a<b&c|k-55555/);
    expect(restore(text)).toBe(wrapped);
  });

  it('rejects a fix that drops or repeats a placeholder', () => {
    const { text, restore } = maskSecrets(source);
    expect(() => restore(text.replace('__FW_SECRET_1__', ''))).toThrow(/masked password/);
    expect(() => restore(`${text}__FW_SECRET_1__`)).toThrow(/masked password/);
  });
});

describe('applyFix', () => {
  const fix = (xml: string, change: (text: string) => string) => {
    const [problem] = findJmxProblems(xml);
    const range = excerptRange(xml, problem);
    return applyFix(xml, range, change(xml.slice(range.start, range.end)), problem);
  };

  it('replaces only the excerpt and keeps CRLF line endings', () => {
    const xml = plan('abc').replace(/\n/g, '\r\n');
    expect(fix(xml, (text) => text.replace(/\r\n/g, '\n').replace('abc', '5'))).toBe(plan().replace(/\n/g, '\r\n'));
  });

  it('rejects a fix that removes other elements', () => {
    const xml = plan('5', '      <unclosed>\n').replace('<hashTree/>', '<hashTree>\n<HTTPSamplerProxy testname="Browse"/>\n<hashTree/>\n</hashTree>');
    const repaired = fix(xml, (text) => text.replace('      <unclosed>\n', ''));
    expect(repaired).toContain('Browse');
    expect(() => fix(xml, (text) => text.replace('      <unclosed>\n', '').replace('<HTTPSamplerProxy testname="Browse"/>\n<hashTree/>\n', ''))).toThrow(
      /removed other elements/,
    );
  });

  it('rejects a fix to a different value than the chosen one', () => {
    const xml = plan('abc', '      <intProp name="other">x</intProp>\n');
    expect(() => fix(xml, (text) => text.replace('>x<', '>1<'))).toThrow(/did not solve/);
    expect(findJmxProblems(fix(xml, (text) => text.replace('abc', '5')))).toHaveLength(1);
  });

  it('rejects a fix that changes nothing, misses the problem or breaks the XML', () => {
    expect(() => fix(plan('abc'), (text) => text)).toThrow(/did not change/);
    expect(() => fix(plan('abc'), (text) => text.replace('abc', 'ten'))).toThrow(/did not solve/);
    expect(() => fix(plan('abc'), (text) => text.replace('>abc</stringProp>', '>5'))).toThrow(/did not solve/);
    expect(() => fix(plan('5', '<unclosed>\n'), () => '<hashTree/>')).toThrow(/did not solve/);
    expect(() => fix(plan('5', '<unclosed>\n'), (text) => `${text} `)).toThrow(/did not solve/);
    expect(() => fix(plan('5', '<unclosed>\n'), (text) => text.replace('<unclosed>', '<other>'))).toThrow(/did not solve/);
  });
});

describe('fixLocally', () => {
  const trim = (xml: string) => fixLocally(xml, findJmxProblems(xml)[0]);

  it('deletes leftovers after a complete plan', () => {
    expect(trim(`${plan()}<broken>`)).toBe(plan());
    expect(trim(`${plan()}\n stray text\n`)).toBe(plan());
  });

  it('deletes a stray tag that is used nowhere else', () => {
    expect(trim(plan('5', '      <unclosed>\n'))).toBe(plan());
    expect(trim(plan().replace('<hashTree/>', '<hashTree/><oops>'))).toBe(plan());
  });

  it('escapes an ampersand, also inside a password', () => {
    const password = (value: string) => plan('5', `      <stringProp name="Proxy.password">${value}</stringProp>\n`);
    expect(trim(password('a&b'))).toBe(password('a&amp;b'));
    expect(trim(plan().replace('"Users"', '"A & B"'))).toBe(plan().replace('"Users"', '"A &amp; B"'));
  });

  it('escapes every separator of a pasted URL', () => {
    const path = (value: string) => plan('5', `      <stringProp name="HTTPSampler.path">${value}</stringProp>\n`);
    expect(trim(path('/a?x=1&y=2&z=3&amp;w=4'))).toBe(path('/a?x=1&amp;y=2&amp;z=3&amp;w=4'));
  });

  it('completes an entity that lost its semicolon', () => {
    const script = (value: string) => plan('5', `      <stringProp name="script">${value}</stringProp>\n`);
    expect(trim(script('a &amp&amp; b'))).toBe(script('a &amp;&amp; b'));
  });

  it('leaves other problems to the model', () => {
    expect(trim(plan('abc'))).toBeUndefined();
    expect(trim(plan('5', '<stringProp name="x">\n'))).toBeUndefined();
    expect(trim(plan('5', '<hashTree>\n'))).toBeUndefined();
    expect(trim(plan('5', '</HTTPSamplerProxy>\n'))).toBeUndefined();
    expect(trim(plan('5', '<time>true\n'))).toBeUndefined();
    expect(trim(`${plan()}${plan()}`)).toBeUndefined();
  });
});

describe('describeProblem', () => {
  it('names the line and any earlier rejection', () => {
    const xml = plan('abc');
    const text = describeProblem(xml, findJmxProblems(xml)[0], 'It did not work.');
    expect(text).toContain('line 5');
    expect(text).toContain('An earlier attempt failed: It did not work.');
  });
});
