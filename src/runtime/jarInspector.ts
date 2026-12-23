import * as fs from 'node:fs';

export const DAEMON_MAIN_CLASS_ENTRY = 'org/qainsights/jmeter/ai/daemon/FeatherWandDaemonMain.class';

const EOCD_SIGNATURE = 0x06054b50;
const CD_FILE_HEADER_SIGNATURE = 0x02014b50;
const MAX_EOCD_SCAN = 65557; // 22-byte EOCD + max 65535-byte comment

/**
 * Inspects a JAR/ZIP file's Central Directory without external tools and returns
 * true when it contains the requested entry path (forward-slash delimited).
 */
export function jarContainsEntry(jarPath: string, entryName: string): boolean {
  let fd: number | null = null;
  try {
    const stat = fs.statSync(jarPath);
    if (!stat.isFile() || stat.size < 22) {
      return false;
    }
    fd = fs.openSync(jarPath, 'r');
    const tailLen = Math.min(stat.size, MAX_EOCD_SCAN);
    const tailOffset = stat.size - tailLen;
    const tail = Buffer.allocUnsafe(tailLen);
    fs.readSync(fd, tail, 0, tailLen, tailOffset);

    let eocdPos = -1;
    for (let i = tailLen - 22; i >= 0; i--) {
      if (tail.readUInt32LE(i) === EOCD_SIGNATURE) {
        const commentLen = tail.readUInt16LE(i + 20);
        if (i + 22 + commentLen === tailLen) {
          eocdPos = i;
          break;
        }
      }
    }
    if (eocdPos < 0) {
      return false;
    }

    const cdSize = tail.readUInt32LE(eocdPos + 12);
    const cdOffset = tail.readUInt32LE(eocdPos + 16);
    if (cdOffset + cdSize > stat.size || cdSize === 0) {
      return false;
    }

    const cd = Buffer.allocUnsafe(cdSize);
    fs.readSync(fd, cd, 0, cdSize, cdOffset);

    let offset = 0;
    while (offset + 46 <= cd.length) {
      if (cd.readUInt32LE(offset) !== CD_FILE_HEADER_SIGNATURE) {
        break;
      }
      const nameLen = cd.readUInt16LE(offset + 28);
      const extraLen = cd.readUInt16LE(offset + 30);
      const commentLen = cd.readUInt16LE(offset + 32);
      const nameEnd = offset + 46 + nameLen;
      if (nameEnd > cd.length) {
        break;
      }
      if (cd.toString('utf8', offset + 46, nameEnd) === entryName) {
        return true;
      }
      offset = nameEnd + extraLen + commentLen;
    }
    return false;
  } catch {
    return false;
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore close errors
      }
    }
  }
}

export function isDaemonCapableJar(jarPath: string): boolean {
  return jarContainsEntry(jarPath, DAEMON_MAIN_CLASS_ENTRY);
}
