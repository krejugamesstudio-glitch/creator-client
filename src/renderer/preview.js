// Built-in recorder (no OBS): captures the Minecraft window in full quality, mixes game sound and
// microphone, records H.264 with MediaRecorder and keeps the last 30 s in memory.
// This window is the live preview; it stays alive (hidden) while the recorder is on.
import pl from './i18n/pl.json';
import en from './i18n/en.json';

const api = window.launcher;
const $ = (id) => document.getElementById(id);
let lang = 'pl';
let settings = {};
let platform = 'win32';
const t = (k, v = {}) => ((lang === 'pl' ? pl : en)[k] || en[k] || k).replace(/\{(\w+)\}/g, (m, x) => (x in v ? v[x] : m));

const RES = {
  '720p': [1280, 720],
  '1080p': [1920, 1080],
  '1440p': [2560, 1440],
  '2160p': [3840, 2160],
  vertical: [1080, 1920],
};
const QUALITY = { normal: 0.07, high: 0.11, ultra: 0.18 }; // bits per pixel per frame

const R = {
  armed: false,
  waiting: false,
  capture: null, // raw capture stream
  video: null, // video track that gets recorded (cropped for vertical)
  source: null, // { id, name }
  manualSource: '', // '' = Minecraft window automatically
  ctx: null,
  dest: null,
  ch: {}, // game / mic: { gain, analyser, stream, node }
  recorder: null,
  recToken: null,
  recStart: 0,
  pendingRecord: false,
  replay: null,
  error: '',
  waitTimer: null,
};

// ---------- state for the launcher ----------
function publish() {
  const st = {
    armed: R.armed,
    waiting: R.armed && !R.capture,
    recording: Boolean(R.recorder) || R.pendingRecord,
    replay: Boolean(R.replay && R.replay.header),
    elapsed: R.recorder ? Math.floor((Date.now() - R.recStart) / 1000) : 0,
    source: R.source ? R.source.name : '',
    error: R.error,
  };
  api.recState(st);
  renderUi(st);
}
setInterval(() => {
  if (R.recorder) publish();
}, 1000);

// ---------- audio ----------
function dbToGain(db) {
  return 10 ** (db / 20);
}
function ensureAudio() {
  if (R.ctx) return;
  R.ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'playback' });
  R.dest = R.ctx.createMediaStreamDestination();
  for (const id of ['game', 'mic']) {
    const gain = R.ctx.createGain();
    const analyser = R.ctx.createAnalyser();
    analyser.fftSize = 1024;
    gain.connect(analyser);
    analyser.connect(R.dest);
    R.ch[id] = { gain, analyser, stream: null, node: null };
  }
  applyGains();
}
function applyGains() {
  if (!R.ctx) return;
  R.ch.game.gain.gain.value = settings.recorderGameMute ? 0 : dbToGain(settings.recorderGameDb || 0);
  R.ch.mic.gain.gain.value = settings.recorderMicMute ? 0 : dbToGain(settings.recorderMicDb || 0);
}
function attach(id, stream) {
  const ch = R.ch[id];
  detach(id);
  ch.stream = stream;
  ch.node = R.ctx.createMediaStreamSource(stream);
  ch.node.connect(ch.gain);
}
function detach(id) {
  const ch = R.ch[id];
  if (!ch) return;
  if (ch.node) ch.node.disconnect();
  if (ch.stream) for (const tr of ch.stream.getTracks()) tr.stop();
  ch.node = null;
  ch.stream = null;
}
// Game sound: everything the computer plays (Windows loopback).
async function startGameAudio() {
  if (R.ch.game.stream || platform !== 'win32') return;
  try {
    const s = await navigator.mediaDevices.getUserMedia({
      audio: { mandatory: { chromeMediaSource: 'desktop' } },
      video: { mandatory: { chromeMediaSource: 'desktop', maxWidth: 16, maxHeight: 16, maxFrameRate: 1 } },
    });
    for (const v of s.getVideoTracks()) {
      v.stop();
      s.removeTrack(v);
    }
    attach('game', s);
  } catch (err) {
    console.warn('game audio', err);
  }
}
async function startMic() {
  if (!settings.recorderMic) {
    detach('mic');
    return;
  }
  try {
    const dev = settings.recorderMicDevice;
    const s = await navigator.mediaDevices.getUserMedia({
      audio: { deviceId: dev ? { exact: dev } : undefined, echoCancellation: false, noiseSuppression: true, autoGainControl: false },
      video: false,
    });
    attach('mic', s);
    fillMicDevices();
  } catch (err) {
    console.warn('mic', err);
    detach('mic');
  }
}
function level(analyser) {
  const data = new Float32Array(analyser.fftSize);
  analyser.getFloatTimeDomainData(data);
  let peak = 0;
  for (const v of data) peak = Math.max(peak, Math.abs(v));
  return peak > 0 ? 20 * Math.log10(peak) : -100;
}
setInterval(() => {
  if (document.hidden || !R.ctx) return;
  for (const id of ['game', 'mic']) {
    const db = R.ch[id].stream ? level(R.ch[id].analyser) : -100;
    const pct = Math.max(0, Math.min(100, ((db + 60) / 60) * 100));
    const el = $(`meter-${id}`);
    el.style.width = `${pct}%`;
    el.className = db > -3 ? 'hot' : db > -12 ? 'warm' : '';
  }
}, 60);

