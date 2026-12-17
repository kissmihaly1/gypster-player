import { cardNumber, parseCardQR } from './core.js';

const $ = id => document.getElementById(id);
const player = $('audio');
const video = $('video');
const theme = document.querySelector('meta[name=theme-color]');
const screens = ['home', 'camera', 'number', 'playing'];
const frame = document.createElement('canvas');
const context = frame.getContext('2d', { willReadFrequently: true });
let screen = 'home';
let camera;
let paint;
let cameraRun = 0;
let playback = 0;
let sawSound = false;

function show(next) {
  screen = next;
  for (const id of screens) $(id).hidden = id !== next;
  document.querySelector('.top').hidden = next === 'playing';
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
    else home('Couldn’t load the song. Check your internet connection and try again.');
  }
}

async function playCard(id) {
  stopCamera();
  stopAudio();
  $('play-retry').hidden = true;
  show('playing');
  if ('mediaSession' in navigator && 'MediaMetadata' in window) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: 'Gypster' });
  }
  player.src = new URL(`./audio/${String(id).padStart(3, '0')}.m4a`, import.meta.url).href;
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

$('scan').addEventListener('click', scan);
$('card-photo').addEventListener('change', scanPhoto);
$('open-number').addEventListener('click', selectNumber);
$('scan-number').addEventListener('click', selectNumber);
$('number-form').addEventListener('submit', event => {
  event.preventDefault();
  const id = cardNumber($('card-number').value);
  if (id !== null) void playCard(id);
});
$('stop').addEventListener('click', () => home());
$('play-retry').addEventListener('click', tryAudio);
player.addEventListener('ended', () => { if (screen === 'playing' && player.getAttribute('src')) home(); });
player.addEventListener('error', () => { if (screen === 'playing' && player.getAttribute('src')) home('Couldn’t load the song. Check your internet connection and try again.'); });
for (const button of document.querySelectorAll('[data-home]')) button.addEventListener('click', () => home());
document.addEventListener('visibilitychange', () => { if (document.hidden && screen === 'camera') home(); });
window.addEventListener('pagehide', stopCamera);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
