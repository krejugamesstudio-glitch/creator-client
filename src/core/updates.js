'use strict';
// Launcher updates (electron-updater + GitHub Releases).
// - The game does not start on an outdated launcher: ensureLatest() looks for a newer release before every start.
// - autoUpdate on (default): a new version is downloaded and installed by itself (after a short countdown, never while
//   the game runs or something is being recorded). Off: the player clicks "Aktualizuj" in the update bar.
// - No internet / GitHub not answering: nothing can be checked, so playing is not blocked.
const FRESH_MS = 5 * 60 * 1000; // a check this recent is good enough when starting the game
const PLAY_CHECK_MS = 7000; // how long starting the game may wait for the check
const COUNTDOWN_S = 10;

function createUpdates({ updater, isAuto, isBusy, onStatus, install, countdown = COUNTDOWN_S, checkTimeout = PLAY_CHECK_MS }) {
  let status = { state: 'idle' }; // nothing checked yet ('off' = this copy does not update itself)
  let pending = ''; // the newer version that is out ('' = this is the newest one)
  let wanted = false; // the player clicked "Aktualizuj": install as soon as it is downloaded
  let downloading = false;
  let checkedAt = 0;
  let triedAt = 0; // also counts checks that failed
  let timer = null;

  const set = (next) => {
    status = { ...next, version: pending };
    onStatus(status);
  };
  const stopCountdown = () => {
    clearInterval(timer);
    timer = null;
  };
  // what to do with a downloaded update right now
  function settle() {
    stopCountdown();
    if (status.state !== 'ready') return;
    if (!isAuto() && !wanted) return set({ state: 'ready' });
    if (isBusy()) return set({ state: 'ready', waiting: true });
    if (wanted) return install();
    let left = countdown;
    set({ state: 'ready', left });
    timer = setInterval(() => {
      if (!isAuto() || isBusy()) return settle();
      left -= 1;
      if (left > 0) return set({ state: 'ready', left });
      stopCountdown();
      install();
    }, 1000);
  }
  async function download() {
    if (downloading || !pending || status.state === 'ready') return;
    downloading = true;
    set({ state: 'downloading', percent: 0 });
    try {
      await updater.downloadUpdate();
      status = { ...status, state: 'ready' };
    } catch (e) {
      wanted = false;
      set({ state: 'failed', error: String((e && e.message) || e).slice(0, 200) });
    } finally {
      downloading = false;
    }
    settle();
  }
  async function check() {
    if (downloading || status.state === 'ready') return;
    triedAt = Date.now();
    await updater.checkForUpdates();
    checkedAt = Date.now();
  }

  updater.autoDownload = false;
  updater.autoInstallOnAppQuit = isAuto();
  updater.on('update-available', (i) => {
    pending = i.version;
    if (status.state !== 'failed') set({ state: 'available' });
    if (isAuto()) setImmediate(download);
  });
  updater.on('update-not-available', () => {
    pending = '';
    set({ state: 'latest' });
  });
  updater.on('download-progress', (p) => {
    if (downloading) set({ state: 'downloading', percent: Math.round(p.percent || 0) });
  });
  updater.on('error', () => {}); // handled where the call was made (without a listener it would crash the app)

  return {
    status: () => status,
    check: () => check().then(() => true, () => false),
    // the player came back to the window: look again, but not more often than every 5 minutes
    checkIfOld: () => (triedAt && Date.now() - triedAt > FRESH_MS ? check().catch(() => {}) : undefined),
    // true = this is the newest version (or it cannot be checked)
    async ensureLatest() {
      if (!pending && Date.now() - checkedAt > FRESH_MS) {
        let t;
        await Promise.race([check().catch(() => {}), new Promise((r) => { t = setTimeout(r, checkTimeout); })]);
        clearTimeout(t);
      }
      return !pending;
    },
    // the button in the update bar
    update() {
      if (!pending) return false;
      wanted = true;
      if (status.state === 'ready') settle();
      else download();
      return true;
    },
    // the setting was switched, or the game / a recording ended
    refresh() {
      updater.autoInstallOnAppQuit = isAuto();
      if (status.state === 'ready') settle();
      else if (isAuto() && pending) download();
    },
  };
}
module.exports = { createUpdates };
