import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Logo } from './App.jsx';
import { ThemeToggle, Waking } from './ui.jsx';
import { call, fetchCatalog, store, useServerAwake } from './net.js';
import { GUIDE_BOOKMARKS_KEY } from './config.js';

const COUNTS = [5, 10, 15, 20, 30];
const SECONDS = [10, 20, 30, 45, 60];
const DEFAULTS = { topics: [], count: 10, seconds: 30, showOnPhones: true, autoAdvance: false, includeExam: true, hosts: 'both' };

export default function HostSetup() {
  const nav = useNavigate();
  const awake = useServerAwake();
  const [catalog, setCatalog] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState({});
  const [s, setS] = useState(() => ({ ...DEFAULTS, ...(store.get('bb:setup') || {}) }));
  const running = store.get('bb:host');

  useEffect(() => {
    if (awake !== 'ready') return;
    fetchCatalog()
      .then((c) => {
        setCatalog(c);
        // Drop remembered topics that no longer exist.
        const ids = new Set(c.courses.flatMap((x) => x.topics.map((t) => t.id)));
        setS((v) => ({ ...v, topics: v.topics.filter((t) => ids.has(t)) }));
      })
      .catch((e) => setError(e.message));
  }, [awake]);

  useEffect(() => store.set('bb:setup', s), [s]);

  const allTopics = useMemo(() => (catalog ? catalog.courses.flatMap((c) => c.topics.map((t) => ({ ...t, course: c.id }))) : []), [catalog]);
  const chosen = new Set(s.topics);
  const pool = allTopics.filter((t) => chosen.has(t.id)).reduce((n, t) => n + t.practice + (s.includeExam ? t.exam : 0), 0);
  const hasExam = allTopics.some((t) => chosen.has(t.id) && t.exam > 0);

  // Topics bookmarked in the study guide (same site, so the same browser storage).
  const bookmarked = useMemo(() => {
    const b = store.get(GUIDE_BOOKMARKS_KEY);
    if (!Array.isArray(b)) return [];
    const ids = new Set(allTopics.map((t) => t.id));
    return [...new Set(b.map((x) => x?.topicId).filter((id) => ids.has(id)))];
  }, [allTopics]);

  const toggleTopic = (id) => setS((v) => ({ ...v, topics: chosen.has(id) ? v.topics.filter((t) => t !== id) : [...v.topics, id] }));
  const setCourse = (course, on) =>
    setS((v) => {
      const ids = course.topics.map((t) => t.id);
      const rest = v.topics.filter((t) => !ids.includes(t));
      return { ...v, topics: on ? [...rest, ...ids] : rest };
    });

  async function create() {
    setBusy(true);
    setError('');
    try {
      const res = await call('host:create', s);
      if (res.error) throw new Error(res.error);
      store.set('bb:host', { pin: res.pin, hostToken: res.hostToken });
      nav('/host/live');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="setup">
      <header className="topbar">
        <Logo small />
        <ThemeToggle />
      </header>
      <div className="setup-head">
        <h1>Host a game</h1>
        <p className="lede">Pick the topics, then put the lobby on the projector.</p>
      </div>

      {running && (
        <div className="resume-bar glass">
          <span>You have a game open (PIN {running.pin}).</span>
          <button className="button secondary small" onClick={() => nav('/host/live')}>Back to it</button>
        </div>
      )}

      <Waking status={awake} />
      {error && <p className="error" role="alert">{error}</p>}

      {catalog && (
        <div className="setup-grid">
          <section className="setup-courses" aria-label="Topics">
            <div className="row-between">
              <h2>Topics</h2>
              <div className="chip-row">
                {bookmarked.length > 0 && (
                  <button className="chip nm-sm" onClick={() => setS((v) => ({ ...v, topics: bookmarked }))}>
                    My bookmarked topics ({bookmarked.length})
                  </button>
                )}
                {s.topics.length > 0 && (
                  <button className="chip nm-sm" onClick={() => setS((v) => ({ ...v, topics: [] }))}>Clear</button>
                )}
              </div>
            </div>
            {catalog.courses.map((c) => {
              const n = c.topics.filter((t) => chosen.has(t.id)).length;
              const all = n === c.topics.length;
              const qs = c.topics.reduce((x, t) => x + t.practice + t.exam, 0);
              return (
                <div key={c.id} className={`course-card nm ${n ? 'on' : ''}`} data-course={c.id}>
                  <div className="course-row">
                    <label className="check big">
                      <input
                        type="checkbox"
                        checked={all}
                        ref={(el) => el && (el.indeterminate = n > 0 && !all)}
                        onChange={() => setCourse(c, !all)}
                      />
                      <span className="course-dot" aria-hidden="true" />
                      <span>
                        <b>{c.title}</b>
                        <small>
                          {c.topics.length} topics · {qs} questions{c.noExam ? ' · no exam' : ''}
                        </small>
                      </span>
                    </label>
                    <button className="link-btn" aria-expanded={!!open[c.id]} onClick={() => setOpen((o) => ({ ...o, [c.id]: !o[c.id] }))}>
                      {n > 0 && !all ? `${n} of ${c.topics.length}` : open[c.id] ? 'Hide topics' : 'Choose topics'}
                    </button>
                  </div>
                  {open[c.id] && (
                    <ul className="topic-list">
                      {c.topics.map((t) => (
                        <li key={t.id}>
                          <label className="check">
                            <input type="checkbox" checked={chosen.has(t.id)} onChange={() => toggleTopic(t.id)} />
                            <span>
                              {t.title} <small>({t.practice + t.exam})</small>
                            </span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </section>

          <aside className="setup-side glass">
            <h2>Game</h2>
            <fieldset>
              <legend>Questions</legend>
              <div className="seg">
                {COUNTS.map((n) => (
                  <button key={n} className={s.count === n ? 'on' : ''} aria-pressed={s.count === n} onClick={() => setS({ ...s, count: n })}>{n}</button>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend>Seconds per question</legend>
              <div className="seg">
                {SECONDS.map((n) => (
                  <button key={n} className={s.seconds === n ? 'on' : ''} aria-pressed={s.seconds === n} onClick={() => setS({ ...s, seconds: n })}>{n}</button>
                ))}
              </div>
            </fieldset>
            <label className="switch">
              <input type="checkbox" checked={s.showOnPhones} onChange={(e) => setS({ ...s, showOnPhones: e.target.checked })} />
              <span className="knob" aria-hidden="true" />
              <span>
                <b>Show questions on phones</b>
                <small>On: questions and answers on every phone (good for anyone joining remotely). Off: phones show only the four shapes, so eyes stay on the big screen.</small>
              </span>
            </label>
            <label className="switch">
              <input type="checkbox" checked={s.autoAdvance} onChange={(e) => setS({ ...s, autoAdvance: e.target.checked })} />
              <span className="knob" aria-hidden="true" />
              <span>
                <b>Auto-advance</b>
                <small>Moves past the answer and the standings by itself after a few seconds.</small>
              </span>
            </label>
            {hasExam && (
              <label className="switch">
                <input type="checkbox" checked={s.includeExam} onChange={(e) => setS({ ...s, includeExam: e.target.checked })} />
                <span className="knob" aria-hidden="true" />
                <span>
                  <b>Include exam-practice questions</b>
                  <small>Adds the harder, exam-style single-answer questions where a course has them.</small>
                </span>
              </label>
            )}
            <fieldset>
              <legend>Hosts</legend>
              <div className="seg">
                {[
                  ['both', 'Both'],
                  ['seraph', 'Seraph'],
                  ['demon', 'Demon'],
                  ['off', 'Off'],
                ].map(([v, l]) => (
                  <button key={v} className={s.hosts === v ? 'on' : ''} aria-pressed={s.hosts === v} onClick={() => setS({ ...s, hosts: v })}>{l}</button>
                ))}
              </div>
            </fieldset>
            <p className="pool">
              {s.topics.length === 0
                ? 'Pick at least one topic.'
                : pool < s.count
                  ? `Only ${pool} questions in these topics, so the game will have ${pool}.`
                  : `${pool} questions to draw from.`}
            </p>
            <button className="button wide" disabled={busy || s.topics.length === 0} onClick={create}>
              {busy ? 'Creating…' : 'Create game'}
            </button>
          </aside>
        </div>
      )}
    </main>
  );
}
