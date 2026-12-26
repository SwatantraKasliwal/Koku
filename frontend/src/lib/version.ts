export const APP_NAME = 'Koku';

/**
 * Releasing: raise "version" in package.json and add an entry here, newest first.
 * Open apps then offer the update, and show these notes once after it.
 */
export const RELEASES: { version: string; notes: string[] }[] = [
  {
    version: '2.2.0',
    notes: [
      'Notes about money show each person’s total at the top, the same figure as in Money, and the day of each entry at the right of its line.',
      'Many more ways to write it are understood: sent, paid, received, given, took, “has to give me”, “need to pay” and common misspellings, as long as a person is named.',
      'The number of a list (“3. Borrowed 50 from Ayush”) is no longer taken for the amount.',
      'Calories count fibre, and split fat into saturated and unsaturated, for each dish, the day and the month. Dishes you logged before are filled in too.',
      'Food search asks the public food databases straight from your device, so it works while our server wakes up. The server is the backup.',
      'The 10:30 pm email arrives again, and one that can’t be sent is tried again the same night.',
    ],
  },
  {
    version: '2.1.0',
    notes: [
      'Papers: choose the page Koku is written on. Minimal White, Old Paper, Notebook, Dot Grid, Vintage Diary, Sage Green, Soft Lavender, Midnight, or the Koku default.',
      'Fonts: twelve writing styles, from Modern Sans and Serif to Typewriter, Handwritten, Calligraphy and Developer. Every page and number is set in the one you pick.',
      'Shuffle: turn it on and Koku wears a different paper and font each day, never the same as the day before.',
      'All of it is in Settings, under Appearance, and is kept on each device.',
    ],
  },
  {
    version: '2.0.0',
    notes: [
      'End-to-end encryption: everything you write is locked on your device before it is sent. The server keeps it but cannot read it, and neither can the people who run it.',
      'Choose a passphrase once and save your recovery key. Each device asks for it once, then remembers until you sign out. Nobody can reset it for you.',
      'Your earlier notes are encrypted the first time you open this version, and the unencrypted copy on the server is then deleted.',
      'You type your passphrase twice when you choose it, with a check that both match.',
      'Every night at 10:30 pm, a notification and an email: what’s still open today with a link straight to it, or a well done, and a fresh thought for the day. The notification is written on your phone, from your own notes.',
      'Turn either off in Settings; the email also has its own unsubscribe link.',
      'Accounts not opened for 30 days get a warning by notification and email. Still unused 7 days later, the account is deleted with everything in it.',
    ],
  },
  {
    version: '1.3.0',
    notes: [
      'Weekly Rhythm: add the habits you keep up, such as a workout or reading, with a goal of so many times a week, and tick the days you do them.',
      'Each week shows your goal, what you achieved and the difference, as a register on a large screen and one card per habit on a phone.',
      'Hold a day for a rest day: it never counts against the goal. Pause or archive a habit without losing its history.',
      'Insights: each month’s completion rate, the weeks compared, your most consistent habits, and what you began or stopped.',
      'A habit can count itself from Calories, Money, weight or supplements, so nothing is ticked twice.',
      'Guided tours: each section shows you around the first time you open it. Skip any time, or replay one from Settings.',
    ],
  },
  {
    version: '1.2.1',
    notes: [
      'Newest first: the dish or transaction you just added sits at the top of the list, older ones below it.',
    ],
  },
  {
    version: '1.2.0',
    notes: [
      'Write “Lent 500 to Rahul” in a note, in your own language, and Koku offers to add it to Money. You choose the account.',
      'Lent and borrowed: who owes whom, settled in one tap. Loans stay out of your income and expenses.',
      'Search everything from every page: dishes, transactions, people, accounts, amounts, dates and the lines of your notes, with totals.',
      'Adding food has a screen of its own. No more jumping page or dark band over the list.',
      'Supplements and Food are clearly set apart.',
    ],
  },
  {
    version: '1.1.0',
    notes: [
      'Your streaks are on the home page: days in a row, for food and for money.',
      'Income asks where it went: bank, cash, or back to a credit card. A refund or cashback on a card lowers its bill.',
      'Coming from Thali? Anything you logged there lately is brought over when you sign in.',
    ],
  },
  {
    version: '1.0.0',
    notes: [
      'The name: Koku. In old Japan, the rice one person eats in a year, and the measure of wealth. Food and money in one word.',
      'Used Thali? Your calorie history is here: every day, food, supplement and weight.',
      'Calories and money are one section each, and always open on today.',
      'Open today or any of the past 7 days. Future dates are closed.',
      'Find a dish as you type, enter grams or ounces, change any number. The same dish twice adds up in one line.',
      'A supplement you add comes back every day from then on.',
      'Credit cards: limit, renewal and billing dates, what is left, and a reminder once a day until the bill is paid.',
      'Streaks for food and for money. An empty day asks: on purpose, or forgotten?',
      'Detailed analysis: a monthly calendar, days over target, daily and monthly charts.',
    ],
  },
];
export const APP_VERSION = RELEASES[0].version;
