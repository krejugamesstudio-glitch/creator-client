'use strict';
// Network helpers: JSON fetching and verified file downloads with a concurrency pool.
// Kept free of Electron imports so the core can be tested with plain Node.
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');

const USER_AGENT = 'CreatorLauncher/0.1 (+https://github.com/)';

async function fetchWithRetry(url, options = {}, retries = 3) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        ...options,
        headers: { 'User-Agent': USER_AGENT, ...(options.headers || {}) },
        signal: AbortSignal.timeout(options.timeoutMs || 60000),
      });
      if (res.status >= 500 || res.status === 429) {
        lastErr = new Error(`HTTP ${res.status} for ${url}`);
      } else {
        return res;
      }
    } catch (err) {
      lastErr = err;
    }
    await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
  }
  throw lastErr;
}

async function getJson(url, options) {
  const res = await fetchWithRetry(url, options);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function sha1File(file) {
  const hash = crypto.createHash('sha1');
  await pipeline(fs.createReadStream(file), hash);
  return hash.digest('hex');
}

async function fileOk(file, { sha1, size, verifyHash = false } = {}) {
  let stat;
  try {
    stat = await fsp.stat(file);
  } catch {
    return false;
  }
  if (!stat.isFile()) return false;
  if (size != null && stat.size !== size) return false;
  if (verifyHash && sha1) return (await sha1File(file)) === sha1;
  return true;
}

// Downloads url to dest (atomic: temp file + rename) and checks sha1 when given.
async function downloadFile(url, dest, { sha1, size, timeoutMs = 300000, onBytes } = {}) {
  await fsp.mkdir(path.dirname(dest), { recursive: true });
  const tmp = `${dest}.${process.pid}.${Math.random().toString(36).slice(2)}.part`;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetchWithRetry(url, { timeoutMs });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      const hash = crypto.createHash('sha1');
      const body = Readable.fromWeb(res.body);
      const total = size || Number(res.headers.get('content-length')) || 0;
      let received = 0;
      body.on('data', (chunk) => {
        hash.update(chunk);
        received += chunk.length;
        if (onBytes) onBytes(received, total);
      });
      await pipeline(body, fs.createWriteStream(tmp));
      const digest = hash.digest('hex');
      if (sha1 && digest !== sha1) throw new Error(`Bad checksum for ${path.basename(dest)}`);
      if (size != null) {
        const stat = await fsp.stat(tmp);
        if (stat.size !== size) throw new Error(`Bad size for ${path.basename(dest)}`);
      }
      await fsp.rename(tmp, dest);
      return;
    } catch (err) {
      await fsp.rm(tmp, { force: true });
      if (attempt === 2) throw err;
    }
  }
}

// Runs download jobs with limited parallelism and reports progress.
// job: { url, dest, sha1?, size?, verifyHash? }
async function downloadAll(jobs, { concurrency = 12, onProgress } = {}) {
  const totalBytes = jobs.reduce((sum, j) => sum + (j.size || 0), 0);
  let doneBytes = 0;
  let doneCount = 0;
  let index = 0;
  const report = () => onProgress && onProgress({ doneCount, total: jobs.length, doneBytes, totalBytes });
  async function worker() {
    while (index < jobs.length) {
      const job = jobs[index++];
      if (!(await fileOk(job.dest, job))) {
        await downloadFile(job.url, job.dest, job);
      }
      doneCount++;
      doneBytes += job.size || 0;
      report();
    }
  }
  report();
  await Promise.all(Array.from({ length: Math.min(concurrency, jobs.length || 1) }, worker));
}

module.exports = { USER_AGENT, fetchWithRetry, getJson, downloadFile, downloadAll, fileOk, sha1File };
