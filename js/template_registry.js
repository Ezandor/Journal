/**
 * template_registry.js: the premade pages.
 *
 * A template is { id, title, category, description, paperStyle, build }, where
 * build() returns a plain array of blocks. The helpers below only shorten the
 * writing. Custom templates have the same shape as a page and live in the
 * journal itself, in `customTemplates`.
 */
import { newId, copyPage, createPage } from './state.js';
import { startBlock, blankBlock } from './block_registry.js';
import { column } from './blocks_core.js';
import { referenceCard, defaultMoods, STOPP_STEPS } from './blocks_extra.js';

/* ---------- Shorthand for blocks ---------- */

const block = (type, colSpan, title, config, data) => ({ id: newId('blk'), type, colSpan, title, config, data });

/** Page header. Its date is filled in when the page is made. */
const header = (...parts) => block('header_meta', 12, '', {
  showDate: parts.includes('date'), showDays: parts.includes('days'), showMood: parts.includes('mood'),
}, { date: null, days: [], mood: null });

const write = (colSpan, title, lines = 4, prompt = '') => block('text_prompt', colSpan, title, { prompt, lines }, { text: '' });

/** `items` is a list of texts, or a number of empty lines. */
const checks = (colSpan, title, items, columns = 1) => block('checklist', colSpan, title, { allowAdd: true, columns }, {
  items: (Array.isArray(items) ? items : Array(items).fill('')).map((text) => ({ text, done: false })),
});

const hours = (colSpan, title, start, end) => block('hourly_schedule', colSpan, title, { start, end, step: 60, clock: 12 }, { slots: {} });

const tick = (...labels) => labels.map((label) => column(label, 'check'));
const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** `rows` is a number of empty rows, or a list of fixed row labels. */
const table = (colSpan, title, columns, rows, { rowHeader = '', labelWidth = 'narrow' } = {}) => block('table_grid', colSpan, title, {
  columns: columns.flat().map((entry) => (typeof entry === 'string' ? column(entry) : entry)),
  rowLabels: Array.isArray(rows) ? rows : null,
  rowHeader, labelWidth, allowAdd: true,
}, { rows: Array.from({ length: Array.isArray(rows) ? rows.length : rows }, () => ({ cells: {} })) });

const panels = (colSpan, title, titles, lines = 5) => block('quadrant_board', colSpan, title, {
  layout: titles.length === 4 ? '2x2' : String(titles.length), lines, panels: titles,
}, { texts: ['', '', '', ''] });

const rate = (colSpan, title, minLabel, maxLabel) => block('scale_counter', colSpan, title, {
  style: 'slider', min: 1, max: 10, minLabel, maxLabel,
}, { value: null });

const counter = (colSpan, title, icon, count) => block('scale_counter', colSpan, title, { style: 'icons', icon, count }, { value: null });

/** Each step is [title, hint, ...ratings]. */
const steps = (colSpan, title, list) => block('cbt_stepper', colSpan, title, {
  steps: list.map(([name, hint, ...ratings]) => ({ title: name, hint, ratings })),
}, { steps: [] });

const diagram = (colSpan, title, style, centre, captions) => block('radial_diagram', colSpan, title, {
  style, count: captions.length, centre, captions,
}, { centre: '', nodes: [] });

const challenge = (title, days, prompts = []) => block('challenge_grid', 12, title, { days }, {
  items: prompts.map((text) => ({ text, done: false })),
});

const reference = (colSpan, kind) => {
  const { title, data } = referenceCard(kind);
  return block('reference_panel', colSpan, title, { kind, editable: false }, data);
};

const month = (title, dated = true) => block('calendar_month', 12, title, { dated, notes: true }, { month: null, cells: {}, notes: {} });

/* ---------- Longer texts ---------- */

const REFLECTION_QUESTIONS = [
  'What are three words that describe me right now?', 'What made me smile recently?',
  'What am I most proud of this year?', 'What drains my energy?', 'What gives me energy?',
  'Who can I be fully myself with?', 'What do I need more of?', 'What do I need less of?',
  'What is a fear I have already overcome?', 'What would I do if I could not fail?',
  'Which habit helps me the most?', 'Which habit would I like to let go of?',
  'What does a good day look like for me?', 'When do I feel most at peace?',
  'What have I learned from a hard time?', 'What do I value most in other people?',
  'What am I holding on to that I could release?', 'What compliment do I find hard to believe?',
  'What would my younger self be glad to know?', 'What is one small step I can take this week?',
];

