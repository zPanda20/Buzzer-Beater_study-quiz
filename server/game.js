// Game rules and room state. No networking here: server.js wires these to Socket.IO.
//
// Phases:  lobby -> ready -> question -> reveal -> standings -> ready -> ... -> reveal -> podium
//   ready      the question is shown (reading time), answers not open yet
//   question   answers open, the timer runs; ends early when everyone has answered
//   reveal     correct answer, how the room answered, each player's result
//   standings  leaderboard between questions (skipped after the last question)
//   podium     final top 3, full ranking, each player's review of what they got wrong

import { randomInt, randomUUID } from 'node:crypto';

export const LIMITS = {
  maxPlayers: 100,
  nameMax: 16,
  counts: [5, 10, 15, 20, 30],
  seconds: [10, 20, 30, 45, 60],
};

const AUTO_REVEAL_MS = 7000;
const AUTO_STANDINGS_MS = 6000;

const shuffle = (list) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

// Reading time before answers open: longer questions get a little longer, 4 to 9 seconds.
const readMs = (q) => Math.round(Math.min(9, Math.max(4, 2.5 + q.q.length / 45)) * 1000);

// Kahoot-style points: a correct answer earns 500 to 1000 depending on speed,
// plus a streak bonus of 100 per consecutive correct answer after the first (max +500).
export function pointsFor(elapsedMs, durationMs, streakBefore) {
  const speed = Math.min(1, Math.max(0, elapsedMs / durationMs));
  const base = Math.round(1000 * (1 - speed / 2));
  const bonus = Math.min(500, 100 * streakBefore);
  return { base, bonus, total: base + bonus };
}

export function cleanName(raw) {
  return String(raw ?? '')
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, LIMITS.nameMax);
}

export class Room {
  constructor({ pin, bank, settings, onChange }) {
    this.pin = pin;
    this.hostToken = randomUUID();
    this.hostSocketId = null;
    this.bank = bank;
    this.onChange = onChange; // called whenever views need re-sending
    this.createdAt = Date.now();
    this.touch();

    this.settings = settings;
    this.questions = pickQuestions(bank, settings);
    this.players = new Map(); // id -> player
    this.banned = new Set(); // tokens of kicked players
    this.locked = false;

    this.phase = 'lobby';
    this.index = -1;
    this.phaseEndsAt = null;
    this.timer = null;
    this.prevRanks = new Map();
    this.ranks = new Map();
  }

  touch() {
    this.lastActivity = Date.now();
  }

  get current() {
    return this.questions[this.index] || null;
  }

  // ---------------------------------------------------------------- players
  join(rawName, socketId) {
    if (this.locked) return { error: 'This game is locked. Ask the host to unlock it.' };
    if (this.phase === 'podium') return { error: 'This game has finished.' };
    if (this.players.size >= LIMITS.maxPlayers) return { error: 'This game is full.' };
    const name = cleanName(rawName);
    if (!name) return { error: 'Pick a nickname first.' };
    const taken = [...this.players.values()].some((p) => p.name.toLowerCase() === name.toLowerCase());
    if (taken) return { error: 'Someone already has that nickname. Try another one.' };

    const p = {
      id: randomUUID().slice(0, 8),
      token: randomUUID(),
      name,
      socketId,
      connected: true,
      joinedAt: Date.now(),
      score: 0,
      streak: 0,
      bestStreak: 0,
      correct: 0,
      answers: [], // by question index: { choice, correct, points, ms }
    };
    this.players.set(p.id, p);
    this.rank();
    this.touch();
    this.onChange();
    return { player: p };
  }

  resume(token, socketId) {
    if (this.banned.has(token)) return { error: 'You were removed from this game by the host.' };
    const p = [...this.players.values()].find((x) => x.token === token);
    if (!p) return { error: 'gone' };
    p.socketId = socketId;
    p.connected = true;
    this.touch();
    this.onChange();
    return { player: p };
  }

  disconnect(socketId) {
    if (this.hostSocketId === socketId) this.hostSocketId = null;
    for (const p of this.players.values()) {
      if (p.socketId === socketId) p.connected = false;
    }
    this.onChange();
    this.maybeEndQuestionEarly();
  }

  kick(playerId) {
    const p = this.players.get(playerId);
    if (!p) return null;
    this.players.delete(playerId);
    this.banned.add(p.token);
    this.rank();
    this.onChange();
    this.maybeEndQuestionEarly();
    return p;
  }

