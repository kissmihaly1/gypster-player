export const TRACK_COUNT = 192;

export function cardNumber(value) {
  const text = String(value).trim();
  if (!/^\d{1,3}$/.test(text)) return null;
  const number = Number(text);
  return number >= 1 && number <= TRACK_COUNT ? number : null;
}

export function parseCardQR(value) {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'shortcuts:' || url.hostname !== 'run-shortcut' || url.pathname || url.hash) return null;
    if (url.searchParams.get('name') !== 'Gypster' || url.searchParams.get('input') !== 'text') return null;
    if (url.searchParams.getAll('name').length !== 1 || url.searchParams.getAll('input').length !== 1 || url.searchParams.getAll('text').length !== 1) return null;
    return cardNumber(url.searchParams.get('text'));
  } catch {
    return null;
  }
}

const audioTypes = {
  m4a: 'audio/mp4', mp3: 'audio/mpeg', aac: 'audio/aac', wav: 'audio/wav',
  flac: 'audio/flac', ogg: 'audio/ogg', opus: 'audio/ogg',
};

export function identifyFile(file) {
  const match = /^(\d{1,3})(?:[ ._–-].*)?\.(m4a|mp3|aac|wav|flac|ogg|opus)$/i.exec(file.name.trim());
  if (!match || !file.size) return null;
  const id = cardNumber(match[1]);
  return id === null ? null : { id, type: audioTypes[match[2].toLowerCase()] };
}