// ---------- video ----------
function outSize() {
  return RES[settings.recorderPreset] || RES['1080p'];
}
async function pickSource() {
  clearTimeout(R.waitTimer);
  if (!R.armed || R.capture) return;
  let list = [];
  try {
    list = await api.recSources();
  } catch {
    list = [];
  }
  fillSources(list);
  let src = null;
  if (R.manualSource) src = list.find((s) => s.id === R.manualSource);
  if (!src) src = list.find((s) => !s.screen && /^Minecraft/i.test(s.name) && !/launcher/i.test(s.name));
  if (!src) {
    publish();
    R.waitTimer = setTimeout(pickSource, 1500);
    return;
  }
  try {
    await startCapture(src);
  } catch (err) {
    R.error = String((err && err.message) || err);
    publish();
    R.waitTimer = setTimeout(pickSource, 3000);
  }
}
async function startCapture(src) {
  const vertical = settings.recorderPreset === 'vertical';
  const [w, h] = vertical ? [1920, 1080] : outSize();
  const fps = Number(settings.recorderFps) || 60;
  const capture = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: src.id, maxWidth: w, maxHeight: h, maxFrameRate: fps } },
  });
  const raw = capture.getVideoTracks()[0];
  raw.contentHint = 'motion'; // a game, not a slideshow: keep motion smooth
  raw.addEventListener('ended', () => lostSource());
  R.capture = capture;
  R.source = src;
  R.error = '';
  R.video = vertical ? verticalTrack(raw) : raw;
  $('pv-video').srcObject = new MediaStream([R.video]);
  if (settings.recorderReplay) startReplay();
  if (R.pendingRecord) {
    R.pendingRecord = false;
    await startRecording();
  }
  publish();
}
// Shorts: the middle of the picture, cropped to 9:16 and scaled to 1080x1920.
function verticalTrack(raw) {
  const proc = new MediaStreamTrackProcessor({ track: raw });
  const gen = new MediaStreamTrackGenerator({ kind: 'video' });
  const canvas = new OffscreenCanvas(1080, 1920);
  const g = canvas.getContext('2d', { alpha: false });
  g.imageSmoothingQuality = 'high';
  const reader = proc.readable.getReader();
  const writer = gen.writable.getWriter();
  (async () => {
    for (;;) {
      const { value: frame, done } = await reader.read();
      if (done) break;
      const sw = frame.displayWidth;
      const sh = frame.displayHeight;
      const cw = Math.min(sw, Math.round((sh * 9) / 16));
      g.drawImage(frame, Math.round((sw - cw) / 2), 0, cw, sh, 0, 0, 1080, 1920);
      const out = new VideoFrame(canvas, { timestamp: frame.timestamp });
      frame.close();
      await writer.write(out);
    }
  })().catch(() => {});
  return gen;
}
function stopCapture() {
  if (R.capture) for (const tr of R.capture.getTracks()) tr.stop();
  if (R.video) R.video.stop();
  R.capture = null;
  R.video = null;
  R.source = null;
  $('pv-video').srcObject = null;
}
// The game window closed (or the source went away): save what we have and wait for it again.
async function lostSource() {
  if (!R.capture) return;
  const wasRecording = Boolean(R.recorder);
  await stopRecording();
  stopReplay();
  stopCapture();
  R.pendingRecord = false;
  publish();
  if (R.armed) R.waitTimer = setTimeout(pickSource, 1500);
  if (wasRecording) console.info('source lost, recording saved');
}
function recordStream() {
  return new MediaStream([R.video, ...R.dest.stream.getAudioTracks()]);
}
function pickMime(list) {
  return list.find((m) => MediaRecorder.isTypeSupported(m)) || '';
}
function bitrate() {
  const [w, h] = outSize();
  const fps = Number(settings.recorderFps) || 60;
  return Math.round(w * h * fps * (QUALITY[settings.recorderQuality] || QUALITY.high));
}

