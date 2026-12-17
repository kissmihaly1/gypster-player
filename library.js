let opening;

function database() {
  if (!opening) {
    opening = new Promise((resolve, reject) => {
      const request = indexedDB.open('gypster-offline-audio', 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('audio', { keyPath: 'id' });
        request.result.createObjectStore('sizes', { keyPath: 'id' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('Audio storage is busy. Close other Gypster windows and try again.'));
    }).catch(error => { opening = undefined; throw error; });
  }
  return opening;
}

async function read(store, method, ...args) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const request = db.transaction(store).objectStore(store)[method](...args);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function summary() {
  const scores = await read('sizes', 'getAll');
  return { count: scores.length, bytes: scores.reduce((sum, item) => sum + item.bytes, 0) };
}

export async function loadTrack(id) {
  return (await read('audio', 'get', id))?.blob;
}

export async function saveTrack(id, blob) {
  const db = await database();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(['audio', 'sizes'], 'readwrite');
    tx.objectStore('audio').put({ id, blob });
    tx.objectStore('sizes').put({ id, bytes: blob.size });
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error);
    tx.onerror = () => reject(tx.error);
  });
}
