import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import QRCode from 'qrcode';
import { Logo } from './App.jsx';
import { ConnectionBanner, Flame, Move, Text, ThemeToggle, TimerRing, Waking, ordinal } from './ui.jsx';
import { Gem } from './gems.jsx';
import { Mascot, moodFor } from './mascots.jsx';
import { call, getSocket, store, useCountdown, useGameState, useServerAwake } from './net.js';

const joinUrl = (pin) => `${window.location.origin}${window.location.pathname}#/play/${pin}`;
const spaced = (pin) => `${pin.slice(0, 3)} ${pin.slice(3)}`;

export default function HostLive() {
  const nav = useNavigate();
  const awake = useServerAwake();
  const [state, setState] = useGameState();
  const [problem, setProblem] = useState('');
  const session = useRef(store.get('bb:host'));

  // Attach to the game, and again after any reconnect.
  useEffect(() => {
    if (!session.current) return nav('/host', { replace: true });
    const s = getSocket();
    const resume = async () => {
      try {
        const r = await call('host:resume', session.current);
        if (r.error) {
          store.set('bb:host', null);
          setProblem('This game has ended or expired.');
        }
      } catch (e) {
        setProblem(e.message);
      }
    };
    if (s.connected) resume();
    s.on('connect', resume);
    const onClosed = () => {
      store.set('bb:host', null);
      setState(null);
      setProblem('This game is closed.');
    };
    s.on('closed', onClosed);
    return () => {
      s.off('connect', resume);
      s.off('closed', onClosed);
    };
  }, [nav, setState]);

  // The page colours follow the course of the question on screen.
  const course = state?.question?.course;
  useEffect(() => {
    const el = document.documentElement;
    if (course) el.setAttribute('data-skin', course);
    else el.removeAttribute('data-skin');
    return () => el.removeAttribute('data-skin');
  }, [course]);

  const act = useCallback(
    async (type, extra = {}) => {
      try {
        const r = await call('host:action', { type, at: state?.at, ...extra });
        if (r.error) setProblem(r.error);
        else setProblem('');
      } catch (e) {
        setProblem(e.message);
      }
    },
    [state?.at],
  );

  const canNext = state && ['ready', 'question', 'reveal', 'standings'].includes(state.phase);
  const nextLabel = !state
    ? ''
    : state.phase === 'ready'
      ? 'Show answers'
      : state.phase === 'question'
        ? 'End question'
        : state.phase === 'reveal'
          ? state.reveal?.last
            ? 'Final results'
            : 'Standings'
          : 'Next question';

  // Space, Enter or the right arrow = Next (works with a presentation clicker). F = full screen.
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.closest?.('input, textarea, select')) return;
      if ((e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight' || e.key === 'PageDown') && canNext) {
        e.preventDefault();
        act('next');
      } else if (e.key === 'f' || e.key === 'F') fullscreen();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [act, canNext]);

  if (problem && !state) {
    return (
      <main className="center-page">
        <div className="glass notice">
          <h2>{problem}</h2>
          <button className="button" onClick={() => nav('/host')}>Set up a new game</button>
        </div>
      </main>
    );
  }
  if (!state) {
    return (
      <main className="center-page">
        <Waking status={awake === 'ready' ? 'checking' : awake} />
      </main>
    );
  }

  const hosts = state.settings.hosts;
  const ph = state.phase;

  return (
    <main className={`host phase-${ph}`}>
      <ConnectionBanner />
      <header className="host-top">
        <Logo small />
        {ph !== 'lobby' && (
          <div className="host-pin">
            Join: <b>PIN {spaced(state.pin)}</b> <span className="muted">· {state.playerCount} playing</span>
          </div>
        )}
        <div className="host-tools">
          <ThemeToggle />
          <button className="icon-btn nm-sm" onClick={fullscreen} title="Full screen (F)" aria-label="Full screen">
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>
          </button>
        </div>
      </header>

      {problem && <p className="error floating" role="alert">{problem}</p>}

      {ph === 'lobby' && <Lobby state={state} act={act} hosts={hosts} />}
      {ph === 'ready' && <Ready state={state} hosts={hosts} />}
      {ph === 'question' && <Question state={state} />}
      {ph === 'reveal' && <Reveal state={state} hosts={hosts} />}
      {ph === 'standings' && <Standings state={state} hosts={hosts} />}
      {ph === 'podium' && <Podium state={state} hosts={hosts} act={act} nav={nav} />}

      {canNext && (
        <footer className="host-controls">
          <button className="button secondary small" onClick={() => confirm('End the game now and show the final results?') && act('end')}>
            End game
          </button>
          <button className="button next-btn" onClick={() => act('next')}>
            {nextLabel} <span aria-hidden="true">→</span>
          </button>
        </footer>
      )}
    </main>
  );
}

function fullscreen() {
  if (document.fullscreenElement) document.exitFullscreen?.();
  else document.documentElement.requestFullscreen?.().catch(() => {});
}

