import { cardNumber, identifyFile, parseCardQR, TRACK_COUNT } from './core.js';
import { loadTrack, saveTrack, summary } from './library.js';
import { packedAudio, readOfflinePack } from './pack.js';

const $ = id => document.getElementById(id);
const player = $('audio');
const video = $('video');
const theme = document.querySelector('meta[name=theme-color]');
const screens = ['home', 'library', 'camera', 'number', 'playing'];
const frame = document.createElement('canvas');
const context = frame.getContext('2d', { willReadFrequently: true });
let screen = 'home';
let camera;
let paint;
let cameraRun = 0;
let playback = 0;
let audioURL;
let sawSound = false;

function show(next) {
  screen = next;
  for (const id of screens) $(id).hidden = id !== next;
  document.querySelector('.top').hidden = next === 'playing';
  $('open-library').hidden = next !== 'home';
  theme.content = next === 'playing' ? '#171618' : '#f6f3ee';
}

function notice(id, message) {
  $(id).textContent = message;
  $(id).hidden = !message;
}

function stopCamera() {
  cameraRun += 1;
  cancelAnimationFrame(paint);
  camera?.getTracks().forEach(track => track.stop());
  camera = undefined;
  video.srcObject = null;
}

function stopAudio() {
  playback += 1;
  player.pause();
  player.removeAttribute('src');
  player.load();
  if (audioURL) URL.revokeObjectURL(audioURL);
  audioURL = undefined;
  if ('mediaSession' in navigator) {
    try { navigator.mediaSession.playbackState = 'none'; } catch { /* Optional on older Safari. */ }
  }
}

function home(message = '') {
  stopCamera();
  stopAudio();
  show('home');
  notice('home-error', message);
}

function armAudio() {
  if (sawSound || player.getAttribute('src')) return;
  player.src = './silence.wav';
  player.play().then(() => { sawSound = true; }).catch(() => {});
}

async function tryAudio() {
  const run = playback;
  try {
    await player.play();
    if (run !== playback) return;
    if ('mediaSession' in navigator) {
      try { navigator.mediaSession.playbackState = 'playing'; } catch { /* Optional. */ }
    }
    $('play-retry').hidden = true;
  } catch (error) {
    if (run !== playback) return;
    if (error.name === 'NotAllowedError') $('play-retry').hidden = false;
    else home('This audio file could not be played. Try importing it as an AAC or MP3 file.');
  }
}

async function playCard(id) {
  stopCamera();
  stopAudio();
  const run = playback;
  $('play-retry').hidden = true;
  show('playing');
  let blob;
  try {
    blob = await loadTrack(id);
  } catch {
    if (run === playback) home('The audio library is unavailable. Reopen Gypster and try again.');
    return;
  }
  if (run !== playback) return;
  if (!blob) {
    home(`Audio for card ${id} is missing. Import its file in Audio library.`);
    return;
  }
  if ('mediaSession' in navigator && 'MediaMetadata' in window) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: 'Gypster' });
  }
  audioURL = URL.createObjectURL(blob);
  player.src = audioURL;
  await tryAudio();
}

async function scan() {
  armAudio();
  stopCamera();
  show('camera');
  $('scan-status').textContent = 'Starting camera…';
  if (!navigator.mediaDevices?.getUserMedia || typeof window.jsQR !== 'function') {
    $('scan-status').textContent = 'The camera is unavailable. Enter a card number to play.';
    return;
  }
  const run = cameraRun;
  let acquired;
  try {
    acquired = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' } } });
    if (run !== cameraRun) { acquired.getTracks().forEach(track => track.stop()); return; }
    camera = acquired;
    video.srcObject = camera;
    await video.play();
  } catch {
    if (run !== cameraRun) return;
    acquired?.getTracks().forEach(track => track.stop());
    camera = undefined;
    video.srcObject = null;
    $('scan-status').textContent = 'Camera access is unavailable. Allow it in your browser settings or enter a card number.';
    return;
  }
  if (run !== cameraRun) return;
  $('scan-status').textContent = 'Hold one code inside the outline.';
  let lastFrame = 0;
  function readFrame(now) {
    if (run !== cameraRun) return;
    if (now - lastFrame > 110 && video.readyState >= 2 && video.videoWidth && context) {
      lastFrame = now;
      const size = Math.floor(Math.min(video.videoWidth, video.videoHeight) * 0.72);
      if (frame.width !== 420 || frame.height !== 420) { frame.width = 420; frame.height = 420; }
      context.drawImage(video, (video.videoWidth - size) / 2, (video.videoHeight - size) / 2, size, size, 0, 0, 420, 420);
      const image = context.getImageData(0, 0, 420, 420);
      const result = window.jsQR(image.data, 420, 420, { inversionAttempts: 'dontInvert' });
      if (result) {
        const id = parseCardQR(result.data);
        if (id !== null) { void playCard(id); return; }
        $('scan-status').textContent = 'That QR is not a Gypster card.';
      }
    }
    paint = requestAnimationFrame(readFrame);
  }
  paint = requestAnimationFrame(readFrame);
}

