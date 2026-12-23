import { describe, expect, it } from 'vitest';
import { parseSseBlock } from '../src/daemon/daemonClient';
import { hashJmx, shouldSyncDocumentToDaemon } from '../src/editors/jmxSync';

describe('jmxSync', () => {
  it('normalizes CRLF and LF line endings when hashing', () => {
    const lf = '<jmeterTestPlan>\n  <hashTree/>\n</jmeterTestPlan>\n';
    const crlf = '<jmeterTestPlan>\r\n  <hashTree/>\r\n</jmeterTestPlan>\r\n';
    expect(hashJmx(lf)).toBe(hashJmx(crlf));
  });

  it('suppresses echo sync when hash matches and ignores empty documents', () => {
    const xml = '<jmeterTestPlan><hashTree/></jmeterTestPlan>';
    const digest = hashJmx(xml);
    expect(shouldSyncDocumentToDaemon(xml, digest)).toBe(false);
    expect(shouldSyncDocumentToDaemon('   \n\t  ', null)).toBe(false);
    expect(shouldSyncDocumentToDaemon(xml + '\n', digest)).toBe(true);
  });
});

describe('parseSseBlock', () => {
  it('parses event type and JSON payload', () => {
    const parsed = parseSseBlock('event: chat_token\ndata: {"turnId":"t1","text":"hi"}');
    expect(parsed).toEqual({
      type: 'chat_token',
      data: { turnId: 't1', text: 'hi' },
    });
  });

  it('ignores SSE comment heartbeats', () => {
    expect(parseSseBlock(': ping')).toBeNull();
    expect(parseSseBlock(': connected\n')).toBeNull();
  });

  it('returns null for malformed JSON payload', () => {
    expect(parseSseBlock('event: broken\ndata: {not-json')).toBeNull();
  });
});