  setLocked(v) {
    this.locked = !!v;
    this.onChange();
  }

  // ---------------------------------------------------------------- flow
  clearTimer() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.phaseEndsAt = null;
  }

  setPhase(phase, ms, then) {
    this.clearTimer();
    this.phase = phase;
    if (ms) {
      this.phaseEndsAt = Date.now() + ms;
      this.timer = setTimeout(() => {
        this.timer = null;
        then();
      }, ms);
    }
    this.touch();
    this.onChange();
  }

  start() {
    if (this.phase !== 'lobby' || this.questions.length === 0) return false;
    this.nextQuestion();
    return true;
  }

  nextQuestion() {
    this.index += 1;
    if (this.index >= this.questions.length) return this.finish();
    const q = this.current;
    q.openedAt = null;
    this.setPhase('ready', readMs(q), () => this.openAnswers());
  }

  openAnswers() {
    const q = this.current;
    q.openedAt = Date.now();
    q.durationMs = this.settings.seconds * 1000;
    this.setPhase('question', q.durationMs, () => this.reveal());
  }

  answer(playerId, choice) {
    if (this.phase !== 'question') return false;
    const p = this.players.get(playerId);
    const q = this.current;
    if (!p || !q || p.answers[this.index]) return false;
    if (!Number.isInteger(choice) || choice < 0 || choice > 3) return false;

    const ms = Date.now() - q.openedAt;
    const correct = choice === q.answer;
    let points = 0;
    let bonus = 0;
    if (correct) {
      const pts = pointsFor(ms, q.durationMs, p.streak);
      points = pts.total;
      bonus = pts.bonus;
    }
    // Score and streak are applied at reveal, so the leaderboard never leaks results mid-question.
    p.answers[this.index] = { choice, correct, points, bonus, ms };
    this.touch();
    this.onChange();
    this.maybeEndQuestionEarly();
    return true;
  }

  maybeEndQuestionEarly() {
    if (this.phase !== 'question') return;
    const live = [...this.players.values()].filter((p) => p.connected);
    if (live.length > 0 && live.every((p) => p.answers[this.index])) {
      // Short pause so the last answer's "locked in" screen is seen.
      this.clearTimer();
      this.timer = setTimeout(() => this.reveal(), 900);
    }
  }

  reveal() {
    if (this.phase !== 'question') return;
    for (const p of this.players.values()) {
      const a = p.answers[this.index];
      if (a?.correct) {
        p.score += a.points;
        p.streak += 1;
        p.bestStreak = Math.max(p.bestStreak, p.streak);
        p.correct += 1;
      } else {
        p.streak = 0;
      }
    }
    // No movement arrows after the first question: everyone started level.
    this.prevRanks = this.index === 0 ? new Map() : new Map(this.ranks);
    this.rank();
    // With auto-advance on, the reveal moves on by itself (to standings, or to the podium after the last question).
    this.setPhase('reveal', this.settings.autoAdvance ? AUTO_REVEAL_MS : 0, () => this.next());
  }

  // Host's "Next" button. Also used by auto-advance.
  next() {
    if (this.phase === 'reveal') {
      if (this.index >= this.questions.length - 1) return this.finish();
      const auto = this.settings.autoAdvance;
      return this.setPhase('standings', auto ? AUTO_STANDINGS_MS : 0, () => this.next());
    }
    if (this.phase === 'standings') return this.nextQuestion();
    if (this.phase === 'ready') return this.openAnswers();
    if (this.phase === 'question') return this.reveal();
    return undefined;
  }

  finish() {
    if (this.phase === 'question') this.reveal();
    this.clearTimer();
    this.prevRanks = new Map(this.ranks);
    this.rank();
    this.setPhase('podium');
  }

  rank() {
    const sorted = [...this.players.values()].sort(
      (a, b) => b.score - a.score || b.correct - a.correct || a.joinedAt - b.joinedAt,
    );
    this.ranks = new Map();
    sorted.forEach((p, i) => {
      // Equal scores share a rank.
      const prev = sorted[i - 1];
      const r = prev && prev.score === p.score && prev.correct === p.correct ? this.ranks.get(prev.id) : i + 1;
      this.ranks.set(p.id, r);
    });
    this.sorted = sorted;
  }

  // ---------------------------------------------------------------- views
  remainingMs() {
    return this.phaseEndsAt ? Math.max(0, this.phaseEndsAt - Date.now()) : null;
  }

  topicTitle(id) {
    return this.bank.topicById.get(id)?.title || '';
  }

  courseShort(id) {
    return this.bank.courseById.get(id)?.short || '';
  }

  questionHeader(q) {
    return {
      number: this.index + 1,
      total: this.questions.length,
      q: q.q,
      course: q.course,
      courseShort: this.courseShort(q.course),
      topicTitle: this.topicTitle(q.topic),
    };
  }

  counts() {
    const c = [0, 0, 0, 0];
    for (const p of this.players.values()) {
      const a = p.answers[this.index];
      if (a) c[a.choice] += 1;
    }
    return c;
  }

  leaderboard(n) {
    return this.sorted.slice(0, n).map((p) => ({
      id: p.id,
      name: p.name,
      score: p.score,
      rank: this.ranks.get(p.id),
      move: this.prevRanks.has(p.id) ? this.prevRanks.get(p.id) - this.ranks.get(p.id) : 0,
      streak: p.streak,
      connected: p.connected,
      correct: p.correct,
    }));
  }

  settingsSummary() {
    const courses = [...new Set(this.questions.map((q) => q.course))].map((c) => this.courseShort(c));
    return { courses, count: this.questions.length, seconds: this.settings.seconds, showOnPhones: this.settings.showOnPhones };
  }

  hostView() {
    const base = {
      role: 'host',
      pin: this.pin,
      phase: this.phase,
      at: `${this.phase}:${this.index}`,
      locked: this.locked,
      settings: { ...this.settings, ...this.settingsSummary() },
      playerCount: this.players.size,
      remainingMs: this.remainingMs(),
    };
    if (this.phase === 'lobby') {
      return { ...base, players: [...this.players.values()].map((p) => ({ id: p.id, name: p.name, connected: p.connected })) };
    }
    if (this.phase === 'podium') {
      const hardest = this.questions
        .map((q, i) => {
          const answered = [...this.players.values()].filter((p) => p.answers[i]);
          const right = answered.filter((p) => p.answers[i].correct).length;
          return { number: i + 1, q: q.q, topicTitle: this.topicTitle(q.topic), pct: this.players.size ? Math.round((100 * right) / this.players.size) : 0 };
        })
        .sort((a, b) => a.pct - b.pct)
        .slice(0, 3);
      return { ...base, ranking: this.leaderboard(100), hardest, total: this.questions.length };
    }
    const q = this.current;
    const view = { ...base, question: this.questionHeader(q) };
    if (this.phase === 'question' || this.phase === 'reveal') {
      view.question.options = q.options;
      view.answered = [...this.players.values()].filter((p) => p.answers[this.index]).length;
    }
    if (this.phase === 'reveal') {
      const counts = this.counts();
      const correctTimes = [...this.players.values()]
        .filter((p) => p.answers[this.index]?.correct)
        .sort((a, b) => a.answers[this.index].ms - b.answers[this.index].ms);
      view.reveal = {
        answer: q.answer,
        counts,
        explanation: q.explanation,
        correctPct: this.players.size ? Math.round((100 * counts[q.answer]) / this.players.size) : 0,
        fastest: correctTimes[0] ? { name: correctTimes[0].name, seconds: +(correctTimes[0].answers[this.index].ms / 1000).toFixed(1) } : null,
        last: this.index >= this.questions.length - 1,
      };
    }
    if (this.phase === 'standings') view.leaderboard = this.leaderboard(5);
    return view;
  }

  playerView(p) {
    const rank = this.ranks.get(p.id);
    const base = {
      role: 'player',
      pin: this.pin,
      phase: this.phase,
      me: { id: p.id, name: p.name, score: p.score, rank, streak: p.streak, of: this.players.size },
      settings: this.settingsSummary(),
      remainingMs: this.remainingMs(),
    };
    if (this.phase === 'lobby') return { ...base, playerCount: this.players.size };

    if (this.phase === 'podium') {
      const review = this.questions
        .map((q, i) => ({ q, i, a: p.answers[i] }))
        .filter(({ a }) => !a || !a.correct)
        .map(({ q, i, a }) => ({
          number: i + 1,
          q: q.q,
          options: q.options,
          choice: a ? a.choice : null,
          answer: q.answer,
          explanation: q.explanation,
          topic: q.topic,
          topicTitle: this.topicTitle(q.topic),
          courseShort: this.courseShort(q.course),
        }));
      return {
        ...base,
        final: { rank, score: p.score, correct: p.correct, total: this.questions.length, bestStreak: p.bestStreak, top: this.leaderboard(3) },
        review,
      };
    }

    const q = this.current;
    const show = this.settings.showOnPhones;
    const header = this.questionHeader(q);
    const view = { ...base, question: { number: header.number, total: header.total, courseShort: header.courseShort, q: show ? q.q : null } };
    const mine = p.answers[this.index];
    // Joined after the question opened: sit this one out.
    view.late = p.joinedAt > (q.openedAt || Infinity) && !mine;

    if (this.phase === 'question') {
      view.question.options = show ? q.options : null;
      view.locked = mine ? { choice: mine.choice } : null;
    }
    if (this.phase === 'reveal') {
      view.result = mine
        ? { choice: mine.choice, correct: mine.correct, points: mine.points, bonus: mine.bonus }
        : { choice: null, correct: false, points: 0, bonus: 0 };
      view.result.answer = q.answer;
      view.result.answerText = show ? q.options[q.answer] : null;
    }
    if (this.phase === 'standings') {
      const i = this.sorted.findIndex((x) => x.id === p.id);
      const ahead = i > 0 ? this.sorted[i - 1] : null;
      view.standing = {
        ahead: ahead ? { name: ahead.name, gap: ahead.score - p.score } : null,
        move: this.prevRanks.has(p.id) ? this.prevRanks.get(p.id) - rank : 0,
      };
    }
    return view;
  }

  destroy() {
    this.clearTimer();
  }
}

