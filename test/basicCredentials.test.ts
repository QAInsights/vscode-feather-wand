import { describe, expect, it } from 'vitest';
import { decodeBasicCredentials, encodeBasicCredentials } from '../src/webview/lib/basicCredentials';

describe('Basic credentials', () => {
  it('round-trips UTF-8 user names and secrets', () => {
    const encoded = encodeBasicCredentials('málaga@example.com', 'tøken-密碼');
    expect(encoded.startsWith('Basic ')).toBe(true);
    expect(decodeBasicCredentials(encoded)).toEqual({
      user: 'málaga@example.com',
      secret: 'tøken-密碼',
    });
  });

  it('rejects malformed or incomplete values', () => {
    expect(decodeBasicCredentials('Bearer abc')).toBeNull();
    expect(decodeBasicCredentials('Basic not-base64')).toBeNull();
    expect(decodeBasicCredentials(`Basic ${btoa('missing-delimiter')}`)).toBeNull();
    expect(decodeBasicCredentials(`Basic ${btoa(String.fromCharCode(0xff))}`)).toBeNull();
  });
});
