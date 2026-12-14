/**
 * System status for the app shell (sidebar "System status" box, badges, System page):
 *  - backend: FastAPI /health (status + which ensemble members loaded)
 *  - relay:   hologram relay /__hologram/info (tablet displays, LAN addresses, tablet settings)
 */
import { useEffect, useState } from 'react';
import { config } from '../services/config.js';
import { fetchHologramInfo } from '../services/hologramSync.js';

export function useSystemStatus() {
  const [backend, setBackend] = useState({ state: config.useMockApi ? 'mock' : 'checking', health: null });
  const [relay, setRelay] = useState({ ok: null, info: null });

  useEffect(() => {
    if (config.useMockApi) return undefined;
    let alive = true;
    const run = async () => {
      try {
        const res = await fetch(`${config.apiBaseUrl}/health`, { cache: 'no-store' });
        const health = res.ok ? await res.json() : null;
        if (!alive) return;
        if (health?.status === 'ok') setBackend({ state: 'online', health });
        else if (health) setBackend({ state: 'loading', health });
        else setBackend({ state: 'offline', health: null });
      } catch {
        if (alive) setBackend({ state: 'offline', health: null });
      }
    };
    run();
    const id = setInterval(run, 10000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  useEffect(() => {
    let alive = true;
    const run = () =>
      fetchHologramInfo()
        .then((info) => alive && setRelay({ ok: true, info }))
        .catch(() => alive && setRelay({ ok: false, info: null }));
    run();
    const id = setInterval(run, 2500);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  return { backend, relay, displays: relay.info?.displays || 0 };
}
