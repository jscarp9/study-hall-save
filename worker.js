/* Study hall online backup.
   The app scrambles everything on the device first, so this server only ever holds data it cannot read.
   It keeps many versions and has no way to delete a backup. */
const ORIGIN = 'https://jscarp9.github.io', MAX_BACKUPS = 25, MAX_SIZE = 1900000;
const cors = { 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Max-Age': '86400', 'Cache-Control': 'no-store' };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

export default {
  async fetch(req, env) {
    const path = new URL(req.url).pathname;
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (path === '/' || path === '/ping') return json({ study: 1 });
    if (req.method !== 'POST') return json({ error: 'not found' }, 404);
    if (+req.headers.get('content-length') > MAX_SIZE + 1000) return json({ error: 'size' }, 413);
    let b; try { b = await req.json(); } catch { return json({ error: 'bad json' }, 400); }
    if (!/^[0-9a-f]{64}$/.test(String(b?.id))) return json({ error: 'bad id' }, 400);
    try { return json(...await env.SAVES.get(env.SAVES.idFromName('main')).handle(path, b)); } catch (e) { console.error(e); return json({ error: 'server' }, 500); }
  }
};

import { DurableObject } from 'cloudflare:workers';
export class Saves extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS saves (id TEXT, v INTEGER, at INTEGER, size INTEGER, data TEXT, PRIMARY KEY (id, v))');
  }
  rows(q, ...a) { return this.sql.exec(q, ...a).toArray(); }
  handle(path, b) {
    const top = this.rows('SELECT v FROM saves WHERE id = ? ORDER BY v DESC LIMIT 1', b.id)[0];
    if (path === '/latest') return [top ? this.rows('SELECT v, at, data FROM saves WHERE id = ? AND v = ?', b.id, top.v)[0] : { v: 0 }];
    if (path === '/get') { const r = this.rows('SELECT v, at, data FROM saves WHERE id = ? AND v = ?', b.id, +b.v || 0)[0]; return r ? [r] : [{ error: 'gone' }, 404]; }
    if (path === '/list') return [{ list: this.rows('SELECT v, at, size FROM saves WHERE id = ? ORDER BY v DESC LIMIT 200', b.id) }];
    if (path !== '/save') return [{ error: 'not found' }, 404];
    const data = String(b.data || ''), v = top ? top.v : 0;
    if (data.length < 20 || data.length > MAX_SIZE) return [{ error: 'size' }, 413];
    if ((+b.base || 0) !== v) return [{ error: 'newer', v }, 409];
    if (!top && this.rows('SELECT COUNT(DISTINCT id) AS n FROM saves')[0].n >= MAX_BACKUPS) return [{ error: 'full' }, 403];
    this.sql.exec('INSERT INTO saves (id, v, at, size, data) VALUES (?, ?, ?, ?, ?)', b.id, v + 1, Date.now(), data.length, data);
    /* keep the newest 40, then the last one of each day for 90 days, then the last one of each month */
    const seen = new Set(), now = Date.now(); let n = 0;
    for (const r of this.rows('SELECT v, at FROM saves WHERE id = ? ORDER BY v DESC', b.id)) {
      const iso = new Date(r.at).toISOString(), k = now - r.at < 90 * 864e5 ? iso.slice(0, 10) : iso.slice(0, 7);
      if (++n > 40 && seen.has(k)) this.sql.exec('DELETE FROM saves WHERE id = ? AND v = ?', b.id, r.v);
      seen.add(k);
    }
    return [{ ok: true, v: v + 1 }];
  }
}
