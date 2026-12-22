/**
 * One thought a night, in the 22:30 email and notification. They read right on a good day and
 * a missed one. Picked by date, stepping through the whole list before any comes back, and the
 * email and the notification of the same night never share one.
 */
export const QUOTES = [
  'Small steps, taken daily, quietly become big changes.',
  'You don’t need a perfect day. You need to show up again tomorrow.',
  'Consistency is a promise you keep to yourself.',
  'Progress is still progress, however slow it feels.',
  'The best time to start was yesterday. The next best is right now.',
  'A missed day is a pause, not the end of the story.',
  'Every healthy choice is a vote for the person you’re becoming.',
  'Discipline is remembering what you want most.',
  'Tiny habits, repeated, build a different life.',
  'You are allowed to be both a work in progress and proud of yourself.',
  'Motivation gets you started. Habit keeps you going.',
  'What you do every day matters more than what you do once in a while.',
  'Rest is part of the plan. Quitting isn’t.',
  'Your future self is built from today’s small decisions.',
  'Be patient with yourself. Growth takes the time it takes.',
  'Showing up on the hard days is what makes the good days possible.',
  'One good meal, one good habit, one good day. Then repeat.',
  'Don’t count the days. Make the days count.',
  'The chain of small wins is stronger than one big effort.',
  'Fall seven times, stand up eight.',
  'You’re not starting over. You’re starting from experience.',
  'Health is not a destination. It’s the way you travel.',
  'A little better than yesterday is enough.',
  'Strength grows in the moments you think you can’t go on but keep going anyway.',
  'Good habits are boring. Their results are not.',
  'Take care of your body. It’s the only place you have to live.',
  'Effort you can repeat beats effort you can’t sustain.',
  'Celebrate the streak, forgive the slip, keep the direction.',
  'Clarity comes from writing things down.',
  'The secret of getting ahead is getting started.',
  'You can’t change the whole year tonight. You can change tomorrow morning.',
  'Every expert was once a beginner who didn’t give up.',
  'Be stubborn about your goals and flexible about your methods.',
  'The days you don’t feel like it count double.',
  'Your pace is fine. Keep walking.',
  'Small changes, big difference.',
  'Treat yourself like someone you’re responsible for helping.',
  'You become what you repeat.',
  'Done is better than perfect.',
  'Courage is going to bed with a plan for tomorrow.',
  'What you track, you can improve.',
  'The habit is the reward: you’re becoming someone who keeps promises.',
  'Hard choices, easy life. Easy choices, hard life.',
  'Even the longest journey is walked one day at a time.',
  'Be proud of how far you’ve come, and excited for how far you’ll go.',
  'A good night’s sleep is the first habit of a good tomorrow.',
  'Look after the minutes and the years look after themselves.',
  'Every day is a new page. Write a good line on it.',
  'You don’t have to be extreme. Just consistent.',
  'Nourish to flourish.',
  'Keep going. Today’s effort is tomorrow’s normal.',
  'The person who moves a mountain starts with small stones.',
  'Self-care is not a reward. It’s the routine.',
  'Your only competition is who you were yesterday.',
  'Little by little, a little becomes a lot.',
  'Make it easy to do the right thing, and do it again.',
  'Showing up is half the work. Coming back is the other half.',
  'Good things take time, and you are worth the time.',
  'Each day you choose again. Choose kindly, choose well.',
  'Tomorrow is a fresh start. Make tonight count.',
] as const;

const DAY = 86_400_000;
const STEP = 7;                       // coprime with 60: a full lap before any repeats

/** The thought for a date (YYYY-MM-DD); `slot` 1 gives the email a different one from the notification. */
export function quoteFor(day: string, slot: 0 | 1 = 0): string {
  const n = Math.floor(Date.parse(`${day}T00:00:00Z`) / DAY);
  const i = ((n * STEP + slot * Math.floor(QUOTES.length / 2)) % QUOTES.length + QUOTES.length) % QUOTES.length;
  return QUOTES[i];
}
