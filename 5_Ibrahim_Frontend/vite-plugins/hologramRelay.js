/**
 * Hologram relay — tiny Vite plugin (dev server + `vite preview`).
 *
 * The tablet is a different device, so it cannot read the main browser tab's
 * state directly. This plugin keeps the LATEST hologram state in memory and
 * pushes it to every connected hologram display with Server-Sent Events.
 * It does not run any model and does not replace the FastAPI backend: it only
 * forwards what the main page already shows (result from the API or mock API).
 *
 *   POST /__hologram/state   main page publishes { expression, ageLabel, ... }
 *   GET  /__hologram/state   latest state (polling fallback)
 *   GET  /__hologram/events  SSE stream of state updates (hologram page)
 *   GET  /__hologram/info    LAN IPv4 addresses, port, connected displays
 *
 * Display → controller channel (the tablet reports back to the PC):
 *   POST /__hologram/display         { type: 'hello' | 'speech-start' | 'speech-end' | 'speech-error', ... }
 *   GET  /__hologram/display-events  SSE stream of those events (main page)
 *   GET  /__hologram/audio/<id>      speech audio made by a server TTS (never sent inside JSON)
 *
 * Hologram Studio → display (remote calibration from the PC app):
 *   POST /__hologram/control  { settings: {...} }  → pushed to every display as SSE `event: control`
 *   The tablet answers with a display event { type: 'settings', settings } → kept in /info.tabletSettings
 */
import os from 'node:os';
import { audioStore } from './audioStore.js';

const MAX_BODY = 16 * 1024;
const VIRTUAL_ADAPTER = /(vethernet|virtualbox|vmware|hyper-v|wsl|docker|vbox|loopback|tailscale|zerotier|hamachi|bluetooth)/i;

function lanAddresses() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) {
      const v4 = a.family === 'IPv4' || a.family === 4;
      if (!v4 || a.internal || a.address.startsWith('169.254.')) continue;
      const privateRange = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address);
      out.push({ address: a.address, interface: name, likelyWifiOrLan: privateRange && !VIRTUAL_ADAPTER.test(name) });
    }
  }
  // Real Wi-Fi/Ethernet adapters first, 192.168.* before others.
  return out.sort((a, b) => Number(b.likelyWifiOrLan) - Number(a.likelyWifiOrLan) || Number(b.address.startsWith('192.168.')) - Number(a.address.startsWith('192.168.')));
}

export default function hologramRelay() {
  let state = null;
  const clients = new Set();
  const controllers = new Set();
  let lastDisplay = null; // latest 'hello' from a display (audio unlocked, voices…)
  let control = null; // latest Studio command { seq, settings }
  let controlSeq = 0;
  let tabletSettings = null; // settings the tablet reported last

  const sendControl = (res) => res.write(`event: control\ndata: ${JSON.stringify(control)}\n\n`);

  const broadcast = () => {
    const msg = `data: ${JSON.stringify(state)}\n\n`;
    for (const res of clients) res.write(msg);
  };

  const sendJson = (res, code, body) => {
    res.statusCode = code;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(body));
  };

  function middleware(req, res, next) {
    const path = (req.url || '').split('?')[0];
    if (!path.startsWith('/__hologram/')) return next();

    if (path === '/__hologram/state' && req.method === 'POST') {
      let body = '';
      let tooBig = false;
      req.on('data', (chunk) => {
        body += chunk;
        if (body.length > MAX_BODY) tooBig = true;
      });
      req.on('end', () => {
        if (tooBig) return sendJson(res, 413, { error: 'payload too large' });
        try {
          const parsed = JSON.parse(body || '{}');
          if (!parsed || typeof parsed !== 'object') throw new Error('not an object');
          state = { ...parsed, relayedAt: Date.now() };
          broadcast();
          res.statusCode = 204;
          res.end();
        } catch {
          sendJson(res, 400, { error: 'invalid JSON' });
        }
      });
      return undefined;
    }

    if (path === '/__hologram/state' && req.method === 'GET') return sendJson(res, 200, state);

    if (path === '/__hologram/control' && req.method === 'POST') {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        try {
          const parsed = JSON.parse(body || '{}');
          if (!parsed || typeof parsed.settings !== 'object' || body.length > 4096) throw new Error('bad control');
          controlSeq += 1;
          control = { seq: controlSeq, settings: parsed.settings, sentAt: Date.now() };
          for (const c of clients) sendControl(c);
          sendJson(res, 200, { seq: controlSeq, displays: clients.size });
        } catch {
          sendJson(res, 400, { error: 'invalid control' });
        }
      });
      return undefined;
    }

    if (path === '/__hologram/display' && req.method === 'POST') {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        try {
          const evt = JSON.parse(body || '{}');
          if (!evt || typeof evt.type !== 'string' || body.length > 4096) throw new Error('bad event');
          const out = { ...evt, receivedAt: Date.now() };
          if (evt.type === 'hello') lastDisplay = out;
          if (evt.type === 'settings' && evt.settings && typeof evt.settings === 'object') tabletSettings = { ...evt.settings, reportedAt: out.receivedAt };
          const msg = `data: ${JSON.stringify(out)}\n\n`;
          for (const c of controllers) c.write(msg);
          res.statusCode = 204;
          res.end();
        } catch {
          sendJson(res, 400, { error: 'invalid event' });
        }
      });
      return undefined;
    }

    if (path === '/__hologram/display-events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.write('retry: 1500\n\n');
      if (lastDisplay) res.write(`data: ${JSON.stringify({ ...lastDisplay, replay: true })}\n\n`);
      controllers.add(res);
      const ping = setInterval(() => res.write(': ping\n\n'), 15000);
      req.on('close', () => {
        clearInterval(ping);
        controllers.delete(res);
      });
      return undefined;
    }

    if (path.startsWith('/__hologram/audio/') && req.method === 'GET') {
      const item = audioStore.get(path.slice('/__hologram/audio/'.length));
      if (!item) return sendJson(res, 404, { error: 'audio expired or not found' });
      res.statusCode = 200;
      res.setHeader('Content-Type', item.mime);
      res.setHeader('Content-Length', item.buffer.length);
      res.setHeader('Cache-Control', 'no-store');
      res.end(item.buffer);
      return undefined;
    }

    if (path === '/__hologram/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.write('retry: 1500\n\n');
      if (state) res.write(`data: ${JSON.stringify(state)}\n\n`);
      if (control) sendControl(res);
      clients.add(res);
      const ping = setInterval(() => res.write(': ping\n\n'), 15000);
      req.on('close', () => {
        clearInterval(ping);
        clients.delete(res);
      });
      return undefined;
    }

    if (path === '/__hologram/info') {
      return sendJson(res, 200, {
        port: req.socket.localPort,
        addresses: lanAddresses(),
        displays: clients.size,
        lastDisplay,
        tabletSettings,
        // Lets the page and START.bat recognise an outdated server still running.
        features: ['state', 'display-events', 'audio', 'assistant', 'control'],
      });
    }

    return sendJson(res, 404, { error: 'unknown hologram endpoint' });
  }

  return {
    name: 'hologram-relay',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}