const MENTAL_HEALTH_DAYS = [
  'Take a 10-minute walk', 'Write down three good things', 'Drink enough water', 'Call or text a friend',
  'Go to bed 30 minutes early', 'Tidy one small space', 'Listen to a favourite song', 'Stretch for 5 minutes',
  'Say no to one thing', 'Spend time outside', 'Cook something you enjoy', 'Breathe slowly for 3 minutes',
  'Compliment someone', 'Read for 15 minutes', 'One hour without your phone', 'Write a letter to yourself',
  'Try something new', 'Look at old photos', 'Do one thing you have put off', 'Eat a meal without a screen',
  'Name five things you can see', 'Do something creative', 'Forgive yourself for one thing', 'Watch something funny',
  'Rest without guilt', 'Thank someone', 'Write down a worry, then let it go', 'Dance to one song',
  'Plan something to look forward to', 'Look back at your month',
];

const DETOX_DAYS = [
  'Turn off social notifications', 'Remove one app from your home screen', 'No phone for the first hour of the day',
  'Unfollow accounts that make you feel bad', 'Keep meals phone-free', 'Check social media only twice',
  'Swap one scroll for a walk', 'Charge your phone outside the bedroom', 'Meet or call a friend instead',
  'Spend an evening on a hobby', 'A full day without social media', 'Decide what you want to keep',
];

const YOGA_DAYS = [
  'Child’s pose', 'Cat and cow', 'Downward dog', 'Mountain pose', 'Forward fold', 'Rest day',
  'Low lunge', 'Warrior one', 'Warrior two', 'Triangle', 'Tree pose', 'Rest day',
  'Cobra', 'Bridge', 'Seated twist', 'Pigeon', 'Happy baby', 'Rest day',
  'Sun salutation, 1 round', 'Sun salutation, 2 rounds', 'Balance day', 'Hip openers', 'Slow evening flow', 'Rest day',
  'Shoulders and neck', 'Backbends', 'Core', 'Sun salutation, 3 rounds', 'Your favourite poses', 'Long relaxation',
];

/* ---------- The library ---------- */

export const CATEGORIES = [
  'Planning', 'Mood & gratitude', 'CBT & stress', 'Anger & boundaries',
  'Goals & focus', 'Mindset & reflection', 'Health & habits', 'Reference & notes',
];
export const CUSTOM_CATEGORY = 'My templates';

const templates = [];
function category(name, list) {
  for (const [title, description, paperStyle, build] of list) {
    const id = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    templates.push({ id, title, category: name, description, paperStyle, build });
  }
}

category('Planning', [
  ['Daily Plan', 'Priorities, to-dos and an hourly schedule', 'dotted', () => [
    header('date', 'days', 'mood'),
    checks(6, 'Top three priorities', 3),
    counter(6, 'Water', 'glass', 8),
    hours(6, 'Schedule', 6, 22),
    checks(6, 'To do', 14),
    write(12, 'Notes', 3),
  ]],
  ['Weekly Priorities & Spread', 'Focus for the week and space for each day', 'dotted', () => [
    header('date'),
    panels(12, 'This week’s priorities', ['Must do', 'Should do', 'Nice to do'], 4),
    ...['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((day) => checks(4, day, 4)),
    write(8, 'Notes for next week', 5),
  ]],
  ['Monthly Appointments Calendar', 'A dated month with notes', 'blank', () => [
    header(),
    month('Appointments'),
    checks(6, 'Don’t forget', 4),
    checks(6, 'Birthdays and events', 4),
  ]],
  ['Year at a Glance & About Me', 'Twelve months on one page, and a little about you', 'dotted', () => [
    header(),
    table(12, 'Year at a glance', ['Plans and events', 'Goal'], ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], { rowHeader: 'Month' }),
    table(6, 'About me', ['Answer'], ['Name', 'Birthday', 'Favourite place', 'Favourite food', 'Favourite song', 'I am good at'], { labelWidth: 'wide' }),
    write(6, 'My word for the year', 6, 'Which word do you want to live by, and why?'),
  ]],
]);