// ---------- recording ----------
async function startRecording() {
  if (R.recorder) return;
  if (!R.capture) {
    R.pendingRecord = true; // starts as soon as the game window shows up
    if (!R.armed) await arm();
    publish();
    return;
  }
  const mime = pickMime([
    'video/mp4;codecs=avc1,mp4a.40.2',
    'video/mp4;codecs=avc1,opus',
    'video/mp4',
    'video/webm;codecs=h264,opus',
    'video/webm;codecs=vp9,opus',
    'video/webm',
  ]);
  const ext = mime.startsWith('video/mp4') ? 'mp4' : mime.includes('h264') ? 'mkv' : 'webm';
  const token = await api.recOpen({ kind: 'record', ext });
  const rec = new MediaRecorder(recordStream(), {
    mimeType: mime,
    videoBitsPerSecond: bitrate(),
    audioBitsPerSecond: 192000,
    videoKeyFrameIntervalDuration: 2000,
  });
  let queue = Promise.resolve();
  rec.ondataavailable = (e) => {
    if (!e.data || !e.data.size) return;
    const blob = e.data;
    queue = queue.then(async () => api.recWrite({ token, data: new Uint8Array(await blob.arrayBuffer()) }));
  };
  const done = new Promise((resolve) => {
    rec.onstop = () => {
      queue = queue.then(() => api.recClose({ token })).then(resolve, resolve);
    };
  });
  rec.start(1000);
  R.recorder = rec;
  R.recDone = done;
  R.recStart = Date.now();
  publish();
}
async function stopRecording() {
  R.pendingRecord = false;
  const rec = R.recorder;
  if (!rec) {
    publish();
    return;
  }
  R.recorder = null;
  if (rec.state !== 'inactive') rec.stop();
  publish();
  await R.recDone;
}
async function toggleRecording() {
  if (R.recorder || R.pendingRecord) await stopRecording();
  else await startRecording();
}

