import { Routes, Route, Link, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { APP_NAME, GUIDE_URL } from './config.js';
import { Aurora, ThemeToggle } from './ui.jsx';
import { Gem } from './gems.jsx';
import HostSetup from './HostSetup.jsx';
import HostLive from './HostLive.jsx';
import Player from './Player.jsx';

export default function App() {
  return (
    <>
      <Aurora />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/host" element={<HostSetup />} />
        <Route path="/host/live" element={<HostLive />} />
        <Route path="/play" element={<Player />} />
        <Route path="/play/:pin" element={<Player />} />
        <Route path="*" element={<Home />} />
      </Routes>
    </>
  );
}

export function Logo({ small }) {
  return (
    <Link to="/" className={`logo ${small ? 'small' : ''}`} aria-label={`${APP_NAME} home`}>
      <span className="logo-shapes" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={`ls t${i}`}><Gem i={i} size={small ? 13 : 18} /></span>
        ))}
      </span>
      <span className="serif">{APP_NAME}</span>
    </Link>
  );
}

function Home() {
  const nav = useNavigate();
  const [pin, setPin] = useState('');
  const go = (e) => {
    e.preventDefault();
    const p = pin.replace(/\D/g, '');
    if (p.length === 6) nav(`/play/${p}`);
  };
  return (
    <main className="home">
      <header className="topbar">
        <Logo small />
        <ThemeToggle />
      </header>
      <section className="home-hero">
        <h1>
          <span className="sr-only">{APP_NAME}: </span>Live class quizzes from the study guide
        </h1>
        <p className="lede">Everyone answers on their phone. Faster right answers score more. Standings after every question.</p>
      </section>
      <form className="join-card glass" onSubmit={go}>
        <label htmlFor="pin" className="h3">Join a game</label>
        <input
          id="pin"
          className="pin-input nm-inset"
          inputMode="numeric"
          autoComplete="off"
          placeholder="Game PIN"
          maxLength={7}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/[^\d ]/g, ''))}
        />
        <button className="button" type="submit" disabled={pin.replace(/\D/g, '').length !== 6}>
          Enter
        </button>
      </form>
      <div className="home-host">
        <Link to="/host" className="button secondary">Host a game</Link>
        <a href={GUIDE_URL} className="quiet-link">Open the study guide</a>
      </div>
    </main>
  );
}
