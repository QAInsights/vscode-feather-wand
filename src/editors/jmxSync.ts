import * as crypto from 'node:crypto';

/** Normalizes line endings and computes SHA-256 hex digest to prevent `.jmx` echo loops. */
export function hashJmx(content: string): string {
  const normalized = content.replace(/\r\n/g, '\n');
  return crypto.createHash('sha256').update(normalized, 'utf8').digest('hex');
}

export function shouldSyncDocumentToDaemon(
  documentText: string,
  lastSyncedHash: string | null,
): boolean {
  if (!documentText.trim()) {
    return false;
  }
  return hashJmx(documentText) !== lastSyncedHash;
}
