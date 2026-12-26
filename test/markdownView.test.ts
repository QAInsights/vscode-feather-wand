import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MarkdownView, parseMarkdownBlocks } from '../src/webview/components/MarkdownView';

describe('parseMarkdownBlocks', () => {
  it('parses fenced code blocks with c# language identifier without freezing', () => {
    const md = ['Before', '```c#', 'var x = 1;', '```', 'After'].join('\n');
    expect(parseMarkdownBlocks(md)).toEqual([
      { type: 'paragraph', lines: ['Before'] },
      { type: 'code', language: 'c#', code: 'var x = 1;' },
      { type: 'paragraph', lines: ['After'] },
    ]);
  });

  it('parses fenced code blocks with multiword info strings', () => {
    const md = ['```groovy title="setup.groovy" linenums', 'log.info("ok")', '```'].join('\n');
    expect(parseMarkdownBlocks(md)).toEqual([
      { type: 'code', language: 'groovy', code: 'log.info("ok")' },
    ]);
  });

  it('handles 4-backtick fences containing inner triple backticks', () => {
    const md = ['````markdown', '```xml', '<test/>', '```', '````'].join('\n');
    expect(parseMarkdownBlocks(md)).toEqual([
      { type: 'code', language: 'markdown', code: '```xml\n<test/>\n```' },
    ]);
  });

  it('terminates on unclosed fences and bare heading markers', () => {
    const md = ['## ', '```c#', 'Console.WriteLine("hi");'].join('\n');
    expect(parseMarkdownBlocks(md)).toEqual([
      { type: 'paragraph', lines: ['## '] },
      { type: 'code', language: 'c#', code: 'Console.WriteLine("hi");' },
    ]);
  });
});

describe('MarkdownView links', () => {
  const render = (text: string) =>
    renderToStaticMarkup(createElement(MarkdownView, { text, onCopy: () => undefined }));
  const link = (url: string, label = url) => `<a href="${url}" title="${url}">${label}</a>`;

  it('renders labelled links, including inside bold text', () => {
    expect(render('See [the docs](https://jmeter.ai/docs).')).toContain(
      `See ${link('https://jmeter.ai/docs', 'the docs')}.`,
    );
    expect(render('**[docs](https://jmeter.ai)**')).toContain(
      `<strong>${link('https://jmeter.ai', 'docs')}</strong>`,
    );
    expect(render('[a](https://x.test/A_(b))')).toContain(link('https://x.test/A_(b)', 'a'));
  });

  it('accepts link titles and escaped parentheses', () => {
    expect(render('[docs](https://x.test/a "The docs")')).toBe(
      `<div class="fw-md"><p>${link('https://x.test/a', 'docs')}</p></div>`,
    );
    expect(render('[a](https://x.test/A_\\(b\\))')).toContain(link('https://x.test/A_(b)', 'a'));
  });

  it('links bare URLs without the punctuation around them', () => {
    expect(render('Open https://x.test/a_(b), then (https://x.test/c).')).toContain(
      `Open ${link('https://x.test/a_(b)')}, then (${link('https://x.test/c')}).`,
    );
    expect(render('**https://x.test**')).toContain(`<strong>${link('https://x.test')}</strong>`);
  });

  it('leaves code, JMeter variables and other schemes as text', () => {
    for (const text of [
      '`https://x.test`',
      'https://${host}/login',
      '[login](https://${host}/login)',
      '[run](command:workbench.action.quit)',
      '[x](javascript:alert(1))',
      '[f](file:///etc/passwd)',
    ]) {
      expect(render(text), text).not.toContain('<a ');
    }
  });
});