// ---------------------------------------------------------------- lobby
function Lobby({ state, act, hosts }) {
  const [qr, setQr] = useState('');
  const url = joinUrl(state.pin);
  useEffect(() => {
    QRCode.toDataURL(url, { margin: 1, width: 360, color: { dark: '#1b2034', light: '#ffffff' } }).then(setQr).catch(() => {});
  }, [url]);
  const shortUrl = `${window.location.host}${window.location.pathname}`.replace(/\/$/, '');
  const s = state.settings;
  return (
    <section className="lobby">
      <div className="lobby-join glass">
        <div className="lobby-pin">
          <p className="kicker">Join at <b>{shortUrl}</b> with Game PIN:</p>
          <p className="pin-big" aria-label={`Game PIN ${state.pin.split('').join(' ')}`}>{spaced(state.pin)}</p>
          <p className="chips">
            {s.courses.map((c) => (
              <span key={c} className="chip nm-sm">{c}</span>
            ))}
            <span className="chip nm-sm">{s.count} questions</span>
            <span className="chip nm-sm">{s.seconds}s each</span>
            {!s.showOnPhones && <span className="chip nm-sm">Questions on the big screen only</span>}
          </p>
        </div>
        {qr && <img className="qr" src={qr} alt="QR code to join the game" width="220" height="220" />}
      </div>

      <div className="lobby-players">
        <div className="row-between">
          <h2>
            {state.players.length} {state.players.length === 1 ? 'player' : 'players'}
          </h2>
          <div className="chip-row">
            <button className="chip nm-sm" onClick={() => act(state.locked ? 'unlock' : 'lock')} aria-pressed={state.locked}>
              {state.locked ? 'Locked: unlock' : 'Lock the game'}
            </button>
            <button className="button start-btn" disabled={state.players.length === 0} onClick={() => act('start')}>
              Start
            </button>
          </div>
        </div>
        {state.players.length === 0 ? (
          <p className="waiting muted">Waiting for players…</p>
        ) : (
          <ul className="player-chips">
            {state.players.map((p) => (
              <li key={p.id} className={`pchip glass ${p.connected ? '' : 'away'}`}>
                <span>{p.name}</span>
                <button className="kick" onClick={() => act('kick', { playerId: p.id })} aria-label={`Remove ${p.name}`} title={`Remove ${p.name}`}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Mascot hosts={hosts} mood="lobby" seed={state.pin.charCodeAt(5)} both />
    </section>
  );
}

// ---------------------------------------------------------------- question screens
function QHead({ q }) {
  return (
    <div className="qhead">
      <span className="chip course-chip" data-course={q.course}>{q.courseShort}</span>
      <span className="muted">{q.topicTitle}</span>
      <span className="qcount">Question {q.number} of {q.total}</span>
    </div>
  );
}

function Ready({ state, hosts }) {
  const ms = useCountdown(state);
  const q = state.question;
  return (
    <section className="stage ready-stage">
      <QHead q={q} />
      <h1 className="q-big">
        <Text>{q.q}</Text>
      </h1>
      <div className="read-bar nm-inset" aria-hidden="true">
        <span style={{ animationDuration: `${state.remainingMs || 5000}ms` }} key={state.receivedAt} />
      </div>
      <p className="muted center">Answers open in {ms != null ? Math.ceil(ms / 1000) : '…'}</p>
      <Mascot hosts={hosts} mood="ready" seed={q.number} side="left" />
    </section>
  );
}

function Question({ state }) {
  const ms = useCountdown(state);
  const q = state.question;
  const total = state.settings.seconds * 1000;
  return (
    <section className="stage">
      <QHead q={q} />
      <h1 className="q-big medium">
        <Text>{q.q}</Text>
      </h1>
      <div className="q-meta">
        <TimerRing ms={ms} total={total} />
        <div className="answered nm">
          <b>{state.answered}</b>
          <span>
            of {state.playerCount}
            <br />
            answered
          </span>
        </div>
      </div>
      <ul className="tiles host-tiles">
        {q.options.map((o, i) => (
          <li key={i} className={`tile t${i}`}>
            <span className="seat"><Gem i={i} size={40} /></span>
            <span className="tile-text">
              <Text>{o}</Text>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Reveal({ state, hosts }) {
  const q = state.question;
  const r = state.reveal;
  const max = Math.max(1, ...r.counts);
  return (
    <section className="stage reveal-stage">
      <QHead q={q} />
      <h1 className="q-big small">
        <Text>{q.q}</Text>
      </h1>
      <div className="reveal-grid">
        <div className="reveal-side">
          <ul className="tiles host-tiles compact">
            {q.options.map((o, i) => (
              <li key={i} className={`tile t${i} ${i === r.answer ? 'right' : 'dim'}`}>
                <span className="seat"><Gem i={i} size={28} /></span>
                <span className="tile-text">
                  <Text>{o}</Text>
                </span>
                {i === r.answer && <span className="tick big" aria-label="Correct answer">✓</span>}
              </li>
            ))}
          </ul>
          <div className="explain glass">
            <p>
              <b>{r.correctPct}% got it right.</b>
              {r.fastest && (
                <span className="fastest">
                  {' '}
                  Fastest: {r.fastest.name} ({r.fastest.seconds}s)
                </span>
              )}
            </p>
            {r.explanation && (
              <p className="muted">
                <Text>{r.explanation}</Text>
              </p>
            )}
          </div>
        </div>
        <div className="bars" aria-label="How the room answered">
          {r.counts.map((n, i) => (
            <div key={i} className={`bar-col t${i} ${i === r.answer ? 'right' : 'wrong'}`}>
              <span className="bar-n">{n}</span>
              <span className="bar" style={{ height: n ? `${12 + (88 * n) / max}%` : '3%' }} />
              <span className="bar-shape">
                <Gem i={i} size={30} />
                {i === r.answer && <span className="tick" aria-label="Correct">✓</span>}
              </span>
            </div>
          ))}
        </div>
      </div>
      <Mascot hosts={hosts} mood={moodFor(r.correctPct)} seed={q.number} side="left" />
    </section>
  );
}

function Standings({ state, hosts }) {
  const lb = state.leaderboard;
  const hot = [...lb].sort((a, b) => b.streak - a.streak)[0];
  const useStreak = hot && hot.streak >= 3 && state.question.number % 2 === 0;
  return (
    <section className="stage standings-stage">
      <h1 className="center">Standings</h1>
      <p className="muted center">After question {state.question.number} of {state.question.total}</p>
      <ol className="board">
        {lb.map((p, i) => (
          <li key={p.id} className={`board-row glass ${i === 0 ? 'lead' : ''}`} style={{ animationDelay: `${i * 90}ms` }}>
            <span className="rank">{p.rank}</span>
            <span className="name">
              {p.name}
              <Flame streak={p.streak} />
            </span>
            <span className="score">{p.score.toLocaleString()}</span>
            <Move n={p.move} />
          </li>
        ))}
      </ol>
      {state.playerCount > lb.length && <p className="muted center">and {state.playerCount - lb.length} more</p>}
      {lb[0] && (
        <Mascot
          hosts={hosts}
          mood={useStreak ? 'streak' : 'standings'}
          seed={state.question.number}
          vars={{ leader: lb[0].name, name: hot?.name, n: hot?.streak }}
          side="left"
        />
      )}
    </section>
  );
}

function Podium({ state, hosts, act, nav }) {
  const r = state.ranking;
  const [first, second, third] = [r[0], r[1], r[2]];
  const newGame = () => {
    act('close');
    store.set('bb:host', null);
    nav('/host');
  };
  return (
    <section className="stage podium-stage">
      <div className="confetti" aria-hidden="true">
        {Array.from({ length: 36 }, (_, i) => (
          <i key={i} style={{ '--x': `${(i * 37) % 100}%`, '--d': `${(i % 9) * 0.35}s`, '--c': i % 4 }} />
        ))}
      </div>
      <h1 className="center">Final results</h1>
      <div className="podium">
        {[second, first, third].map((p, i) =>
          p ? (
            <div key={p.id} className={`step step-${[2, 1, 3][i]}`}>
              <span className="pname">{p.name}</span>
              <span className="pscore">{p.score.toLocaleString()}</span>
              <div className="block glass">
                <span className="medal">{[2, 1, 3][i]}</span>
                <small>{p.correct} of {state.total} right</small>
              </div>
            </div>
          ) : (
            <div key={i} className={`step step-${[2, 1, 3][i]} empty`} />
          ),
        )}
      </div>
      <div className="podium-lists">
        <div className="glass list-card">
          <h3>Everyone</h3>
          <ol className="full-rank">
            {r.map((p) => (
              <li key={p.id}>
                <span className="rank">{ordinal(p.rank)}</span>
                <span className="name">{p.name}</span>
                <span className="muted">{p.correct}/{state.total}</span>
                <b>{p.score.toLocaleString()}</b>
              </li>
            ))}
          </ol>
        </div>
        <div className="glass list-card">
          <h3>Toughest questions</h3>
          <ol className="hardest">
            {state.hardest.map((h) => (
              <li key={h.number}>
                <span className="pct">{h.pct}%</span>
                <span>
                  <Text>{h.q}</Text>
                  <small className="muted">{h.topicTitle}</small>
                </span>
              </li>
            ))}
          </ol>
          <p className="muted small-print">Players can see their own missed questions, with explanations, on their phones.</p>
        </div>
      </div>
      <footer className="host-controls">
        <button className="button next-btn" onClick={newGame}>New game</button>
      </footer>
      {first && first.score > 0 && <Mascot hosts={hosts} mood="podium" seed={state.total} vars={{ winner: first.name }} side="left" />}
    </section>
  );
}