async function scanPhoto(event) {
  const input = event.target;
  const file = input.files[0];
  if (!file) return;
  input.value = '';
  stopCamera();
  const run = cameraRun;
  const url = URL.createObjectURL(file);
  $('scan-status').textContent = 'Reading the photo…';
  try {
    const photo = new Image();
    photo.src = url;
    await photo.decode();
    if (run !== cameraRun || screen !== 'camera') return;
    const scale = Math.min(1, 1500 / Math.max(photo.naturalWidth, photo.naturalHeight));
    frame.width = Math.max(1, Math.round(photo.naturalWidth * scale));
    frame.height = Math.max(1, Math.round(photo.naturalHeight * scale));
    if (!context || typeof window.jsQR !== 'function') throw new Error('QR scanner unavailable');
    context.drawImage(photo, 0, 0, frame.width, frame.height);
    const image = context.getImageData(0, 0, frame.width, frame.height);
    const result = window.jsQR(image.data, frame.width, frame.height);
    const id = result ? parseCardQR(result.data) : null;
    if (id !== null) { await playCard(id); return; }
    $('scan-status').textContent = 'No Gypster card found. Try a closer photo or enter its card number.';
  } catch {
    if (run === cameraRun) $('scan-status').textContent = 'Could not read the photo. Try another or enter the card number.';
  } finally {
    URL.revokeObjectURL(url);
  }
}

function selectNumber() {
  stopCamera();
  show('number');
  $('card-number').focus();
}

async function refreshLibrary() {
  try {
    const { count, bytes } = await summary();
    $('library-count').textContent = `${count} of ${TRACK_COUNT}`;
    $('coverage').value = count;
    const unit = bytes > 0 && bytes < 1e6 ? 'KB' : 'MB';
    $('library-size').textContent = `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(bytes / (unit === 'KB' ? 1000 : 1e6))} ${unit} stored`;
    $('home-status').textContent = count ? `${count} of ${TRACK_COUNT} tracks ready offline` : 'Import audio in Audio library to get started.';
  } catch {
    $('home-status').textContent = 'Device audio storage is unavailable.';
    notice('library-error', 'Gypster could not open this device’s audio storage. Try opening the Home Screen app again.');
  }
}

function setImportBusy(busy) {
  for (const id of ['pack', 'import']) {
    $(id).disabled = busy;
    if (busy) $(`${id}-label`).setAttribute('aria-disabled', 'true');
    else $(`${id}-label`).removeAttribute('aria-disabled');
  }
}

async function importPack(event) {
  const input = event.target;
  const file = input.files[0];
  if (!file) return;
  notice('library-error', '');
  setImportBusy(true);
  let saved = 0;
  try {
    $('import-status').textContent = 'Checking the offline pack…';
    const tracks = await readOfflinePack(file);
    navigator.storage?.persist?.().catch(() => {});
    for (const track of tracks) {
      $('import-status').textContent = `Importing ${saved + 1} of ${tracks.length}…`;
      await saveTrack(track.id, await packedAudio(file, track));
      saved += 1;
    }
    $('import-status').textContent = `All ${saved} tracks are ready offline.`;
  } catch (error) {
    $('import-status').textContent = saved ? `${saved} tracks imported from this pack.` : '';
    if (error?.name === 'QuotaExceededError') {
      notice('library-error', 'Device storage is full. Free up space and import the pack again.');
    } else {
      notice('library-error', error?.message === 'Choose the complete Gypster offline ZIP from Files.' ? error.message : 'The pack could not be saved. Reopen Gypster and try importing it again.');
    }
  } finally {
    input.value = '';
    setImportBusy(false);
    await refreshLibrary();
  }
}

async function importFiles(event) {
  const input = event.target;
  const selected = Array.from(input.files);
  if (!selected.length) return;
  notice('library-error', '');
  setImportBusy(true);
  const seen = new Set();
  let imported = 0;
  let skipped = 0;
  let failed = 0;
  try {
    navigator.storage?.persist?.().catch(() => {});
    for (const [index, file] of selected.entries()) {
      $('import-status').textContent = `Importing ${index + 1} of ${selected.length}…`;
      const identified = identifyFile(file);
      if (!identified || seen.has(identified.id) || !player.canPlayType(identified.type)) { skipped += 1; continue; }
      try {
        await saveTrack(identified.id, file.slice(0, file.size, identified.type));
        seen.add(identified.id);
        imported += 1;
      } catch (error) {
        failed += 1;
        if (error?.name === 'QuotaExceededError') {
          notice('library-error', 'Device storage is full. Files imported so far are ready to play.');
          break;
        }
      }
    }
    $('import-status').textContent = `${imported} imported${skipped ? ` · ${skipped} skipped` : ''}${failed ? ` · ${failed} failed` : ''}.`;
    if (skipped) $('import-status').textContent += ' Check card numbers and audio formats.';
    await refreshLibrary();
  } finally {
    input.value = '';
    setImportBusy(false);
  }
}

$('scan').addEventListener('click', scan);
$('card-photo').addEventListener('change', scanPhoto);
$('open-library').addEventListener('click', () => { show('library'); void refreshLibrary(); });
$('open-number').addEventListener('click', selectNumber);
$('scan-number').addEventListener('click', selectNumber);
$('number-form').addEventListener('submit', event => {
  event.preventDefault();
  const id = cardNumber($('card-number').value);
  if (id !== null) { armAudio(); void playCard(id); }
});
$('import').addEventListener('change', importFiles);
$('pack').addEventListener('change', importPack);
$('stop').addEventListener('click', () => home());
$('play-retry').addEventListener('click', tryAudio);
player.addEventListener('ended', () => { if (screen === 'playing' && audioURL) home(); });
player.addEventListener('error', () => { if (screen === 'playing' && audioURL) home('This audio file could not be played. Try importing it as AAC or MP3.'); });
for (const button of document.querySelectorAll('[data-home]')) button.addEventListener('click', () => home());
document.addEventListener('visibilitychange', () => { if (document.hidden && screen === 'camera') home(); });
window.addEventListener('pagehide', stopCamera);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
void refreshLibrary();
