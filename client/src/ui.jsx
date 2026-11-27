import { useEffect, useState } from 'react';
import { THEME_KEY } from './config.js';
import { useConnected } from './net.js';

export const Aurora = () => (
  <div className="aurora" aria-hidden="true">
    <div className="orb a" />
    <div className="orb b" />
    <div className="orb c" />
  </div>
);

// The four answer shapes, as in every game of this kind: triangle, diamond, circle, square.
export const SHAPE_NAMES = ['Triangle', 'Diamond', 'Circle', 'Square'];
export function Shape({ i, size = 28 }) {
  const p = { width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': true, className: 'shape' };
  if (i === 0) return <svg {...p}><path d="M12 3 22 20H2z" /></svg>;
  if (i === 1) return <svg {...p}><path d="M12 2 22 12 12 22 2 12z" /></svg>;
  if (i === 2) return <svg {...p}><circle cx="12" cy="12" r="10" /></svg>;
  return <svg {...p}><rect x="3" y="3" width="18" height="18" rx="2" /></svg>;
}

export function TimerRing({ ms, total, size = 120 }) {
  const secs = ms == null ? null : Math.ceil(ms / 1000);
  const frac = ms == null || !total ? 1 : Math.max(0, Math.min(1, ms / total));
  const r = 44;
  const c = 2 * Math.PI * r;
  return (
    <div className={`timer ${secs != null && secs <= 5 ? 'hurry' : ''}`} style={{ width: size, height: size }} role="timer" aria-label={secs != null ? `${secs} seconds left` : 'Time'}>
      <svg viewBox="0 0 100 100">
        <circle className="track" cx="50" cy="50" r={r} />
        <circle className="fill" cx="50" cy="50" r={r} strokeDasharray={c} strokeDashoffset={c * (1 - frac)} />
      </svg>
      <span>{secs ?? '·'}</span>
    </div>
  );
}

export function Flame({ streak, size = 26 }) {
  if (!streak || streak < 2) return null;
  const src = streak >= 5 ? 'inferno' : streak >= 3 ? 'big' : 'small';
  return (
    <span className="flame" title={`${streak} in a row`}>
      <img src={`./art/${src}.webp`} alt="" width={size} height={size} />
      <b>{streak}</b>
    </span>
  );
}

export function Move({ n }) {
  if (!n) return <span className="move same" aria-label="No change">–</span>;
  return n > 0 ? (
    <span className="move up" aria-label={`Up ${n}`}>▲{n}</span>
  ) : (
    <span className="move down" aria-label={`Down ${-n}`}>▼{-n}</span>
  );
}

export const ordinal = (n) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

export function ThemeToggle() {
  const [theme, setTheme] = useState(() => document.documentElement.getAttribute('data-theme') || 'light');
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);
  return (
    <button type="button" className="icon-btn nm-sm" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={theme === 'dark' ? 'Light mode' : 'Dark mode'} title={theme === 'dark' ? 'Light mode' : 'Dark mode'}>
      {theme === 'dark' ? (
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="12" cy="12" r="4.5" fill="currentColor" /><g stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></g></svg>
      ) : (
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" /></svg>
      )}
    </button>
  );
}

export function ConnectionBanner() {
  const connected = useConnected();
  const [show, setShow] = useState(false);
  // Only complain after a moment, so a quick blip does not flash a banner.
  useEffect(() => {
    if (connected) return setShow(false);
    const t = setTimeout(() => setShow(true), 1500);
    return () => clearTimeout(t);
  }, [connected]);
  if (!show) return null;
  return <div className="conn-banner glass" role="status">Reconnecting to the game…</div>;
}

export function Waking({ status }) {
  if (status === 'ready') return null;
  return (
    <div className="waking glass" role="status">
      {status === 'down' ? (
        <>
          <b>The game server is not answering.</b>
          <span>Try again in a minute. If it keeps happening, check the server on Render.</span>
        </>
      ) : status === 'waking' ? (
        <>
          <span className="spinner" aria-hidden="true" />
          <b>Waking up the game server…</b>
          <span>It naps after 15 quiet minutes and can take up to a minute to start.</span>
        </>
      ) : (
        <>
          <span className="spinner" aria-hidden="true" />
          <b>Connecting…</b>
        </>
      )}
    </div>
  );
}

// Very small formatter: the question bank is plain text, but allow **bold** just in case.
export function Text({ children }) {
  const s = String(children ?? '');
  const parts = s.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((p, i) => (p.startsWith('**') && p.endsWith('**') ? <strong key={i}>{p.slice(2, -2)}</strong> : p));
}
