// dropbox.js — Importación automática: lo que dejes en una carpeta de tu Dropbox se añade solo a Onda.
// Usa OAuth con PKCE sin servidor: Onda nunca ve tu contraseña y el permiso se guarda solo en este dispositivo.
import * as DB from './db.js';

const AUTHORIZE = 'https://www.dropbox.com/oauth2/authorize';
const TOKEN = 'https://api.dropboxapi.com/oauth2/token';
const RPC = 'https://api.dropboxapi.com/2/';
const CONTENT = 'https://content.dropboxapi.com/2/';
const KEY = 'dropbox';
const PENDING = 'dropbox-pending';

export class DropboxError extends Error {
  constructor(message, code = 'error', summary = '') {
    super(message);
    this.code = code;
    this.summary = summary;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b64url = (bytes) => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
// Las cabeceras HTTP solo admiten ASCII: Dropbox pide escapar el resto como \uXXXX.
const headerSafe = (s) => s.replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

export function normFolder(f) {
  let p = String(f ?? '').trim().replace(/\\/g, '/').replace(/\/{2,}/g, '/');
  if (!p || p === '/') return '';
  if (!p.startsWith('/')) p = `/${p}`;
  return p.replace(/\/+$/, '');
}

let token = null;
let tokenExp = 0;

export const getConfig = async () => (await DB.get('kv', KEY).catch(() => null)) || null;
const saveConfig = (cfg) => DB.put('kv', cfg, KEY);

// Prepara el enlace de autorización. Reutiliza el verificador pendiente mientras se use,
// por si el móvil recarga la app mientras el usuario está en la web de Dropbox.
export async function prepareAuth(appKey) {
  let pending = await DB.get('kv', PENDING).catch(() => null);
  if (!pending || Date.now() - pending.at > 2 * 60 * 60 * 1000) {
    pending = { verifier: b64url(crypto.getRandomValues(new Uint8Array(48))), appKey: '' };
  }
  pending.at = Date.now();
  if (appKey !== undefined && appKey !== null && String(appKey).trim()) pending.appKey = String(appKey).trim();
  await DB.put('kv', pending, PENDING);
  if (!pending.appKey) return { appKey: '', url: '' };
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pending.verifier));
  const params = new URLSearchParams({
    client_id: pending.appKey,
    response_type: 'code',
    token_access_type: 'offline',
    code_challenge: b64url(new Uint8Array(digest)),
    code_challenge_method: 'S256',
  });
  return { appKey: pending.appKey, url: `${AUTHORIZE}?${params}` };
}

export async function finishAuth(code, folder) {
  const pending = await DB.get('kv', PENDING).catch(() => null);
  if (!pending || !pending.appKey) throw new DropboxError('Pega la App key y pulsa «Autorizar en Dropbox» antes de conectar', 'no-pending');
  let res;
  try {
    res = await fetch(TOKEN, {
      method: 'POST',
      body: new URLSearchParams({ code: String(code).trim(), grant_type: 'authorization_code', code_verifier: pending.verifier, client_id: pending.appKey }),
    });
  } catch {
    throw new DropboxError('No hay conexión con Dropbox. Inténtalo otra vez', 'network');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.refresh_token) {
    const d = `${data.error || ''} ${data.error_description || ''}`;
    let msg = 'Dropbox no ha aceptado la conexión. Revisa la App key y vuelve a autorizar';
    if (/code|grant/i.test(d)) msg = 'El código no vale o ya se usó. Pulsa «Autorizar en Dropbox» otra vez y copia el código nuevo';
    if (/client|app.?key/i.test(d)) msg = 'La App key no es correcta. Cópiala de la pestaña Settings de tu app de Dropbox';
    throw new DropboxError(msg, 'auth');
  }
  token = data.access_token;
  tokenExp = Date.now() + ((data.expires_in || 14400) - 120) * 1000;
  const cfg = {
    appKey: pending.appKey,
    refreshToken: data.refresh_token,
    folder: normFolder(folder ?? '/Onda'),
    deleteAfter: false,
    imported: [],
    lastSync: 0,
    connectedAt: Date.now(),
  };
  try {
    await ensureFolder(cfg);
  } catch (e) {
    token = null; // se conserva el verificador para poder autorizar otra vez con el mismo enlace
    throw e;
  }
  await saveConfig(cfg);
  await DB.del('kv', PENDING).catch(() => {});
  return cfg;
}

async function accessToken(cfg) {
  if (token && Date.now() < tokenExp) return token;
  let res;
  try {
    res = await fetch(TOKEN, {
      method: 'POST',
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: cfg.refreshToken, client_id: cfg.appKey }),
    });
  } catch {
    throw new DropboxError('No hay conexión con Dropbox', 'network');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    if (res.status === 400 || res.status === 401) throw new DropboxError('Dropbox ha retirado el permiso de Onda. Vuelve a conectarlo en Ajustes', 'revoked');
    throw new DropboxError('Dropbox no responde ahora mismo', 'network');
  }
  token = data.access_token;
  tokenExp = Date.now() + ((data.expires_in || 14400) - 120) * 1000;
  return token;
}