category('Mood & gratitude', [
  ['Daily Mood Check-in', 'How you feel, why, and what you need', 'dotted', () => [
    header('date', 'days', 'mood'),
    rate(6, 'Energy', 'Empty', 'Full'),
    rate(6, 'Stress', 'None', 'Very high'),
    checks(6, 'Today I feel', ['Happy', 'Calm', 'Grateful', 'Tired', 'Anxious', 'Sad', 'Irritable', 'Lonely', 'Hopeful', 'Numb'], 2),
    write(6, 'What shaped my mood?', 5),
    write(6, 'What do I need right now?', 4),
    write(6, 'One kind thing I can do for myself', 4),
  ]],
  ['Pixel Tracker', 'A year of moods in colours, one pixel a day', 'blank', () => [
    header(),
    block('year_pixel_grid', 8, 'My year in moods', { moods: defaultMoods() }, { year: null, cells: {} }),
    write(4, 'Patterns I notice', 12),
  ]],
  ['Daily Anxiety Tracker', 'Symptoms, sleep, anxiety level and medication', 'dotted', () => [
    header('date', 'days', 'mood'),
    rate(6, 'Anxiety today', 'Calm', 'Very anxious'),
    rate(6, 'Sleep last night', 'Poor', 'Great'),
    checks(6, 'Physical symptoms', ['Racing heart', 'Tight chest', 'Short of breath', 'Sweating', 'Shaking', 'Dizziness', 'Upset stomach', 'Headache', 'Tense muscles', 'Tiredness'], 2),
    checks(6, 'Mental symptoms', ['Racing thoughts', 'Constant worry', 'Trouble focusing', 'Irritability', 'Restlessness', 'Fear of losing control', 'Feeling unreal', 'Avoiding things', 'Expecting the worst', 'Panic'], 2),
    write(6, 'What triggered it?', 4),
    write(6, 'What helped?', 4),
    table(12, 'Medication', ['Name', 'Dose', 'Time', tick('Taken')], 3),
  ]],
  ['Anxiety Diary', 'Log each anxious moment and what followed', 'lined', () => [
    header('date'),
    table(12, 'Anxiety diary', ['When and where', 'What happened', 'Thoughts and feelings', 'Level (1–10)', 'What I did'], 6),
    write(12, 'Looking back', 4, 'Do you see a pattern? What would you like to try next time?'),
  ]],
  ['Trigger Tracker', 'Spot what sets off strong feelings', 'dotted', () => [
    header('date'),
    checks(12, 'Common triggers', ['Lack of sleep', 'Conflict', 'Crowds', 'Deadlines', 'Money', 'Health worries', 'News', 'Social media', 'Being alone', 'Change of plans', 'Caffeine', 'Hunger'], 3),
    table(12, 'Trigger log', ['Date', 'Trigger', 'How I reacted', 'What I can do next time'], 6),
  ]],
  ['Gratitude Log', 'Small good things, every day of the week', 'lined', () => [
    header('date'),
    table(12, 'Today I am grateful for', ['One', 'Two', 'Three'], ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']),
    write(6, 'Someone I appreciate', 4, 'Who, and what did they do?'),
    write(6, 'The best moment of the week', 4),
  ]],
]);

category('CBT & stress', [
  ['Managing Anxiety Triage', 'Sort worries into what you can and can’t control', 'dotted', () => [
    header('date'),
    write(12, 'What is worrying me?', 4),
    rate(6, 'How strong is it now?', 'Mild', 'Overwhelming'),
    checks(6, 'Quick check', ['Is it happening right now?', 'Can I do something about it?', 'Will it matter in a month?']),
    panels(12, 'Sort it', ['I can control this', 'I can influence this', 'I can’t control this'], 5),
    checks(6, 'What I will do now', 3),
    write(6, 'What I will let go of', 4),
  ]],
  ['Coping Skills', 'Kinder things to do instead', 'dotted', () => [
    header(),
    table(12, 'Instead of…', ['I can try…', tick('Helped')], ['Scrolling in bed', 'Skipping meals', 'Shutting people out', 'Overthinking', 'Snapping at someone', 'Putting it off'], { rowHeader: 'Instead of…' }),
    checks(4, 'Calm my body', ['Slow breathing', 'Cold water on my face', 'Stretching', 'A short walk']),
    checks(4, 'Settle my mind', ['Name five things I see', 'Write it down', 'Listen to music', 'Count backwards from 100']),
    checks(4, 'Reach out', ['Text a friend', 'Sit near someone', 'Call a helpline', 'Hug a pet']),
    write(12, 'People and places that help me', 3),
  ]],
  ['STOPP Worksheet', 'Pause, breathe, observe, pull back, practise', 'blank', () => [
    header('date'),
    block('cbt_stepper', 12, 'STOPP', { steps: STOPP_STEPS.map((step) => ({ ...step, ratings: [...step.ratings] })) }, { steps: [] }),
  ]],
  ['Thought Log', 'Catch, check and change automatic thoughts', 'blank', () => [
    header('date'),
    table(12, 'Thought log', ['Situation', 'Automatic thought', 'Feeling (0–100%)', 'Evidence for and against', 'Balanced thought'], 5),
    checks(12, 'Thinking traps to look for', ['All or nothing', 'Expecting the worst', 'Mind reading', 'Fortune telling', 'Only seeing the negative', '“Should” statements', 'Labelling', 'Taking it personally', 'Feelings as facts'], 3),
  ]],
  ['5-Step Rational Thought Replacement', 'Work from an upsetting thought to a fairer one', 'blank', () => [
    header('date'),
    steps(12, 'Rational thought replacement', [
      ['The situation', 'What happened? Stick to the facts.'],
      ['The thought', 'What went through your mind?', 'How much do I believe it?', 'How strong is the feeling?'],
      ['The evidence', 'What supports this thought? What does not fit with it?'],
      ['A fairer thought', 'What is a more balanced way to see this?', 'How much do I believe this one?'],
      ['The result', 'How do you feel now? What will you do next?', 'How strong is the feeling now?'],
    ]),
  ]],
  ['Countering Anxiety & Decatastrophizing', 'Put the worst case into perspective', 'blank', () => [
    header('date'),
    steps(12, 'What if…?', [
      ['What am I afraid will happen?', 'Describe the worst case.', 'How likely does it feel?'],
      ['How likely is it really?', 'Has it happened before? What usually happens?', 'How likely is it really?'],
      ['If it did happen, how would I cope?', 'Who or what would help? What have you survived before?'],
      ['What is most likely to happen?', 'Describe the ordinary, realistic outcome.'],
      ['What can I do now?', 'One small step that helps, whatever happens.', 'How anxious am I now?'],
    ]),
    panels(12, 'Three outcomes', ['Worst case', 'Best case', 'Most likely'], 4),
  ]],
  ['Anxiety Breakdown', 'Take one anxious moment apart', 'dotted', () => [
    header('date'),
    write(12, 'The situation', 3),
    panels(12, 'What went on inside me', ['Thoughts', 'Feelings', 'Body', 'Actions'], 5),
    write(6, 'What was I really afraid of?', 4),
    write(6, 'What did I need?', 4),
    rate(12, 'How anxious am I now?', 'Calm', 'Very anxious'),
  ]],
  ['Anxiety vs. Truth', 'Answer anxious thoughts with what you know', 'dotted', () => [
    header('date'),
    table(12, 'Anxiety vs. truth', ['What anxiety says', 'What is true'], 6),
    write(12, 'A truth to keep close', 3, 'Which sentence do you want to remember?'),
  ]],
  ['Stress Mapping & Analysis', 'Map your stressors and what to do about them', 'blank', () => [
    header('date'),
    diagram(12, 'My stress map', 'bubbles', 'My stress', ['Work or school', 'Money', 'Family', 'Health', 'Relationships', 'Home', 'Time', 'Something else']),
    panels(12, 'Look closer', ['Stress factors', 'My thoughts about them'], 5),
    table(12, 'What can I do?', ['Change it', 'Accept it', 'Next step'], 4, {}),
  ]],
  ['Therapy Session Notes', 'Prepare, take notes and follow up', 'lined', () => [
    header('date', 'mood'),
    write(6, 'What I want to talk about', 5),
    write(6, 'Since last time', 5),
    write(12, 'Notes from the session', 8),
    write(6, 'What stood out', 4),
    checks(6, 'To practise before next time', 4),
    write(12, 'Next appointment', 1),
  ]],
]);

category('Anger & boundaries', [
  ['Anger Buttons & Decision Sheet', 'Know your buttons, then choose how to respond', 'blank', () => [
    header('date'),
    checks(12, 'What pushes my buttons?', ['Being interrupted', 'Being ignored', 'Unfairness', 'Being blamed', 'Running late', 'Mess and noise', 'Broken promises', 'Being criticised', 'Feeling rushed'], 3),
    rate(12, 'How angry am I?', 'Slightly annoyed', 'Furious'),
    table(12, 'Decide: let it go, or act?', ['Why it matters to me', tick('Let go', 'Act'), 'What I will say or do'], 4),
    panels(12, 'Two good ways to respond', ['Letting go: what helps me release it?', 'Acting assertively: “I feel… when… I need…”'], 5),
  ]],
  ['Building Patience', 'Notice impatience and stretch the pause', 'dotted', () => [
    header('date'),
    write(6, 'When do I lose patience?', 4),
    write(6, 'What does it feel like in my body?', 4),
    checks(6, 'Ways to lengthen the pause', ['Count to ten', 'Take three slow breaths', 'Unclench my jaw and hands', 'Ask: will this matter tomorrow?', 'Leave the room for a minute']),
    rate(6, 'My patience today', 'Short', 'Endless'),
    table(12, 'Practice log', ['Situation', 'What I did instead', 'How it went'], 5),
  ]],
  ['Personal Boundaries Workbook', 'See, sort and set your boundaries', 'blank', () => [
    header('date'),
    panels(12, 'In my life right now', ['Healthy boundaries', 'Unhealthy boundaries'], 4),
    table(12, 'Porous, rigid or healthy?', ['Porous (too open)', 'Rigid (too closed)', 'Healthy (just right)'], ['With family', 'With friends', 'With a partner', 'At work or school', 'Online'], {}),
    diagram(12, 'Who is close to me?', 'rings', 'Me', ['Closest', 'Friends and family', 'People I know', 'Everyone else']),
    write(6, 'A boundary I want to set', 4),
    write(6, 'How I will say it', 4, '“I am not comfortable with… I would like…”'),
  ]],
  ['Problem-Solving Map', 'Look at a problem from every side', 'blank', () => [
    header('date'),
    diagram(12, 'Problem map', 'hub', 'The problem', ['Option 1', 'Option 2', 'Option 3', 'Option 4', 'Option 5', 'Option 6']),
    table(12, 'Compare the options', ['Advantages', 'Drawbacks', 'Score (1–10)'], ['Option 1', 'Option 2', 'Option 3']),
    write(6, 'What I choose', 3),
    checks(6, 'First steps', 3),
  ]],
]);

category('Goals & focus', [
  ['Goal Planner', 'One goal, broken into steps', 'dotted', () => [
    header('date'),
    write(12, 'My goal', 2),
    write(6, 'Why it matters to me', 4),
    write(6, 'How I will know I am there', 4),
    table(12, 'Steps', ['Step', 'By when', tick('Done')], 5),
    write(6, 'What could get in the way?', 3),
    write(6, 'How I will deal with it', 3),
    write(12, 'How I will celebrate', 2),
  ]],
  ['Priority Systems', 'Tiered priorities and an Eisenhower matrix', 'dotted', () => [
    header('date'),
    panels(12, 'Priorities', ['High', 'Medium', 'Low'], 5),
    panels(12, 'Eisenhower matrix', ['Do now: urgent and important', 'Schedule: important, not urgent', 'Delegate: urgent, not important', 'Drop: neither'], 5),
  ]],
  ['Focus Plan', 'One task, five sub-tasks and a schedule', 'dotted', () => [
    header('date'),
    write(12, 'What I will focus on', 2),
    checks(6, 'Five sub-tasks', 5),
    hours(6, 'Focus schedule', 8, 17),
    write(6, 'What I will put away', 3),
    write(6, 'My reward', 3),
  ]],
  ['Distraction Tracker', 'Find out what pulls you away', 'dotted', () => [
    header('date'),
    table(12, 'Distractions', ['Time', 'What I was doing', 'What distracted me', 'How long', 'What I can change'], 7),
    counter(6, 'Focus sessions finished', 'star', 8),
    rate(6, 'My focus today', 'Scattered', 'Sharp'),
  ]],
  ['Procrastination Tracker', 'Look at what you put off, and why', 'dotted', () => [
    header('date'),
    table(12, 'What I am putting off', ['Task', 'Why I avoid it', 'Smallest first step', tick('Started')], 5),
    checks(6, 'The usual reasons', ['It feels too big', 'I don’t know where to start', 'I want it to be perfect', 'It is boring', 'I am tired', 'I am afraid to fail']),
    write(6, 'What I would tell a friend', 5),
  ]],
  ['Root-Cause Brain Dump', 'Empty your head, then ask why', 'lined', () => [
    header('date'),
    write(12, 'Everything on my mind', 9, 'Write without stopping or sorting.'),
    steps(12, 'Ask why', [
      ['What is the main thing?', 'Pick the one that weighs the most.'],
      ['Why is that?', ''], ['And why is that?', ''], ['What is underneath?', ''],
      ['What can I do about the cause?', ''],
    ]),
  ]],
  ['Home Organization', 'Put things back, and declutter room by room', 'dotted', () => [
    header('date'),
    table(12, 'Put things back', ['Item', 'Where it is', 'Where it belongs', tick('Done')], 6),
    checks(4, 'Kitchen', ['Counter', 'Fridge', 'Cupboards', 'Drawers']),
    checks(4, 'Bedroom', ['Bedside table', 'Wardrobe', 'Under the bed', 'Laundry']),
    checks(4, 'Bathroom', ['Cabinet', 'Shower', 'Towels', 'Old products']),
    checks(4, 'Living room', ['Table', 'Shelves', 'Cables', 'Cushions']),
    checks(4, 'Desk', ['Papers', 'Drawers', 'Pens', 'Computer files']),
    checks(4, 'Entrance', ['Shoes', 'Coats', 'Bags', 'Post']),
  ]],
]);

category('Mindset & reflection', [
  ['Mindset Reframing', 'From a fixed to a growth mindset', 'dotted', () => [
    header('date'),
    panels(12, 'Two ways to see it', ['Fixed mindset: “I can’t…”', 'Growth mindset: “I can’t yet, but…”'], 7),
    table(12, 'Try another sentence', ['I can tell myself…'], ['I’m not good at this', 'I give up', 'I made a mistake', 'It’s too hard', 'They are better than me'], { rowHeader: 'Instead of…', labelWidth: 'narrow' }),
    write(12, 'Something I could not do a year ago', 3),
  ]],
  ['Self-Esteem Audit', 'Ten words, strengths, and put-downs that aren’t true', 'dotted', () => [
    header('date'),
    checks(6, 'Ten words that describe me', 10, 2),
    rate(6, 'How I feel about myself today', 'Low', 'Great'),
    panels(12, 'An honest look', ['My strengths', 'What I find hard'], 5),
    table(12, 'Put-downs that are not true', ['What I have been told or tell myself', 'Why it is not true'], 4),
    write(12, 'Something I like about myself', 3),
  ]],
  ['Ideal Day & Dreams', 'Picture the life you would love', 'lined', () => [
    header(),
    panels(12, 'My ideal day', ['Morning', 'Afternoon', 'Evening'], 6),
    write(6, 'Where am I, and who is with me?', 4),
    write(6, 'How do I feel?', 4),
    checks(6, 'Dreams, big and small', 6),
    write(6, 'One thing I can bring into this week', 6),
  ]],
  ['20 Personal Reflection Questions', 'Twenty questions and a worksheet to go deeper', 'blank', () => [
    header('date'),
    table(12, 'Questions', ['My answer'], REFLECTION_QUESTIONS.map((question, i) => `${i + 1}. ${question}`), { labelWidth: 'wide' }),
    write(12, 'The answer that surprised me', 4),
    write(6, 'What I want to keep', 4),
    write(6, 'What I want to change', 4),
  ]],
]);

category('Health & habits', [
  ['Medication Tracker', 'Medicines, doses and a week of ticks', 'dotted', () => [
    header('date'),
    table(12, 'Medication', ['Medicine', 'Dose', 'Time', tick(...WEEK)], 6),
    write(6, 'Side effects', 4),
    write(6, 'Questions for my doctor or pharmacist', 4),
  ]],
  ['Vitamins & Supplements', 'What you take, and when you took it', 'dotted', () => [
    header('date'),
    table(12, 'Vitamins and supplements', ['Name', 'Amount', tick(...WEEK)], 7),
    checks(6, 'To buy', 4),
    write(6, 'Notes', 5),
  ]],
  ['Doctor Visits', 'Prepare for a visit and remember what was said', 'lined', () => [
    header('date'),
    table(12, 'Appointments', ['Date', 'Doctor', 'Reason', 'Outcome', 'Follow-up'], 4),
    write(6, 'Symptoms to mention', 5),
    checks(6, 'Questions to ask', 5),
    write(12, 'What the doctor said', 5),
  ]],
  ['Habit Tracker', 'Tick off your habits through the week', 'dotted', () => [
    header('date'),
    table(12, 'This week', ['Habit', tick(...WEEK)], 9),
    write(6, 'What went well', 3),
    write(6, 'What I will adjust', 3),
  ]],
  ['6 Healthy Habits', 'Six basics, every day of the week', 'dotted', () => [
    header('date'),
    table(12, 'Six healthy habits', [tick(...WEEK)], ['Drink enough water', 'Move for 30 minutes', 'Eat fruit and vegetables', 'Sleep 7 to 9 hours', 'Time without screens', 'Connect with someone'], { rowHeader: 'Habit', labelWidth: 'wide' }),
    write(6, 'The easiest one', 3),
    write(6, 'The one that needs more care', 3),
  ]],
  ['Water Tracker', 'Eight glasses a day for a week', 'dotted', () => [
    header('date'),
    ...['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((day) => counter(6, day, 'glass', 8)),
    write(6, 'Notes', 2),
  ]],
  ['Skin Care Routine', 'Morning and evening steps, and weekly extras', 'dotted', () => [
    header('date'),
    table(12, 'Morning', ['Product', tick(...WEEK)], ['Cleanser', 'Toner', 'Serum', 'Moisturiser', 'Sunscreen'], { rowHeader: 'Step' }),
    table(12, 'Evening', ['Product', tick(...WEEK)], ['Make-up remover', 'Cleanser', 'Treatment', 'Moisturiser'], { rowHeader: 'Step' }),
    checks(6, 'Weekly extras', ['Exfoliate', 'Face mask', 'Wash brushes', 'Change pillowcase']),
    write(6, 'How my skin feels', 4),
  ]],
  ['30-Day Mental Health Challenge', 'A small act of care every day', 'blank', () => [
    header(), challenge('30 days of small care', 30, MENTAL_HEALTH_DAYS), write(12, 'What I want to keep doing', 3),
  ]],
  ['30-Day Meditation Tracker', 'From two quiet minutes to fifteen', 'blank', () => [
    header(),
    challenge('30 days of meditation', 30, Array.from({ length: 30 }, (_, i) => `${[2, 3, 5, 8, 10, 15][Math.floor(i / 5)]} minutes`)),
    write(6, 'What I notice', 4),
    write(6, 'What helps me sit down', 4),
  ]],
  ['30-Day Yoga Tracker', 'A pose or a rest for every day', 'blank', () => [
    header(), challenge('30 days of yoga', 30, YOGA_DAYS), write(12, 'How my body feels', 3),
  ]],
  ['12-Day Social Media Detox', 'Loosen the grip of the feed in twelve steps', 'blank', () => [
    header(),
    challenge('12-day detox', 12, DETOX_DAYS),
    write(6, 'How I felt before', 4),
    write(6, 'How I feel now', 4),
  ]],
]);

category('Reference & notes', [
  ['Feeling Wheel & Vocabulary', 'Find the word for what you feel', 'blank', () => [
    reference(12, 'wheel'), reference(12, 'feelings'),
  ]],
  ['Self-Love Affirmations & Mirror Guide', 'Kind sentences, and how to practise them', 'blank', () => [
    header(), reference(12, 'affirmations'), reference(12, 'mirror'), write(12, 'My own affirmations', 5),
  ]],
  ['Concentration Tips', 'Set up, stay with it, and rest', 'blank', () => [
    header(), reference(12, 'tips'), checks(6, 'Tips I want to try', 4), write(6, 'What works for me', 5),
  ]],
  ['Open Notes', 'A title and plenty of lines', 'blank', () => [header('date'), write(12, '', 32)]],
]);

export const TEMPLATES = templates;

/* ---------- Using and saving templates ---------- */

/** Everything a new page takes from a template, with fresh ids and today's date. */
export function pageFromTemplate(template) {
  const { title, category: name, paperStyle } = template;
  const source = template.build
    ? createPage({ title, category: name, paperStyle, blocks: template.build() })
    : template;
  const { description: _description, ...page } = copyPage(source);
  page.blocks.forEach(startBlock);
  return page;
}

/** A page as a custom template. Unless `keepWriting`, only the layout, stickers and list texts stay. */
export function templateFromPage(page, title, keepWriting) {
  // Fresh ids, because ids are unique across the whole journal file.
  const template = { ...copyPage(page), id: newId('tpl'), title };
  if (!keepWriting) template.blocks = template.blocks.map(blankBlock);
  return template;
}
