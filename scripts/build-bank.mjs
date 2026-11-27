// Builds server/bank.json from the study guide's own question files, so there is one source of truth.
//
//   node scripts/build-bank.mjs                      clones the study guide from GitHub (needs git)
//   node scripts/build-bank.mjs ../path/to/guide     uses a local copy instead
//
// Only single-answer multiple-choice questions with exactly 4 options are kept (that is what the
// game's four answer tiles can show). "Choose ALL correct answers" exam questions and written
// exercises are skipped.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const GUIDE_REPO = 'https://github.com/zPanda20/Fall-Sports-Business-Studyguides.git';
const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..', 'server', 'bank.json');

let dir = process.argv[2] ? resolve(process.argv[2]) : null;
let temp = null;
if (!dir) {
  temp = mkdtempSync(join(tmpdir(), 'guide-'));
  execFileSync('git', ['clone', '--depth', '1', GUIDE_REPO, temp], { stdio: 'inherit' });
  dir = temp;
}

try {
  const entry = join(dir, 'src', 'data', 'index.js');
  if (!existsSync(entry)) throw new Error(`No study guide data at ${entry}`);
  const { topics, courses } = await import(pathToFileURL(entry).href);

  const clean = (s) => String(s ?? '').trim();
  const questions = [];
  const seen = new Set();
  const add = (q) => {
    const key = q.q.toLowerCase();
    if (seen.has(key)) return; // the same question can appear in two places
    seen.add(key);
    questions.push(q);
  };

  const topicTitle = new Map(topics.map((t) => [t.id, t.title]));

  for (const t of topics) {
    for (const q of t.questions || []) {
      if (q.type !== 'mcq' || !Array.isArray(q.options) || q.options.length !== 4) continue;
      if (typeof q.answer !== 'number' || q.answer < 0 || q.answer > 3) continue;
      add({
        id: `${t.id}/${q.id}`,
        course: t.course,
        topic: t.id,
        source: 'practice',
        q: clean(q.q),
        options: q.options.map(clean),
        answer: q.answer,
        explanation: clean(q.explanation),
      });
    }
  }

  for (const c of courses) {
    for (const q of c.examBank || []) {
      if (!Array.isArray(q.options) || q.options.length !== 4) continue;
      if (!Array.isArray(q.answers) || q.answers.length !== 1) continue;
      if (!topicTitle.has(q.topic)) continue;
      add({
        id: `${q.topic}/exam-${q.id}`,
        course: c.id,
        topic: q.topic,
        source: 'exam',
        q: clean(q.q),
        options: q.options.map(clean),
        answer: q.answers[0],
        explanation: clean(q.explanation),
      });
    }
  }

  const usedTopics = new Set(questions.map((q) => q.topic));
  const bank = {
    generatedAt: new Date().toISOString(),
    courses: courses
      .filter((c) => questions.some((q) => q.course === c.id))
      .map((c) => ({ id: c.id, title: c.title, short: c.short || c.title, noExam: !!c.noExam })),
    topics: topics
      .filter((t) => usedTopics.has(t.id))
      .map((t) => ({ id: t.id, course: t.course, title: t.title })),
    questions,
  };

  writeFileSync(out, JSON.stringify(bank, null, 1) + '\n');
  const perCourse = bank.courses.map((c) => `${c.short}: ${questions.filter((q) => q.course === c.id).length}`).join(', ');
  console.log(`Wrote ${questions.length} questions from ${bank.topics.length} topics to server/bank.json (${perCourse})`);
} finally {
  if (temp) rmSync(temp, { recursive: true, force: true });
}
