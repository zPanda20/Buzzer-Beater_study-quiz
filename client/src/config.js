export const APP_NAME = 'Buzzer Beater';

// The game server's address on Render. After creating the Render web service, put its URL here
// (or set the VITE_SERVER_URL repository variable, see the README). Adding ?server=... to the page
// address overrides it, which is handy for testing.
const RENDER_URL = 'https://buzzer-beater-server.onrender.com';

const fromQuery = new URLSearchParams(window.location.search).get('server');
const local = ['localhost', '127.0.0.1'].includes(window.location.hostname);

export const SERVER_URL = (fromQuery || import.meta.env.VITE_SERVER_URL || (local ? 'http://localhost:3001' : RENDER_URL)).replace(/\/$/, '');

// The study guide, for "review this topic" links after the game.
export const GUIDE_URL = 'https://zpanda20.github.io/Fall-Sports-Business-Studyguides/';

// The study guide's bookmarks live in this browser under the same origin (zpanda20.github.io).
export const GUIDE_BOOKMARKS_KEY = 'sbsg:bookmarks:v1';
export const THEME_KEY = 'sbsg:theme';
