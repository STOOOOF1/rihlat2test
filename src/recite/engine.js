// Lazy-loaded recitation engine (Tilawa, lite model). Audio never leaves the device.
import { MODEL_REGISTRY } from '@tilawa/core';
import { createTilawa, loadWebModel, cacheStorage, prepareMicrophone } from '@tilawa/core/web';
import { Take, Challenge } from './judge.js';
import { listenToMicrophone } from './microphone.js';
export { prepareMicrophone, Challenge, Take };

/** base: folder URL holding model.onnx, ref.json and the WASM files. */
export async function createReciter(base, { signal, onProgress = () => {} } = {}) {
  base = new URL(base, location.href).href.replace(/\/?$/, '/');
  const tier = MODEL_REGISTRY.tiers.find((t) => t.tier === 'lite');
  const r = await fetch(base + 'ref.json', { signal });
  if (!r.ok) throw new Error('ref ' + r.status);
  const ref = await r.json();

  const key = `${tier.id}@${tier.version}/${tier.manifest.file}`;
  const store = cacheStorage('rihlat-recite');
  let bytes = await store.get(key).catch(() => null);
  if (!bytes || bytes.length !== tier.bytes || await sha256(bytes) !== tier.sha256) {
    bytes = await download(base + 'model.onnx', tier, signal, onProgress);
    await store.put(key, bytes).catch(() => {}); // a full disk must not block the child
  }
  if (signal?.aborted) throw signal.reason;
  onProgress(1);
  const model = await loadWebModel({
    tier: 'lite', registry: MODEL_REGISTRY, providers: ['wasm'], threads: 1, wasmPaths: base,
    storage: { get: async (k) => (k === key ? bytes : null), put: async () => {}, delete: async () => {}, keys: async () => [key] },
  });
  bytes = null;
  let tilawa;
  try {
    tilawa = await createTilawa({ reference: ref, model, signal });
  } catch (error) {
    await model.backend.release().catch(console.error);
    throw error;
  }
  const words = (s) => ref.ayahs.filter((a) => a.s === s).map((a) => a.w);
  return {
    words,
    counts: (s) => Object.fromEntries(words(s).map((w, i) => [i + 1, w.length])),
    info: tilawa.model,
    /** Session for a Take; events go to the take first, then to onEvent. */
    session(take, onEvent = () => {}) {
      const s = tilawa.startMemorization(
        { surah: take.surah, fromAyah: take.from, toAyah: take.to },
        { confirm: { after: 'delay', ms: 2500 }, countSelfCorrections: false });
      s.subscribe((e) => { take.push(e); onEvent(e); });
      return s;
    },
    listen: (s, o) => listenToMicrophone(s, base + 'mic-worklet.js', o),
    async dispose() { await tilawa.dispose(); await model.backend.release(); },
  };
}

async function download(url, tier, signal, onProgress) {
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error('model ' + r.status);
  const rd = r.body.getReader(), out = new Uint8Array(tier.bytes);
  let n = 0;
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    if (n + value.length > out.length) throw new Error('model too large');
    out.set(value, n); n += value.length; onProgress(n / out.length);
  }
  if (n !== out.length) throw new Error('model truncated');
  if (await sha256(out) !== tier.sha256) throw new Error('model checksum mismatch');
  return out;
}

async function sha256(bytes) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
}