async function call(cfg, endpoint, body, { content = false, attempt = 0 } = {}) {
  const t = await accessToken(cfg);
  const retry = async (ms) => { await sleep(ms); return call(cfg, endpoint, body, { content, attempt: attempt + 1 }); };
  let res;
  try {
    res = content
      ? await fetch(CONTENT + endpoint, { method: 'POST', headers: { Authorization: `Bearer ${t}`, 'Dropbox-API-Arg': headerSafe(JSON.stringify(body)) } })
      : await fetch(RPC + endpoint, { method: 'POST', headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    // Los fallos sueltos de red (o de CORS) suelen arreglarse reintentando.
    if (attempt < 2) return retry(900 * (attempt + 1));
    throw new DropboxError('No hay conexión con Dropbox', 'network');
  }
  if (res.status === 401) {
    const data = await res.json().catch(() => ({}));
    if (data?.error?.['.tag'] === 'missing_scope') {
      throw new DropboxError('A tu app de Dropbox le faltan permisos: marca files.content.read y files.content.write en Permissions y vuelve a conectar', 'missing_scope');
    }
    if (attempt < 1) { token = null; return retry(0); }
    throw new DropboxError('Dropbox ha retirado el permiso de Onda. Vuelve a conectarlo en Ajustes', 'revoked');
  }
  if (res.status === 429 && attempt < 3) return retry((Number(res.headers.get('Retry-After')) || 2) * 1000);
  if (res.status >= 500 && attempt < 2) return retry(1500 * (attempt + 1));
  if (content) {
    if (!res.ok) throw new DropboxError('No se ha podido descargar un archivo de Dropbox', 'download', String(res.status));
    return res.blob();
  }
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : {}; } catch { data = { error_summary: text }; }
  if (!res.ok) throw new DropboxError(data?.error_summary || `Dropbox respondió ${res.status}`, 'api', data?.error_summary || '');
  return data;
}

async function ensureFolder(cfg) {
  if (!cfg.folder) return;
  try {
    await call(cfg, 'files/create_folder_v2', { path: cfg.folder, autorename: false });
  } catch (e) {
    if (!/conflict/.test(e.summary || '')) throw e;
  }
}

async function listAudio(cfg, isAudioName) {
  let data;
  try {
    data = await call(cfg, 'files/list_folder', { path: cfg.folder, recursive: true, include_deleted: false, limit: 2000 });
  } catch (e) {
    if (/not_found/.test(e.summary || '')) { await ensureFolder(cfg); return []; }
    throw e;
  }
  const out = [...(data.entries || [])];
  while (data.has_more) {
    data = await call(cfg, 'files/list_folder/continue', { cursor: data.cursor });
    out.push(...(data.entries || []));
  }
  return out.filter((e) => e['.tag'] === 'file' && isAudioName(e.name));
}

let running = null;
export const isSyncing = () => !!running;

// Descarga e importa las canciones nuevas, una a una, para no llenar la memoria del móvil.
export function sync(opts) {
  if (!running) running = runSync(opts).finally(() => { running = null; });
  return running;
}

async function runSync({ isAudioName, isKnown, importFile, onProgress }) {
  const cfg = await getConfig();
  if (!cfg) return { connected: false, added: 0, duplicates: 0, failed: 0, total: 0 };
  const entries = await listAudio(cfg, isAudioName);
  const present = new Set(entries.map((e) => e.id));
  // Se recuerda lo ya importado (aunque lo borres de Onda no vuelve a entrar), y se olvida lo que ya no está en Dropbox.
  const done = new Set((cfg.imported || []).filter((id) => present.has(id)));
  const fresh = entries
    .filter((e) => !done.has(e.id))
    .sort((a, b) => String(a.server_modified || '').localeCompare(String(b.server_modified || '')));
  const result = { connected: true, added: 0, duplicates: 0, failed: 0, total: fresh.length, full: false };
  for (let i = 0; i < fresh.length; i++) {
    const e = fresh[i];
    try {
      if (isKnown?.(e.name, e.size)) {
        // Ya está en Onda (mismo nombre y tamaño): no se gastan datos descargándola otra vez.
        result.duplicates++;
      } else {
        onProgress?.(i + 1, fresh.length, e);
        const blob = await call(cfg, 'files/download', { path: e.id }, { content: true });
        const file = new File([blob], e.name, { lastModified: Date.parse(e.client_modified) || Date.now() });
        const r = await importFile(file);
        if (r === 'added') result.added++; else result.duplicates++;
      }
      done.add(e.id);
      if (cfg.deleteAfter) {
        await call(cfg, 'files/delete_v2', { path: e.id }).then(() => done.delete(e.id)).catch(() => {});
      }
    } catch (err) {
      if (err.code === 'revoked' || err.code === 'missing_scope') throw err;
      if (err.name === 'QuotaExceededError' || /quota/i.test(err.message || '')) { result.full = true; break; }
      result.failed++;
    } finally {
      cfg.imported = [...done];
      await saveConfig(cfg).catch(() => {});
    }
  }
  cfg.imported = [...done];
  cfg.lastSync = Date.now();
  await saveConfig(cfg);
  return result;
}

export async function setOptions(patch) {
  const cfg = await getConfig();
  if (!cfg) return null;
  Object.assign(cfg, patch);
  if ('folder' in patch) { cfg.folder = normFolder(patch.folder); cfg.imported = []; }
  await saveConfig(cfg);
  return cfg;
}

export async function disconnect() {
  const cfg = await getConfig();
  if (cfg) {
    try {
      const t = await accessToken(cfg);
      await fetch(`${RPC}auth/token/revoke`, { method: 'POST', headers: { Authorization: `Bearer ${t}` } });
    } catch { /* aunque falle, se borra el permiso de este dispositivo */ }
  }
  token = null;
  tokenExp = 0;
  await DB.del('kv', KEY).catch(() => {});
  await DB.del('kv', PENDING).catch(() => {});
}
