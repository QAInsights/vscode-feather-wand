import { execFile } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as https from 'node:https';
import * as http from 'node:http';
import * as path from 'node:path';
import { promisify } from 'node:util';
import type { SetupProgress } from '../daemon/daemonState';
import { isDaemonCapableJar } from './jarInspector';
import {
  BOOTSTRAPPED_JAR_DIR,
  BOOTSTRAPPED_JMETER_HOME,
  JMETER_VERSION,
  isValidJMeterHome,
} from './runtimeManager';

const execFileAsync = promisify(execFile);

export const JMETER_ARCHIVE_URL = `https://archive.apache.org/dist/jmeter/binaries/apache-jmeter-${JMETER_VERSION}.tgz`;
export const JMETER_ARCHIVE_SHA512 =
  '5978a1a35edb5a7d428e270564ff49d2b1b257a65e17a759d259a9283fc17093e522fe46f474a043864aea6910683486340706d745fcdf3db1505fd71e689083';

export type ProgressCallback = (message: string, percent?: number, setup?: SetupProgress) => void;

export interface DownloadOptions {
  url: string;
  destPath: string;
  expectedSha512?: string;
  expectedSha256?: string;
  onProgress?: (receivedBytes: number, totalBytes: number) => void;
  signal?: AbortSignal;
}

/** Downloads a URL (following redirects) atomically and verifies optional SHA-256 / SHA-512 checksum. */
export async function downloadAndVerify(options: DownloadOptions): Promise<{ sha256: string; sha512: string }> {
  await fs.promises.mkdir(path.dirname(options.destPath), { recursive: true });
  const tmpPath = `${options.destPath}.download-${Date.now()}`;
  const hash256 = crypto.createHash('sha256');
  const hash512 = crypto.createHash('sha512');

  const fetchOnce = (targetUrl: string, redirectsLeft: number): Promise<void> =>
    new Promise((resolve, reject) => {
      if (options.signal?.aborted) {
        reject(new Error('Download cancelled.'));
        return;
      }
      const parsed = new URL(targetUrl);
      const client = parsed.protocol === 'http:' ? http : https;
      const req = client.get(
        parsed,
        { headers: { 'User-Agent': 'feather-wand-vscode/0.1.0' } },
        (res) => {
          const status = res.statusCode ?? 0;
          if ([301, 302, 303, 307, 308].includes(status) && res.headers.location) {
            res.resume();
            if (redirectsLeft <= 0) {
              reject(new Error('Too many redirects while downloading runtime.'));
              return;
            }
            const nextUrl = new URL(res.headers.location, parsed).toString();
            fetchOnce(nextUrl, redirectsLeft - 1).then(resolve, reject);
            return;
          }
          if (status < 200 || status >= 300) {
            res.resume();
            reject(new Error(`Download failed with HTTP ${status} from ${targetUrl}`));
            return;
          }
          const total = Number.parseInt(res.headers['content-length'] ?? '0', 10) || 0;
          let received = 0;
          let lastPercent = 0;
          const out = fs.createWriteStream(tmpPath);
          res.on('data', (chunk: Buffer) => {
            received += chunk.length;
            hash256.update(chunk);
            hash512.update(chunk);
            const percent = total > 0 ? Math.round((received / total) * 100) : 0;
            if (percent > lastPercent) {
              lastPercent = percent;
              options.onProgress?.(received, total);
            }
          });
          res.pipe(out);
          out.on('finish', () => {
            out.close((err) => (err ? reject(err) : resolve()));
          });
          out.on('error', reject);
          res.on('error', reject);
        },
      );
      req.on('error', reject);
      const onAbort = () => {
        req.destroy(new Error('Download cancelled.'));
      };
      options.signal?.addEventListener('abort', onAbort, { once: true });
    });

  try {
    await fetchOnce(options.url, 5);
    const sha256 = hash256.digest('hex');
    const sha512 = hash512.digest('hex');
    if (options.expectedSha512 && sha512.toLowerCase() !== options.expectedSha512.toLowerCase()) {
      throw new Error(`SHA-512 verification failed for ${options.url}. Expected ${options.expectedSha512}, got ${sha512}`);
    }
    if (options.expectedSha256 && sha256.toLowerCase() !== options.expectedSha256.toLowerCase()) {
      throw new Error(`SHA-256 verification failed for ${options.url}. Expected ${options.expectedSha256}, got ${sha256}`);
    }
    await fs.promises.rename(tmpPath, options.destPath);
    return { sha256, sha512 };
  } catch (err) {
    await fs.promises.rm(tmpPath, { force: true }).catch(() => {});
    throw err;
  }
}

const downloadProgress =
  (step: SetupProgress['step'], onProgress?: ProgressCallback): DownloadOptions['onProgress'] =>
  (receivedBytes, totalBytes) => {
    const percent = Math.round((receivedBytes / totalBytes) * 100);
    onProgress?.(`Downloading (${percent}%)`, percent, { step, receivedBytes, totalBytes });
  };

