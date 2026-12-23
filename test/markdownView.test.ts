import { describe, expect, it } from 'vitest';
import { parseMarkdownBlocks } from '../src/webview/components/MarkdownView';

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
