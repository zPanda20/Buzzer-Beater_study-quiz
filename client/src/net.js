import { io } from 'socket.io-client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { SERVER_URL } from './config.js';

let socket = null;
export function getSocket() {
  if (!socket) {
    socket = io(SERVER_URL, { transports: ['websocket', 'polling'], reconnectionDelayMax: 4000 });
  }
  return socket;
}

// Emit with an acknowledgement, as a promise. Rejects if the server does not answer in time.
export function call(event, data, timeoutMs = 8000) {
  const s = getSocket();
  return new Promise((resolve, reject) => {
    s.timeout(timeoutMs).emit(event, data, (err, res) => (err ? reject(new Error('The game server did not answer.')) : resolve(res || {})));
  });
}

// Connection status for the little banner.
const listeners = new Set();
let connected = false;
function subscribe(l) {
  const s = getSocket();
  const on = () => {
    connected = true;
    listeners.forEach((x) => x());
  };
  const off = () => {
    connected = false;
    listeners.forEach((x) => x());
  };
  if (listeners.size === 0) {
    s.on('connect', on);
    s.on('disconnect', off);
    connected = s.connected;
  }
  listeners.add(l);
  return () => listeners.delete(l);
}
export const useConnected = () => useSyncExternalStore(subscribe, () => connected);

// The free Render server sleeps after 15 quiet minutes and takes up to a minute to wake.
// Poke /health until it answers, so the screen can say what is happening.
export function useServerAwake() {
  const [status, setStatus] = useState('checking'); // checking | waking | ready | down
  useEffect(() => {
    let stop = false;
    const started = Date.now();
    const slow = setTimeout(() => !stop && setStatus((s) => (s === 'checking' ? 'waking' : s)), 2500);
    (async function poll() {
      while (!stop) {
        try {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 10000);
          const r = await fetch(`${SERVER_URL}/health`, { signal: ctrl.signal, cache: 'no-store' });
          clearTimeout(t);
          if (r.ok) {
            if (!stop) setStatus('ready');
            return;
          }
        } catch {
          // still asleep
        }
        if (Date.now() - started > 120000) {
          if (!stop) setStatus('down');
          return;
        }
        if (!stop) setStatus('waking');
        await new Promise((r) => setTimeout(r, 2500));
      }
    })();
    return () => {
      stop = true;
      clearTimeout(slow);
    };
  }, []);
  return status;
}

// The latest view the server sent this screen.
export function useGameState() {
  const [state, setState] = useState(null);
  useEffect(() => {
    const s = getSocket();
    const onState = (v) => setState({ ...v, receivedAt: performance.now() });
    s.on('state', onState);
    return () => s.off('state', onState);
  }, []);
  return [state, setState];
}

// Milliseconds left in the current phase, ticking locally from the last server update.
export function useCountdown(state) {
  const [now, setNow] = useState(performance.now());
  const active = state?.remainingMs != null;
  useEffect(() => {
    if (!active) return undefined;
    const id = setInterval(() => setNow(performance.now()), 100);
    return () => clearInterval(id);
  }, [active, state?.receivedAt]);
  if (!active) return null;
  return Math.max(0, state.remainingMs - (now - state.receivedAt));
}

export async function fetchCatalog() {
  const r = await fetch(`${SERVER_URL}/api/catalog`, { cache: 'no-store' });
  if (!r.ok) throw new Error('Could not load the question bank.');
  return r.json();
}

// Small localStorage helpers that never throw.
export const store = {
  get(key) {
    try {
      return JSON.parse(localStorage.getItem(key) || 'null');
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      if (value == null) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // storage blocked
    }
  },
};