export async function bootstrapJMeter(
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
  archiveUrl: string = JMETER_ARCHIVE_URL,
  expectedSha512: string = JMETER_ARCHIVE_SHA512,
  targetDir: string = BOOTSTRAPPED_JMETER_HOME,
): Promise<string> {
  if (isValidJMeterHome(targetDir)) {
    return targetDir;
  }
  await fs.promises.mkdir(path.dirname(targetDir), { recursive: true });
  const archivePath = path.join(path.dirname(targetDir), `apache-jmeter-${JMETER_VERSION}.tgz`);
  onProgress?.(`Downloading Apache JMeter ${JMETER_VERSION}...`, 5, { step: 'jmeter' });
  await downloadAndVerify({
    url: archiveUrl,
    destPath: archivePath,
    expectedSha512,
    onProgress: downloadProgress('jmeter', onProgress),
    signal,
  });

  onProgress?.('Extracting Apache JMeter...', 90, { step: 'unpack' });
  const stagingDir = `${targetDir}.staging-${Date.now()}`;
  await fs.promises.rm(stagingDir, { recursive: true, force: true });
  await fs.promises.mkdir(stagingDir, { recursive: true });
  try {
    await execFileAsync('tar', ['-xz', '--strip-components=1', '-f', archivePath, '-C', stagingDir], {
      timeout: 120000,
      signal,
    });
    if (!isValidJMeterHome(stagingDir)) {
      throw new Error('Extracted JMeter archive is missing expected bin/lib directories.');
    }
    await fs.promises.rm(targetDir, { recursive: true, force: true });
    await fs.promises.rename(stagingDir, targetDir);
  } catch (err) {
    await fs.promises.rm(stagingDir, { recursive: true, force: true }).catch(() => {});
    throw err;
  } finally {
    await fs.promises.rm(archivePath, { force: true }).catch(() => {});
  }
  onProgress?.(`Apache JMeter ${JMETER_VERSION} ready.`, 100);
  return targetDir;
}

function fetchJson(url: string): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const client = parsed.protocol === 'http:' ? http : https;
    const req = client.get(
      parsed,
      { headers: { 'User-Agent': 'feather-wand-vscode/0.1.0', Accept: 'application/vnd.github+json' } },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          const status = res.statusCode ?? 0;
          const body = Buffer.concat(chunks).toString('utf8');
          if (status < 200 || status >= 300) {
            reject(new Error(`Release lookup failed with HTTP ${status}: ${body.slice(0, 200)}`));
            return;
          }
          try {
            resolve(JSON.parse(body) as Record<string, unknown>);
          } catch (err) {
            reject(err);
          }
        });
      },
    );
    req.on('error', reject);
  });
}

function fetchText(url: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const client = parsed.protocol === 'http:' ? http : https;
    client.get(parsed, { headers: { 'User-Agent': 'feather-wand-vscode/0.1.0' } }, (res) => {
      if ([301, 302, 307, 308].includes(res.statusCode ?? 0) && res.headers.location) {
        res.resume();
        fetchText(new URL(res.headers.location, parsed).toString()).then(resolve, reject);
        return;
      }
      const status = res.statusCode ?? 0;
      if (status < 200 || status >= 300) {
        res.resume();
        reject(new Error(`HTTP ${status} fetching ${url}`));
        return;
      }
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    }).on('error', reject);
  });
}

export async function bootstrapFeatherWandJar(
  releaseRepo: string = 'QAInsights/jmeter-ai',
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
  targetDir: string = BOOTSTRAPPED_JAR_DIR,
): Promise<string> {
  onProgress?.(`Checking latest release of ${releaseRepo}...`, 5, { step: 'plugin' });
  const release = await fetchJson(`https://api.github.com/repos/${releaseRepo}/releases/latest`);
  const assets = Array.isArray(release.assets) ? (release.assets as Array<{ name?: string; browser_download_url?: string }>) : [];
  const jarAsset = assets.find(
    (a) =>
      typeof a.name === 'string' &&
      a.name.startsWith('jmeter-agent-') &&
      a.name.endsWith('.jar') &&
      !a.name.endsWith('-sources.jar') &&
      !a.name.endsWith('-javadoc.jar'),
  );
  if (!jarAsset?.name || !jarAsset.browser_download_url) {
    throw new Error(`No jmeter-agent-*.jar asset found in the latest release of ${releaseRepo}.`);
  }

  let expectedSha256: string | undefined;
  const shaAsset = assets.find((a) => a.name === `${jarAsset.name}.sha256`);
  if (shaAsset?.browser_download_url) {
    const raw = await fetchText(shaAsset.browser_download_url);
    const match = raw.trim().match(/^([a-fA-F0-9]{64})/);
    if (match) {
      expectedSha256 = match[1];
    }
  }

  await fs.promises.mkdir(targetDir, { recursive: true });
  const destPath = path.join(targetDir, jarAsset.name);
  const stagedPath = `${destPath}.staging-${Date.now()}`;
  onProgress?.(`Downloading ${jarAsset.name}...`, 15, { step: 'plugin' });
  try {
    await downloadAndVerify({
      url: jarAsset.browser_download_url,
      destPath: stagedPath,
      expectedSha256,
      onProgress: downloadProgress('plugin', onProgress),
      signal,
    });
    if (!isDaemonCapableJar(stagedPath)) {
      throw new Error(
        `Downloaded ${jarAsset.name} from ${releaseRepo}, but it does not contain FeatherWandDaemonMain (headless daemon support). Build or install a daemon-capable release and set featherWand.daemonJarPath.`,
      );
    }
    await fs.promises.rename(stagedPath, destPath);
  } catch (err) {
    await fs.promises.rm(stagedPath, { force: true }).catch(() => {});
    throw err;
  }
  onProgress?.(`${jarAsset.name} ready.`, 100);
  return destPath;
}