export function prepareBank(raw) {
  return {
    ...raw,
    courseById: new Map(raw.courses.map((c) => [c.id, c])),
    topicById: new Map(raw.topics.map((t) => [t.id, t])),
  };
}

export function catalog(bank) {
  return {
    generatedAt: bank.generatedAt,
    courses: bank.courses.map((c) => ({
      ...c,
      topics: bank.topics
        .filter((t) => t.course === c.id)
        .map((t) => ({
          id: t.id,
          title: t.title,
          practice: bank.questions.filter((q) => q.topic === t.id && q.source === 'practice').length,
          exam: bank.questions.filter((q) => q.topic === t.id && q.source === 'exam').length,
        })),
    })),
  };
}

export function normalizeSettings(raw, bank) {
  const s = raw || {};
  const pick = (v, list, d) => (list.includes(Number(v)) ? Number(v) : d);
  const topics = Array.isArray(s.topics) ? s.topics.filter((t) => bank.topicById.has(t)) : [];
  return {
    topics,
    includeExam: s.includeExam !== false,
    count: pick(s.count, LIMITS.counts, 10),
    seconds: pick(s.seconds, LIMITS.seconds, 30),
    showOnPhones: s.showOnPhones !== false,
    autoAdvance: !!s.autoAdvance,
    hosts: ['both', 'seraph', 'demon', 'off'].includes(s.hosts) ? s.hosts : 'both',
  };
}

function pickQuestions(bank, settings) {
  const wanted = new Set(settings.topics);
  const pool = bank.questions.filter((q) => wanted.has(q.topic) && (settings.includeExam || q.source !== 'exam'));
  // Spread picks across the chosen topics instead of letting one big topic dominate.
  const byTopic = new Map();
  for (const q of shuffle(pool)) {
    if (!byTopic.has(q.topic)) byTopic.set(q.topic, []);
    byTopic.get(q.topic).push(q);
  }
  const lanes = shuffle([...byTopic.values()]);
  const chosen = [];
  while (chosen.length < settings.count && lanes.some((l) => l.length)) {
    for (const lane of lanes) {
      if (lane.length && chosen.length < settings.count) chosen.push(lane.shift());
    }
  }
  // Mix the order, and mix each question's options so the answer position is random.
  return shuffle(chosen).map((q) => {
    const order = shuffle([0, 1, 2, 3]);
    return { ...q, options: order.map((i) => q.options[i]), answer: order.indexOf(q.answer) };
  });
}

export function newPin(taken) {
  for (let i = 0; i < 1000; i++) {
    const pin = String(randomInt(100000, 1000000));
    if (!taken.has(pin)) return pin;
  }
  throw new Error('No free PIN');
}
