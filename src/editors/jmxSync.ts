import * as crypto from 'node:crypto';

/** Normalizes line endings and computes SHA-256 hex digest to prevent `.jmx` echo loops. */
export function hashJmx(content: string): string {
  const normalized = content.replace(/\r\n/g, '\n');
  return crypto.createHash('sha256').update(normalized, 'utf8').digest('hex');
}

/** JMeter stops reading at the closing root tag, so it loads such text without an error and drops the rest. */
export function hasContentAfterPlan(xml: string): boolean {
  const end = /<\/jmeterTestPlan\s*>([\s\S]*)$/.exec(xml);
  return end !== null && end[1].replace(/<!--[\s\S]*?-->|<\?[\s\S]*?\?>/g, '').trim() !== '';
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

/**
 * Tracks document-originated reload versions so `plan_changed` echoes from
 * raw XML edits do not overwrite the VS Code buffer (preserving XML comments
 * and formatting that JMeter's SaveService does not round-trip).
 */
export class DocumentReloadTracker {
  private readonly inFlight = new Set<Promise<unknown>>();
  private readonly docOriginatedVersions = new Set<number>();
  private readonly maxRecordedVersions = 64;

  async track<T extends { version: number }>(reloadFn: () => Promise<T>): Promise<T> {
    const promise = reloadFn();
    this.inFlight.add(promise);
    try {
      const result = await promise;
      this.recordVersion(result.version);
      return result;
    } finally {
      this.inFlight.delete(promise);
    }
  }

  recordVersion(version: number): void {
    this.docOriginatedVersions.add(version);
    if (this.docOriginatedVersions.size > this.maxRecordedVersions) {
      const oldest = this.docOriginatedVersions.values().next().value;
      if (oldest !== undefined) {
        this.docOriginatedVersions.delete(oldest);
      }
    }
  }

  async isDocumentOriginated(version: number | undefined): Promise<boolean> {
    if (this.inFlight.size > 0) {
      await Promise.allSettled(Array.from(this.inFlight));
    }
    return typeof version === 'number' && this.docOriginatedVersions.has(version);
  }

  reset(): void {
    this.docOriginatedVersions.clear();
  }
}
