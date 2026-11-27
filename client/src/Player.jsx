import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Logo } from './App.jsx';
import { ConnectionBanner, Flame, Move, Text, ThemeToggle, TimerRing, Waking, ordinal } from './ui.jsx';
import { Gem, GEM_NAMES } from './gems.jsx';
import { call, getSocket, store, useCountdown, useGameState, useServerAwake } from './net.js';
import { GUIDE_URL } from './config.js';

const KEY = 'bb:player';
const buzz = (p) => {
  try {
    navigator.vibrate?.(p);
  } catch {
    // not supported
  }
};

export default function Player() {
  const { pin: pinParam } = useParams();
  const nav = useNavigate();
  const awake = useServerAwake();
  const [state, setState] = useGameState();
  const [step, setStep] = useState('start'); // start | pin | name | live | ended
  const [pin, setPin] = useState(pinParam || '');
  const [name, setName] = useState(() => store.get('bb:lastName') || '');
  const [error, setError] = useState('');
  const [ended, setEnded] = useState('');
  const [busy, setBusy] = useState(false);
  const stepRef = useRef(step);
  stepRef.current = step;
  const stateRef = useRef(state);
  stateRef.current = state;

  // On load: rejoin a game this phone was already in, otherwise go to the PIN or nickname step.
  useEffect(() => {
    if (awake !== 'ready') return undefined;
    const s = getSocket();
    let cancelled = false;

    const resume = async () => {
      const sess = store.get(KEY);
      if (!sess || (pinParam && sess.pin !== pinParam)) return false;
      try {
        const r = await call('player:resume', { pin: sess.pin, token: sess.token });
        if (r.error) {
          store.set(KEY, null);
          if (r.error !== 'gone') {
            setEnded(r.error);
            setStep('ended');
            return true;
          }
          return false;
        }
        if (!cancelled) setStep('live');
        return true;
      } catch {
        return false;
      }
    };

    const startUp = async () => {
      if (await resume()) return;
      if (cancelled) return;
      if (pinParam) await checkPin(pinParam);
      else setStep('pin');
    };

    const onConnect = () => {
      // After a dropped connection, quietly rejoin.
      if (stepRef.current === 'live') resume();
    };
    const onKicked = () => {
      store.set(KEY, null);
      setEnded('The host removed you from this game.');
      setStep('ended');
    };
    const onClosed = () => {
      store.set(KEY, null);
      if (stateRef.current?.phase === 'podium') return; // keep the results on screen
      setEnded('The host closed the game.');
      setStep('ended');
    };

    if (s.connected) startUp();
    else s.once('connect', startUp);
    s.on('connect', onConnect);
    s.on('kicked', onKicked);
    s.on('closed', onClosed);
    return () => {
      cancelled = true;
      s.off('connect', startUp);
      s.off('connect', onConnect);
      s.off('kicked', onKicked);
      s.off('closed', onClosed);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [awake, pinParam]);

  async function checkPin(p) {
    setError('');
    setBusy(true);
    try {
      const r = await call('player:check', { pin: p });
      if (r.error) {
        setError(r.error);
        setStep('pin');
      } else {
        setPin(r.pin);
        setStep('name');
      }
    } catch (e) {
      setError(e.message);
      setStep('pin');
    } finally {
      setBusy(false);
    }
  }

  async function join(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const r = await call('player:join', { pin, name });
      if (r.error) throw new Error(r.error);
      store.set(KEY, { pin: r.pin, token: r.token });
      store.set('bb:lastName', r.name);
      setStep('live');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function leave() {
    getSocket().emit('player:leave');
    store.set(KEY, null);
    setState(null);
    nav('/');
  }

  const live = step === 'live' && state?.role === 'player';

  return (
    <main className={`player ${live ? `phase-${state.phase}` : ''}`}>
      <ConnectionBanner />
      <header className="topbar player-top">
        {live ? (
          <>
            <span className="me">
              <b>{state.me.name}</b>
              <Flame streak={state.me.streak} size={20} />
            </span>
            <span className="score-pill nm-sm">{state.me.score.toLocaleString()}</span>
          </>
        ) : (
          <>
            <Logo small />
            <ThemeToggle />
          </>
        )}
      </header>

      {awake !== 'ready' && <Waking status={awake} />}

      {step === 'pin' && (
        <form
          className="join-card glass"
          onSubmit={(e) => {
            e.preventDefault();
            checkPin(pin.replace(/\D/g, ''));
          }}
        >
          <label htmlFor="pin" className="h3">Game PIN</label>
          <input id="pin" className="pin-input nm-inset" inputMode="numeric" autoComplete="off" maxLength={7} value={pin} onChange={(e) => setPin(e.target.value.replace(/[^\d ]/g, ''))} autoFocus />
          {error && <p className="error" role="alert">{error}</p>}
          <button className="button" disabled={busy || pin.replace(/\D/g, '').length !== 6}>Enter</button>
        </form>
      )}

      {step === 'name' && (
        <form className="join-card glass" onSubmit={join}>
          <p className="muted">Game {pin}</p>
          <label htmlFor="nick" className="h3">Your nickname</label>
          <input id="nick" className="pin-input name nm-inset" maxLength={16} autoComplete="nickname" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          {error && <p className="error" role="alert">{error}</p>}
          <button className="button" disabled={busy || !name.trim()}>Join</button>
          <p className="muted small-print">It shows on the big screen, so keep it friendly.</p>
        </form>
      )}

      {step === 'ended' && (
        <div className="glass notice">
          <h2>{ended}</h2>
          <button className="button" onClick={() => nav('/')}>OK</button>
        </div>
      )}

      {step === 'live' && !live && <Waking status="checking" />}
      {live && <Live state={state} leave={leave} />}
    </main>
  );
}

function Live({ state, leave }) {
  const ph = state.phase;
  if (ph === 'lobby') {
    return (
      <section className="p-center">
        <h1>You’re in!</h1>
        <p className="lede">Look for <b>{state.me.name}</b> on the big screen.</p>
        <p className="muted">
          {state.playerCount} {state.playerCount === 1 ? 'player' : 'players'} · {state.settings.count} questions · {state.settings.courses.join(', ')}
        </p>
        <button className="link-btn" onClick={leave}>Leave game</button>
      </section>
    );
  }
  if (ph === 'ready') {
    return (
      <section className="p-center">
        <p className="kicker">
          Question {state.question.number} of {state.question.total} · {state.question.courseShort}
        </p>
        {state.question.q ? (
          <h2 className="p-q">
            <Text>{state.question.q}</Text>
          </h2>
        ) : (
          <h1>Get ready…</h1>
        )}
        <div className="read-bar nm-inset" aria-hidden="true">
          <span style={{ animationDuration: `${state.remainingMs || 5000}ms` }} key={state.receivedAt} />
        </div>
      </section>
    );
  }
  if (ph === 'question') return <Answer state={state} />;
  if (ph === 'reveal') return <Result state={state} />;
  if (ph === 'standings') {
    const s = state.standing;
    return (
      <section className="p-center">
        <p className="kicker">After question {state.question.number}</p>
        <h1 className="rank-big">{ordinal(state.me.rank)}</h1>
        <p className="lede">
          {state.me.score.toLocaleString()} points <Move n={s.move} />
        </p>
        <p className="muted">{s.ahead ? `${s.ahead.gap.toLocaleString()} behind ${s.ahead.name}` : state.me.of > 1 ? 'You’re in the lead!' : 'Playing solo'}</p>
      </section>
    );
  }
  if (ph === 'podium') return <Final state={state} />;
  return null;
}

function Answer({ state }) {
  const ms = useCountdown(state);
  const [mine, setMine] = useState(null);
  const q = state.question;
  const chosen = state.locked?.choice ?? mine;
  useEffect(() => setMine(null), [q.number]);

  if (state.late) {
    return (
      <section className="p-center">
        <h2>You joined mid-question.</h2>
        <p className="muted">You’re in from the next one.</p>
      </section>
    );
  }
  if (chosen != null) {
    return (
      <section className="p-center locked">
        <div className={`locked-shape t${chosen}`}>
          <Gem i={chosen} size={84} />
        </div>
        <h2>Answer locked in</h2>
        <p className="muted">Waiting for everyone else…</p>
      </section>
    );
  }
  const pickAnswer = (i) => {
    setMine(i);
    buzz(20);
    call('player:answer', { choice: i }).catch(() => setMine(null));
  };
  return (
    <section className={`p-answer ${q.options ? 'with-text' : 'shapes-only'}`}>
      <div className="p-answer-head">
        {q.q ? (
          <p className="p-q-small">
            <Text>{q.q}</Text>
          </p>
        ) : (
          <p className="kicker">Question {q.number} of {q.total}</p>
        )}
        <TimerRing ms={ms} total={state.settings.seconds * 1000} size={54} />
      </div>
      <ul className="tiles p-tiles">
        {[0, 1, 2, 3].map((i) => (
          <li key={i}>
            <button className={`tile t${i}`} onClick={() => pickAnswer(i)} aria-label={q.options ? `${GEM_NAMES[i]}: ${q.options[i]}` : GEM_NAMES[i]}>
              <span className="seat"><Gem i={i} size={q.options ? 30 : 72} /></span>
              {q.options && (
                <span className="tile-text">
                  <Text>{q.options[i]}</Text>
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Result({ state }) {
  const r = state.result;
  useEffect(() => buzz(r.correct ? [30, 40, 30] : 120), [r.correct, state.question.number]);
  return (
    <section className={`p-center result ${r.correct ? 'good' : 'bad'}`}>
      <div className="result-badge">{r.correct ? '✓' : '✕'}</div>
      <h1>{r.correct ? 'Correct!' : r.choice == null ? 'Time’s up' : 'Not this time'}</h1>
      {r.correct ? (
        <p className="lede">
          +{r.points.toLocaleString()}
          {r.bonus > 0 && <span className="bonus"> (incl. +{r.bonus} streak bonus)</span>}
        </p>
      ) : (
        <p className="lede">
          The answer was{' '}
          <span className={`inline-shape t${r.answer}`}>
            <Gem i={r.answer} size={22} />
          </span>
          {r.answerText ? (
            <>
              {' '}
              <b>
                <Text>{r.answerText}</Text>
              </b>
            </>
          ) : (
            ` ${GEM_NAMES[r.answer]}`
          )}
        </p>
      )}
      {state.me.streak >= 2 && (
        <p className="streak-line">
          <Flame streak={state.me.streak} size={28} /> {state.me.streak} in a row
        </p>
      )}
      <p className="muted">You’re {ordinal(state.me.rank)} of {state.me.of}</p>
    </section>
  );
}

function aiPrompt(item) {
  const letters = ['A', 'B', 'C', 'D'];
  const opts = item.options.map((o, i) => `${letters[i]}) ${o}`).join('\n');
  const mine = item.choice == null ? 'I ran out of time' : `${letters[item.choice]}) ${item.options[item.choice]}`;
  return `I'm studying ${item.courseShort}: ${item.topicTitle}. Explain this multiple-choice question simply, why the correct answer is right, and why my answer is wrong.\n\nQuestion: ${item.q}\n${opts}\n\nMy answer: ${mine}\nCorrect answer: ${letters[item.answer]}) ${item.options[item.answer]}`;
}

function Final({ state }) {
  const f = state.final;
  const medal = f.rank <= 3 ? ['gold', 'silver', 'bronze'][f.rank - 1] : '';
  return (
    <section className="p-final">
      <div className="p-center">
        <p className="kicker">Final result</p>
        <div className={`final-rank ${medal}`}>{ordinal(f.rank)}</div>
        <p className="lede">{f.score.toLocaleString()} points</p>
        <p className="muted">
          {f.correct} of {f.total} right{f.bestStreak >= 2 ? ` · best streak ${f.bestStreak}` : ''}
        </p>
      </div>

      {state.review.length === 0 ? (
        <div className="glass notice small">
          <h3>A perfect game!</h3>
          <p className="muted">Every answer right.</p>
        </div>
      ) : (
        <div className="review">
          <h2>Worth another look</h2>
          {state.review.map((it) => (
            <article key={it.number} className="review-card glass">
              <p className="kicker">
                Question {it.number} · {it.courseShort} · {it.topicTitle}
              </p>
              <h3>
                <Text>{it.q}</Text>
              </h3>
              <ul className="review-opts">
                {it.options.map((o, i) => (
                  <li key={i} className={i === it.answer ? 'right' : i === it.choice ? 'mine' : ''}>
                    <Gem i={i} size={16} />
                    <span>
                      <Text>{o}</Text>
                    </span>
                    {i === it.answer && <small>Correct</small>}
                    {i === it.choice && <small>Your answer</small>}
                  </li>
                ))}
              </ul>
              {it.choice == null && <p className="muted">You ran out of time on this one.</p>}
              {it.explanation && (
                <p className="explain-text">
                  <Text>{it.explanation}</Text>
                </p>
              )}
              <div className="review-actions">
                <a className="button secondary small" href={`${GUIDE_URL}#/topic/${it.topic}`} target="_blank" rel="noreferrer">
                  Review in the study guide
                </a>
                <a className="button secondary small" href={`https://chatgpt.com/?q=${encodeURIComponent(aiPrompt(it))}`} target="_blank" rel="noreferrer">
                  Ask ChatGPT
                </a>
                <a className="button secondary small" href={`https://www.perplexity.ai/search?q=${encodeURIComponent(aiPrompt(it))}`} target="_blank" rel="noreferrer">
                  Ask Perplexity
                </a>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
