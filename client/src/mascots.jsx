// Seraph (friendly orca) and Demon (sarcastic panda) host the game on the big screen.
// Demon stays classroom-safe here: he teases the situation, never a person, and never swears.

const pick = (list, seed) => list[Math.abs(seed) % list.length];
const fill = (s, vars) => s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');

const LINES = {
  seraph: {
    lobby: ['Grab your phones and join with the PIN!', 'Hi everyone! Join on your phone, and pick a nickname you are proud of.', 'Welcome! The quiz starts as soon as the host is ready.'],
    ready: ['Read it carefully. The answers open in a moment.', 'Take a breath. You know this.'],
    high: ['Wonderful! Almost everyone got that one.', 'Look at that. This room knows its stuff!', 'Brilliant work, everyone.'],
    mid: ['Nice! Most of you are getting there.', 'Good going. The explanation is worth a quick read.'],
    low: ['That one was tricky. Have a look at the explanation.', 'Not many got that, and that is okay. That is what practice is for.'],
    zero: ['Nobody got that one. It is a tough question, so read the explanation together.'],
    standings: ['{leader} is in front. Can anyone catch them?', 'Great game so far! {leader} leads the way.'],
    streak: ['{name} is on fire with {n} in a row!'],
    podium: ['What a game! Well played, everyone.', 'Congratulations, {winner}! And well done to everyone who played.'],
  },
  demon: {
    lobby: ['I will be judging your nicknames. Silently. Mostly.', 'Phones out. Yes, for once you are allowed.', 'Join the game. I have been told I have to be nice.'],
    ready: ['Read the whole question. I know. Revolutionary.', 'No pressure. Well, a little pressure.'],
    high: ['Fine. That one was easy.', 'Hm. Respectable. Do not let it go to your head.'],
    mid: ['Half the room knew it. The other half, I saw you guess.', 'Some of you studied. I can tell which ones.'],
    low: ['Bold choices were made.', 'Interesting. Wrong, but interesting.'],
    zero: ['Zero. Impressive, in its own way.', 'Nobody. Not one. I am almost proud.'],
    standings: ['{leader} is leading. Somebody do something about that.', '{leader} on top. Enjoy it while it lasts.'],
    streak: ['{name} has {n} in a row. Suspicious. Carry on.'],
    podium: ['{winner} wins. I suppose congratulations are in order.', 'Game over. {winner} takes it. The rest of you: the study guide exists.'],
  },
};

const ART = {
  seraph: { lobby: 'greeting', ready: 'thinking', high: 'celebration', mid: 'delighted', low: 'reassurance', zero: 'reassurance', standings: 'proud', streak: 'pointing', podium: 'celebration' },
  demon: { lobby: 'greeting', ready: 'quiz', high: 'respect', mid: 'smug', low: 'facepalm', zero: 'laughter', standings: 'deadpan', streak: 'shocked', podium: 'respect' },
};

export function moodFor(pct) {
  if (pct >= 75) return 'high';
  if (pct >= 40) return 'mid';
  if (pct > 0) return 'low';
  return 'zero';
}

// Who speaks: with both on, Seraph takes the good news and Demon the bad, and they take turns otherwise.
function speakerFor(hosts, mood, seed) {
  if (hosts === 'seraph' || hosts === 'demon') return hosts;
  if (mood === 'high') return seed % 3 === 0 ? 'demon' : 'seraph';
  if (mood === 'low' || mood === 'zero') return seed % 3 === 0 ? 'seraph' : 'demon';
  return seed % 2 ? 'demon' : 'seraph';
}

export function Mascot({ hosts, mood, seed = 0, vars = {}, side = 'right', both = false }) {
  if (!hosts || hosts === 'off') return null;
  const who = both && hosts === 'both' ? ['seraph', 'demon'] : [speakerFor(hosts, mood, seed)];
  return (
    <div className={`mascots ${side}`}>
      {who.map((w, i) => (
        <figure key={w} className={`mascot ${w}`}>
          <blockquote className="bubble glass">{fill(pick(LINES[w][mood], seed + i), vars)}</blockquote>
          <img src={`./mascots/${w}-${ART[w][mood]}.webp`} alt={w === 'seraph' ? 'Seraph the orca' : 'Demon the panda'} width="150" height="200" />
        </figure>
      ))}
    </div>
  );
}
