import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { downloadAndVerify } from '../src/runtime/bootstrapper';

const tempDirs: string[] = [];
const servers: http.Server[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fw-boot-'));
  tempDirs.push(dir);
  return dir;
}

async function startServer(payload: Buffer): Promise<{ url: string; redirectUrl: string }> {
  const server = http.createServer((req, res) => {
    if (req.url === '/redirect') {
      res.writeHead(302, { Location: '/artifact' });
      res.end();
      return;
    }
    if (req.url === '/artifact') {
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Length': payload.length,
      });
      res.end(payload);
      return;
    }
    res.writeHead(404);
    res.end('not found');
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  return {
    url: `http://127.0.0.1:${addr.port}/artifact`,
    redirectUrl: `http://127.0.0.1:${addr.port}/redirect`,
  };
}

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (s) => new Promise<void>((resolve) => s.close(() => resolve())),
    ),
  );
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('bootstrapper downloadAndVerify', () => {
  it('downloads and verifies matching SHA-512 and SHA-256 digests', async () => {
    const payload = Buffer.from('feather-wand-runtime-fixture-content');
    const sha256 = crypto.createHash('sha256').update(payload).digest('hex');
    const sha512 = crypto.createHash('sha512').update(payload).digest('hex');
    const { url } = await startServer(payload);
    const dir = makeTempDir();
    const dest = path.join(dir, 'artifact.bin');

    const result = await downloadAndVerify({
      url,
      destPath: dest,
      expectedSha256: sha256,
      expectedSha512: sha512,
    });

    expect(result.sha256).toBe(sha256);
    expect(result.sha512).toBe(sha512);
    expect(fs.readFileSync(dest).equals(payload)).toBe(true);
  });

  it('follows HTTP 302 redirects cleanly', async () => {
    const payload = Buffer.from('redirected-payload');
    const sha512 = crypto.createHash('sha512').update(payload).digest('hex');
    const { redirectUrl } = await startServer(payload);
    const dir = makeTempDir();
    const dest = path.join(dir, 'redirected.bin');

    await downloadAndVerify({
      url: redirectUrl,
      destPath: dest,
      expectedSha512: sha512,
    });

    expect(fs.readFileSync(dest).equals(payload)).toBe(true);
  });

  it('rejects SHA-512 mismatch and cleans up temp download file', async () => {
    const payload = Buffer.from('corrupted-payload');
    const { url } = await startServer(payload);
    const dir = makeTempDir();
    const dest = path.join(dir, 'bad.bin');

    await expect(
      downloadAndVerify({
        url,
        destPath: dest,
        expectedSha512: '0'.repeat(128),
      }),
    ).rejects.toThrow(/SHA-512 verification failed/i);

    expect(fs.existsSync(dest)).toBe(false);
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  it('reports bytes and stops without leaving files when cancelled', async () => {
    const server = http.createServer((_req, res) => {
      res.writeHead(200, { 'Content-Length': 1000 });
      res.write(Buffer.alloc(400));
    });
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as { port: number };
    const dir = makeTempDir();
    const controller = new AbortController();
    const progress: number[][] = [];
    await expect(
      downloadAndVerify({
        url: `http://127.0.0.1:${port}/`,
        destPath: path.join(dir, 'jmeter.tgz'),
        signal: controller.signal,
        onProgress: (received, total) => {
          progress.push([received, total]);
          controller.abort();
        },
      }),
    ).rejects.toThrow();
    expect(progress).toEqual([[400, 1000]]);
    expect(fs.readdirSync(dir)).toEqual([]);
  });
});
