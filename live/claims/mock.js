// Static demo: answers the app's /api calls from data recorded from the real server.
// shortcut: uploads, profile edits and field edits are not re-analysed; a real backend is needed for that.
(() => {
  const realFetch = window.fetch.bind(window);
  const ready = realFetch('data.json').then((r) => r.json()).then((d) => {
    d.order = d.claims.map((c) => c.id);
    return d;
  });
  const json = (body, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const now = () => new Date().toISOString();
  const LABEL = { approved: 'Approved', docs: 'Documents requested', escalated: 'Escalated' };

  async function answer(method, path, query, body, d) {
    const claim = (id) => d.full[id];
    const note = (c, text) => { c.activity = [{ t: now(), text }, ...(c.activity || [])]; c.updated_at = now(); };
    let m;
    if (method === 'GET' && d['GET ' + path]) return json(d['GET ' + path]);
    if (method === 'GET' && path === '/api/claims') return json(d.order.map(claim));
    if (method === 'GET' && path === '/api/commercial/roi') {
      const r = structuredClone(d[(query.get('jurisdiction') || 'US').toUpperCase() === 'UK' ? 'roi_UK' : 'roi_US']);
      const clamp = (v, lo, hi, dflt) => Math.max(lo, Math.min(hi, Number(v ?? dflt)));
      const vol = Math.round(clamp(query.get('monthly_claims'), 10, 50000, 450));
      const rate = clamp(query.get('adjuster_hourly_rate'), 15, 500, 68);
      const mins = clamp(query.get('minutes_saved_per_claim'), 2, 180, 24);
      const hours = Math.round((vol * mins) / 6) / 10;
      const monthly = Math.round(hours * rate * 100) / 100;
      r.roi_model = {
        monthly_claims: vol, adjuster_hourly_rate: rate.toFixed(2), minutes_saved_per_claim: mins.toFixed(2),
        monthly_hours_saved: hours.toFixed(1), monthly_labor_savings: monthly.toFixed(2), annual_labor_savings: (monthly * 12).toFixed(2),
      };
      return json(r);
    }
    if ((m = path.match(/^\/api\/sample\/(.+)$/))) return d['sample_' + m[1]] ? json(d['sample_' + m[1]]) : json({ detail: 'Not found' }, 404);
    if ((m = path.match(/^\/api\/claims\/([^/]+)\/chunks$/))) return json(d.chunks[decodeURIComponent(m[1])] || []);
    if ((m = path.match(/^\/api\/claims\/([^/]+)\/decision$/))) {
      const c = claim(decodeURIComponent(m[1]));
      if (!c) return json({ detail: 'Claim not found' }, 404);
      if (method === 'POST') { c.decision = { type: body.type, note: body.note || '', t: now() }; note(c, `Decision: ${LABEL[body.type] || body.type}`); }
      else { c.decision = null; note(c, 'Claim reopened'); }
      return json(c);
    }
    if ((m = path.match(/^\/api\/claims\/([^/]+)(\/.*)?$/))) {
      const id = decodeURIComponent(m[1]);
      const c = claim(id);
      if (!c) return json({ detail: 'Claim not found' }, 404);
      if (method === 'DELETE') { delete d.full[id]; d.order = d.order.filter((x) => x !== id); return json({ deleted: true, id }); }
      if (method === 'PATCH') note(c, 'Edited in the online demo (not re-analysed)');
      return json(c);
    }
    if (method === 'POST' && path === '/api/sample-uk') {
      const c = structuredClone(d['POST /api/sample-uk']);
      d.full[c.id] = c;
      if (!d.order.includes(c.id)) d.order.unshift(c.id);
      return json(c);
    }
    if (method === 'POST' && path === '/api/analyze') {
      const c = structuredClone(d.full[d.order.find((id) => d.full[id].routing_lane && /Fast-Track/.test(d.full[id].routing_lane))] || d.full[d.order[0]]);
      c.id = 'demo-' + Date.now();
      c.source = 'demo';
      note(c, 'Online demo: uploads are not read here, so this shows a sample result');
      d.full[c.id] = c;
      d.order.unshift(c.id);
      return json(c);
    }
    if (method === 'POST' && path === '/api/profiles/presets/uk-coverholder') return json(d['POST /api/profiles/presets/uk-coverholder']);
    if (path.startsWith('/api/profiles')) return method === 'GET' ? json(d['GET /api/profiles']) : json({ detail: 'Profiles cannot be changed in the online demo' }, 400);
    if (method === 'POST' && path === '/api/assistant/query') return json(d.assistant);
    if (method === 'POST' && path === '/api/agent/stream')
      return new Response(d.stream, { headers: { 'Content-Type': 'text/event-stream' } });
    if (method === 'POST' && path === '/api/commercial/intake') return json({ ok: true, demo: true, message: 'Demo only: nothing was sent.' });
    if (path === '/api/claims/export.csv') return new Response('Export is available in the full app.\n', { headers: { 'Content-Type': 'text/csv' } });
    return json({ detail: 'Not available in the online demo' }, 404);
  }

  window.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url, location.href);
    const i = url.pathname.indexOf('/api/');
    if (i < 0) return realFetch(input, init);
    const method = (init.method || (typeof input === 'string' ? 'GET' : input.method) || 'GET').toUpperCase();
    let body = {};
    if (typeof init.body === 'string') { try { body = JSON.parse(init.body); } catch {} }
    return answer(method, url.pathname.slice(i), url.searchParams, body, await ready);
  };
})();
