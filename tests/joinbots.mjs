// Bots that join an existing PIN and answer (mostly right, so the game looks realistic).
import { io } from 'socket.io-client';
const [pin, n = 5] = process.argv.slice(2);
const names = ['Maria', 'Tomás', 'Aiko', 'Riccardo', 'Romane', 'Ana Laura', 'Jonas', 'Priya'];
for (let i = 0; i < Number(n); i++) {
  const s = io('http://localhost:3001', { transports: ['websocket'] });
  let pending = false;
  s.on('state', (v) => {
    if (v.phase === 'question' && !v.locked && !pending) {
      pending = true;
      setTimeout(() => { s.emit('player:answer', { choice: Math.floor(Math.random() * 4) }, () => { pending = false; }); }, 800 + Math.random() * 6000);
    }
  });
  s.emit('player:join', { pin, name: names[i] }, (r) => r.error && console.error(r.error));
}
setTimeout(() => process.exit(0), 10 * 60 * 1000);
