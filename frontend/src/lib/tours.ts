// Short guided tours, one per section: shown once on this device the first time the section
// opens, skippable at any step, and shown again from Settings. Each step points at an
// element marked data-tour="…"; where none is on screen, the step is told in the middle of it,
// or left out if it is `optional` (a part only some people have, such as credit cards).

export type TourId = 'home' | 'notes' | 'calorie' | 'money' | 'rhythm';
export interface TourStep { target?: string; title: string; text: string; optional?: boolean }
export interface Tour { name: string; summary: string; steps: TourStep[] }

export const TOURS: Record<TourId, Tour> = {
  home: {
    name: 'Home',
    summary: 'Your sections, search, and where to start a note',
    steps: [
      { title: 'Welcome to Koku', text: 'Notes, food, money and habits in one place. A quick look around takes a minute, and you can skip it at any step.' },
      { target: 'home-sections', title: 'Your sections', text: 'All Notes and Normal sort the list below. Calories and Money open their trackers, and the flame counts the days in a row you have kept them.' },
      { target: 'home-rhythm', title: 'Weekly Rhythm', text: 'The habits you mean to keep up, with a goal for each week. This shows how this week is going.' },
      { target: 'home-search', title: 'Search everything', text: 'Dishes, transactions, people, amounts, dates and the lines of your notes, with totals of what was found. It works offline too.' },
      { target: 'home-create', title: 'Start something', text: 'A written note, today’s food, a transaction or a habit: one tap each.' },
      { target: 'home-sync', title: 'Always saved', text: 'Everything is saved on this device at once and sent to your account in the background. “Saved” means it is there. Without a connection, keep going: it syncs later.' },
      { target: 'home-settings', title: 'Settings', text: 'Theme, daily targets and money sources. Every section has a short tour like this one, and Settings shows any of them again.' },
    ],
  },
  notes: {
    name: 'Notes',
    summary: 'Writing, saving, and money noted in passing',
    steps: [
      { target: 'note-title', title: 'A title, if you like', text: 'Leave it empty and the first line names the note.' },
      { target: 'note-body', title: 'Just write', text: 'Every keystroke is saved, so there is no Save button. Write “Lent 500 to Rahul” and Koku offers to add it to Money. Nothing is added unless you say so.' },
      { target: 'page-delete', title: 'Deleting', text: 'Removes the note, with a moment to undo it.', optional: true },
    ],
  },
  calorie: {
    name: 'Calories',
    summary: 'Logging food, supplements, targets and streaks',
    steps: [
      { target: 'cal-days', title: 'Today and the week before', text: 'Food can be added for today and the past seven days. The dot is green within your target, red over it.' },
      { target: 'consistency', title: 'Your streak', text: 'Days in a row with something logged. An empty day asks: a fast, or forgotten? A fast keeps the streak.' },
      { target: 'cal-supplements', title: 'Supplements', text: 'Add one once and it comes back every day. Tick it when taken; any calories in it are counted.' },
      { target: 'cal-food', title: 'Add food', text: 'Search a dish, then say how much, in grams, ounces or pieces. Your own past entries come first, and every number can be changed.' },
      { target: 'cal-summary', title: 'What’s left', text: 'Calories, protein, carbs, fat and fibre against today’s targets, with the fat split into saturated and unsaturated.' },
      { target: 'tracker-analysis', title: 'Detailed analysis', text: 'A calendar of the month, days over target, and daily and monthly charts.' },
    ],
  },
  money: {
    name: 'Money',
    summary: 'Transactions, cards, loans and the month’s balance',
    steps: [
      { target: 'money-summary', title: 'This month', text: 'Income, expenses and what is left. Card bills and loans are never counted as spending twice.' },
      { target: 'consistency', title: 'Your streak', text: 'Days in a row with an entry. A day with nothing spent can be marked so, and keeps the streak.' },
      { target: 'money-cards', title: 'Credit cards', text: 'What is used of each limit, the bill once it comes, and a reminder until it is paid.', optional: true },
      { target: 'money-loans', title: 'Lent and borrowed', text: 'Who owes whom, settled in one tap. Loans stay out of income and expenses.', optional: true },
      { target: 'money-list', title: 'Transactions', text: 'Newest first, with the day in the margin. Tap one to change or remove it.' },
      { target: 'money-add', title: 'Add a transaction', text: 'Amount, what it was for and where it was paid from. Expense, income, card bill or loan.' },
      { target: 'tracker-analysis', title: 'Detailed analysis', text: 'Spending by day and by item, six months side by side, and every card’s balance.' },
    ],
  },
  rhythm: {
    name: 'Weekly Rhythm',
    summary: 'Habits, weekly goals, rest days and insights',
    steps: [
      { title: 'Weekly Rhythm', text: 'Small things, done again and again, add up: the compound effect. Give each habit a goal of so many times a week and tick the days you do it.' },
      { target: 'rhythm-tabs', title: 'Three views', text: 'Week: tick the days. Insights: how each month went. Habits: change, pause or archive them.' },
      { target: 'rhythm-week', title: 'Any week', text: 'Look back at earlier weeks, or ahead at the next ones. Each week keeps the goals it had.', optional: true },
      { target: 'rhythm-overview', title: 'How the week stands', text: 'Share of the goals done, goals reached, and what is still to do.', optional: true },
      { target: 'rhythm-days', title: 'Tick the days', text: 'Tap a day when it is done, tap again to undo. Hold a day, or right-click it, for a rest day: it never counts against the goal. Net is achieved minus goal.', optional: true },
      { target: 'rhythm-add', title: 'Add a habit', text: 'A name, a category and a weekly goal: any days, or chosen ones. A habit can also count itself from Calories, Money, weight or supplements.' },
    ],
  },
};
export const TOUR_IDS = Object.keys(TOURS) as TourId[];
export const isTourId = (s: string | null): s is TourId => s !== null && (TOUR_IDS as string[]).includes(s);

// ─── Which ones were seen, on this device ───────────────────────────────────

const KEY = 'notepad_tours_seen';

function seenSet(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]')); } catch { return new Set(); }
}
function save(s: Set<string>) {
  try { localStorage.setItem(KEY, JSON.stringify([...s])); } catch { /* shown again next time */ }
}
export const hasSeen = (id: TourId) => seenSet().has(id);
export function markSeen(...ids: TourId[]) { const s = seenSet(); ids.forEach(i => s.add(i)); save(s); }
/** Every tour shows again the next time its section opens. */
export const resetTours = () => save(new Set());
