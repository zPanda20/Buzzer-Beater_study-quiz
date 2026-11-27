// Simulated game: one host, N bot players answering at random speeds.
import { io } from 'socket.io-client';
const URL = process.env.SERVER || 'http://localhost:3001';
const N = Number(process.argv[2] || 6);
const cat = await (await fetch(URL + '/api/catalog')).json();
const topics = cat.courses.find((c) => c.id === 'strategy').topics.map((t) => t.id);
const emit = (s, ev, data) => new Promise((r) => s.emit(ev, data, r));
const host = io(URL, { transports: ['websocket'] });
const phases = [];
host.on('state', (v) => { const k = v.phase + (v.question ? v.question.number : ''); if (phases.at(-1)?.k !== k) { phases.push({ k, v }); console.log('HOST', k, v.reveal ? `answer=${v.reveal.answer} counts=${v.reveal.counts} pct=${v.reveal.correctPct}` : '', v.leaderboard ? v.leaderboard.map((x) => `${x.rank}.${x.name}:${x.score}(${x.move >= 0 ? '+' : ''}${x.move})`).join(' ') : ''); } });
const { pin, error } = await emit(host, 'host:create', { topics, count: 5, seconds: 10, showOnPhones: true });
if (error) throw new Error(error);
console.log('PIN', pin);
const bots = [];
for (let i = 0; i < N; i++) {
  const s = io(URL, { transports: ['websocket'] });
  const bot = { s, name: 'Bot' + i, last: null };
  s.on('state', (v) => {
    bot.last = v;
    if (v.phase === 'question' && !v.locked && !bot.pending) {
      bot.pending = true;
      setTimeout(async () => { const a = await emit(s, 'player:answer', { choice: Math.floor(Math.random() * 4) }); if (v.question.number===2) console.log(bot.name, 'answer ack', a, bot.last.phase); bot.pending = false; }, 300 + Math.random() * 3000);
    }
  });
  const r = await emit(s, 'player:join', { pin, name: bot.name });
  if (r.error) throw new Error(r.error);
  bot.token = r.token; bot.id = r.playerId;
  bots.push(bot);
}
// duplicate name should fail
const dup = io(URL, { transports: ['websocket'] });
console.log('dup join:', (await emit(dup, 'player:join', { pin, name: 'bot0' })).error);
await emit(host, 'host:action', { type: 'start' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// host presses Next whenever on reveal/standings
let did = false;
host.on('state', async (v) => {
  if (v.phase === 'standings' && v.question.number === 1 && !did) { did = true;
    const b = bots[4]; b.s.disconnect(); await wait(300); const s2 = io(URL, { transports: ['websocket'] }); s2.on('state', (x) => { b.last = x; }); console.log('resume:', await emit(s2, 'player:resume', { pin, token: b.token }));
    const k = bots[3]; let kicked = false; k.s.on('kicked', () => { kicked = true; }); await emit(host, 'host:action', { type: 'kick', playerId: k.id }); await wait(200); console.log('kicked event:', kicked); bots.splice(3, 1); }
  if (v.phase === 'reveal' || v.phase === 'standings') { await wait(400); emit(host, 'host:action', { type: 'next', at: v.at }); } });
while (!bots.every((b) => b.last?.phase === 'podium')) await wait(200);
const b = bots[0].last;
console.log('BOT0 final', b.final, 'review', b.review.length);
console.log('HOST podium', phases.at(-1).v.ranking.map((r) => `${r.rank}.${r.name}:${r.score}`).join(' '));
console.log('hardest', phases.at(-1).v.hardest.map((h) => h.pct + '%'));
process.exit(0);
