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