// ---------- last 30 seconds (replay buffer) ----------
// A second recorder writes WebM into memory. WebM is made of clusters that start on a key frame,
// so the last 30 s = the file header + every cluster from 30 s ago onwards.
const CLUSTER = [0x1f, 0x43, 0xb6, 0x75];
function concat(parts) {
  const size = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
// EBML helpers (just enough of WebM to find clusters that start on a video key frame)
function vintLen(first) {
  return first ? Math.clz32(first) - 24 + 1 : 9;
}
function vintValue(buf, at, len) {
  let v = buf[at] & (0xff >> len);
  for (let k = 1; k < len; k++) v = v * 256 + buf[at + k];
  return v;
}
function idLen(first) {
  return first >= 0x80 ? 1 : first >= 0x40 ? 2 : first >= 0x20 ? 3 : 4;
}
function findCluster(buf, from) {
  for (let i = Math.max(0, from); i < buf.length - 12; i++) {
    if (buf[i] !== CLUSTER[0] || buf[i + 1] !== CLUSTER[1] || buf[i + 2] !== CLUSTER[2] || buf[i + 3] !== CLUSTER[3]) continue;
    const len = vintLen(buf[i + 4]);
    if (len > 8) continue;
    if (buf[i + 4 + len] === 0xe7) return i; // cluster timecode follows: a real cluster
  }
  return -1;
}
// The video track number, read from the header (TrackEntry with TrackType 1).
function videoTrackOf(header) {
  for (let i = 0; i < header.length - 2; i++) {
    if (header[i] !== 0xae) continue;
    const end = Math.min(header.length, i + 200);
    let num = 0;
    let type = 0;
    for (let j = i + 2; j < end - 2; j++) {
      if (header[j] === 0xd7 && header[j + 1] === 0x81) num = num || header[j + 2];
      if (header[j] === 0x83 && header[j + 1] === 0x81) type = type || header[j + 2];
      if (num && type) break;
    }
    if (type === 1 && num) return num;
  }
  return 1;
}
// Finds the first video key frame at or after `from`. Returns the bytes of a fresh cluster that starts
// right at that key frame (same cluster timecode, so block times stay right) plus everything after it.
function cutAtKeyFrame(buf, from, track) {
  let c = findCluster(buf, from);
  while (c >= 0) {
    let pos = c + 4;
    pos += vintLen(buf[pos]);
    const tcStart = pos; // Timecode element (E7 ...)
    const tcLen = vintLen(buf[pos + 1]);
    pos = pos + 1 + tcLen + vintValue(buf, pos + 1, tcLen);
    const tcEnd = pos;
    for (let n = 0; n < 4000 && pos < buf.length - 8; n++) {
      const il = idLen(buf[pos]);
      if (il === 4 && buf[pos] === 0x1f && buf[pos + 1] === 0x43) break; // next cluster
      const sl = vintLen(buf[pos + il]);
      if (sl > 8) break;
      const size = vintValue(buf, pos + il, sl);
      const data = pos + il + sl;
      if (il === 1 && buf[pos] === 0xa3) {
        const tl = vintLen(buf[data]);
        if (vintValue(buf, data, tl) === track && buf[data + tl + 2] & 0x80) {
          const head = new Uint8Array([0x1f, 0x43, 0xb6, 0x75, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]);
          return concat([head, buf.subarray(tcStart, tcEnd), buf.subarray(pos)]);
        }
      }
      pos = data + size;
    }
    c = findCluster(buf, c + 1);
  }
  return null;
}
function startReplay() {
  stopReplay();
  if (!R.capture) return;
  const mime = pickMime(['video/webm;codecs=h264,opus', 'video/webm;codecs=vp9,opus', 'video/webm']);
  const rec = new MediaRecorder(recordStream(), {
    mimeType: mime,
    videoBitsPerSecond: bitrate(),
    audioBitsPerSecond: 160000,
    videoKeyFrameIntervalDuration: 1000,
  });
  const rp = { rec, mime, header: null, pending: [], chunks: [] };
  rec.ondataavailable = async (e) => {
    if (!e.data || !e.data.size) return;
    const buf = new Uint8Array(await e.data.arrayBuffer());
    const now = Date.now();
    if (!rp.header) {
      rp.pending.push(buf);
      const all = concat(rp.pending);
      const at = findCluster(all, 0);
      if (at >= 0) {
        rp.header = all.slice(0, at);
        rp.chunks.push({ t: now, data: all.slice(at) });
        rp.pending = [];
        publish();
      }
      return;
    }
    rp.chunks.push({ t: now, data: buf });
    while (rp.chunks.length && now - rp.chunks[0].t > 45000) rp.chunks.shift();
  };
  rec.start(500);
  R.replay = rp;
}
function stopReplay() {
  if (R.replay && R.replay.rec.state !== 'inactive') R.replay.rec.stop();
  R.replay = null;
}
async function saveReplay() {
  const rp = R.replay;
  if (!rp || !rp.header || !rp.chunks.length) return;
  const chunks = rp.chunks.slice();
  const data = concat(chunks.map((c) => c.data));
  const since = Date.now() - 30000;
  let offset = 0;
  for (const c of chunks) {
    if (c.t >= since) break;
    offset += c.data.length;
  }
  const track = videoTrackOf(rp.header);
  let body = cutAtKeyFrame(data, offset, track) || cutAtKeyFrame(data, 0, track);
  if (!body) {
    // could not read the blocks: fall back to the nearest cluster
    const at = findCluster(data, offset) >= 0 ? findCluster(data, offset) : findCluster(data, 0);
    if (at < 0) return;
    body = data.subarray(at);
  }
  const file = concat([rp.header, body]);
  const ext = rp.mime.includes('h264') ? 'mkv' : 'webm';
  const token = await api.recOpen({ kind: 'replay', ext });
  for (let i = 0; i < file.length; i += 4 * 1024 * 1024) await api.recWrite({ token, data: file.subarray(i, i + 4 * 1024 * 1024) });
  await api.recClose({ token });
}

// ---------- on / off ----------
async function arm() {
  if (R.armed) return;
  R.armed = true;
  ensureAudio();
  if (R.ctx.state === 'suspended') await R.ctx.resume().catch(() => {});
  await startGameAudio();
  await startMic();
  publish();
  pickSource();
}
async function disarm() {
  R.armed = false;
  clearTimeout(R.waitTimer);
  await stopRecording();
  stopReplay();
  stopCapture();
  publish();
}
// Changing quality or resolution restarts the capture (a running recording is saved first).
async function restartCapture() {
  if (!R.capture) return;
  const wasRecording = Boolean(R.recorder);
  await stopRecording();
  stopReplay();
  stopCapture();
  R.pendingRecord = wasRecording;
  await pickSource();
}

api.onRecCommand(async ({ action }) => {
  if (action === 'arm') await arm();
  else if (action === 'disarm') await disarm();
  else if (action === 'toggle') await toggleRecording();
  else if (action === 'replay') await saveReplay();
});

// ---------- UI ----------
function renderUi(st) {
  $('pv-empty').hidden = Boolean(R.capture);
  $('pv-video').hidden = !R.capture;
  $('pv-empty-text').textContent = !R.armed ? t('pv.off') : R.error ? t('pv.error', { error: R.error }) : t('pv.waiting');
  $('pv-arm').hidden = R.armed;
  $('pv-rec').hidden = !R.capture;
  $('pv-rec').classList.toggle('on', st.recording && Boolean(R.recorder));
  const mm = String(Math.floor(st.elapsed / 60)).padStart(2, '0');
  const ss = String(st.elapsed % 60).padStart(2, '0');
  $('pv-rec-text').textContent = R.recorder ? `${t('rec.recording')} ${mm}:${ss}` : t('pv.live');
  const [w, h] = outSize();
  $('pv-info').textContent = R.capture ? `${R.source.name} · ${w}×${h} · ${settings.recorderFps || 60} FPS` : '';
  const toggle = $('pv-toggle');
  toggle.classList.toggle('stop', st.recording);
  toggle.firstElementChild.textContent = st.recording ? t('rec.stopRecord') : t('rec.startRecord');
  $('pv-replay').disabled = !st.replay;
  $('pv-off').hidden = !R.armed;
  $('pv-game-note').hidden = platform === 'win32';
}

function applyTexts() {
  $('pv-title').textContent = t('pv.title');
  $('pv-arm-text').textContent = t('rec.powerOn');
  $('pv-replay').textContent = t('rec.saveReplay');
  $('pv-folder').textContent = t('rec.folder');
  $('pv-off').textContent = t('rec.powerOff');
  $('pv-settings-title').textContent = t('rec.settings');
  $('pv-l-source').textContent = t('pv.source');
  $('pv-l-res').textContent = t('rec.preset');
  $('pv-l-fps').textContent = t('pv.fps');
  $('pv-l-quality').textContent = t('pv.quality');
  $('pv-mixer-title').textContent = t('pv.mixer');
  $('pv-l-game').textContent = t('pv.game');
  $('pv-l-mic').textContent = t('pv.mic');
  $('pv-game-note').textContent = t('pv.gameWindowsOnly');
  const res = $('pv-res');
  res.innerHTML = '';
  for (const [value, key] of [['720p', 'rec.p720'], ['1080p', 'rec.p1080'], ['1440p', 'rec.p1440'], ['2160p', 'rec.p2160'], ['vertical', 'rec.pvertical']]) {
    res.add(new Option(t(key), value));
  }
  const q = $('pv-quality');
  q.innerHTML = '';
  for (const id of ['normal', 'high', 'ultra']) q.add(new Option(t(`pv.q.${id}`), id));
  fillControls();
}
function fillControls() {
  $('pv-res').value = settings.recorderPreset || '1080p';
  $('pv-fps').value = String(settings.recorderFps || 60);
  $('pv-quality').value = settings.recorderQuality || 'high';
  $('vol-game').value = String(settings.recorderGameDb || 0);
  $('vol-mic').value = String(settings.recorderMicDb || 0);
  $('db-game').textContent = `${settings.recorderGameDb || 0} dB`;
  $('db-mic').textContent = `${settings.recorderMicDb || 0} dB`;
  $('mic-on').checked = Boolean(settings.recorderMic);
  for (const id of ['game', 'mic']) {
    const muted = id === 'game' ? settings.recorderGameMute : settings.recorderMicMute;
    const b = $(`mute-${id}`);
    b.textContent = muted ? t('pv.muted') : t('pv.mute');
    b.classList.toggle('danger', Boolean(muted));
  }
  $('mic-device').disabled = !settings.recorderMic;
}
function fillSources(list) {
  const sel = $('pv-source');
  const keep = R.manualSource;
  sel.innerHTML = '';
  sel.add(new Option(t('pv.auto'), ''));
  for (const s of list) sel.add(new Option(s.screen ? `${t('pv.screen')} · ${s.name}` : s.name, s.id));
  sel.value = list.some((s) => s.id === keep) ? keep : '';
}
async function fillMicDevices() {
  const sel = $('mic-device');
  let devices = [];
  try {
    devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
  } catch {
    devices = [];
  }
  sel.innerHTML = '';
  sel.add(new Option(t('pv.micDefault'), ''));
  for (const d of devices) if (d.deviceId && d.deviceId !== 'default') sel.add(new Option(d.label || d.deviceId.slice(0, 8), d.deviceId));
  sel.value = settings.recorderMicDevice || '';
}

async function save(patch) {
  settings = await api.setSettings(patch);
  return settings;
}
$('pv-min').addEventListener('click', () => api.minimizeSelf());
$('pv-close').addEventListener('click', () => api.closeSelf());
$('pv-arm').addEventListener('click', () => arm());
$('pv-off').addEventListener('click', () => disarm());
$('pv-toggle').addEventListener('click', () => toggleRecording());
$('pv-replay').addEventListener('click', () => saveReplay());
$('pv-folder').addEventListener('click', () => api.openRecordings());
$('pv-source').addEventListener('change', async (e) => {
  R.manualSource = e.target.value;
  if (R.capture) await restartCapture();
});
$('pv-source').addEventListener('focus', async () => fillSources(await api.recSources().catch(() => [])));
$('pv-res').addEventListener('change', async (e) => {
  await save({ recorderPreset: e.target.value });
  await restartCapture();
});
$('pv-fps').addEventListener('change', async (e) => {
  await save({ recorderFps: Number(e.target.value) });
  await restartCapture();
});
$('pv-quality').addEventListener('change', async (e) => {
  await save({ recorderQuality: e.target.value });
  if (!R.recorder) await restartCapture();
});
for (const id of ['game', 'mic']) {
  const key = id === 'game' ? 'recorderGameDb' : 'recorderMicDb';
  $(`vol-${id}`).addEventListener('input', (e) => {
    settings[key] = Number(e.target.value);
    $(`db-${id}`).textContent = `${settings[key]} dB`;
    applyGains();
  });
  $(`vol-${id}`).addEventListener('change', (e) => save({ [key]: Number(e.target.value) }));
  $(`mute-${id}`).addEventListener('click', async () => {
    const mk = id === 'game' ? 'recorderGameMute' : 'recorderMicMute';
    await save({ [mk]: !settings[mk] });
    applyGains();
    fillControls();
  });
}
$('mic-on').addEventListener('change', async (e) => {
  await save({ recorderMic: e.target.checked });
  fillControls();
  if (R.armed) await startMic();
});
$('mic-device').addEventListener('change', async (e) => {
  await save({ recorderMicDevice: e.target.value });
  if (R.armed) await startMic();
});

api.onSettingsChanged(async (next) => {
  const before = settings;
  settings = next;
  lang = next.language;
  applyTexts();
  applyGains();
  if (before.recorderMic !== next.recorderMic && R.armed) await startMic();
  if (before.recorderReplay !== next.recorderReplay && R.capture) {
    if (next.recorderReplay) startReplay();
    else stopReplay();
    publish();
  }
  if ((before.recorderPreset !== next.recorderPreset || before.recorderFps !== next.recorderFps) && R.capture) await restartCapture();
});

(async function init() {
  const hello = await api.recHello();
  settings = hello.settings;
  platform = hello.platform;
  lang = settings.language;
  applyTexts();
  fillMicDevices();
  fillSources(await api.recSources().catch(() => []));
  publish();
  for (const cmd of hello.pending) {
    if (cmd.action === 'arm') await arm();
    else if (cmd.action === 'disarm') await disarm();
    else if (cmd.action === 'toggle') await toggleRecording();
    else if (cmd.action === 'replay') await saveReplay();
  }
})();
