/** reference_content.js: the text of the reference cards. One item per line, so it is easy to edit. */

/** Feeling wheel: [core feeling, colour, [[related feeling, [closer words]], ...]]. */
export const FEELING_WHEEL = [
  ['Happy', '#f3cd68', [
    ['Joyful', ['Playful', 'Delighted']],
    ['Proud', ['Capable', 'Respected']],
    ['Hopeful', ['Eager', 'Inspired']],
    ['Grateful', ['Touched', 'Thankful']],
  ]],
  ['Calm', '#9ccbab', [
    ['Safe', ['Trusting', 'Secure']],
    ['Content', ['Satisfied', 'At ease']],
    ['Loved', ['Cared for', 'Included']],
    ['Rested', ['Refreshed', 'Clear']],
  ]],
  ['Sad', '#94b3da', [
    ['Lonely', ['Left out', 'Distant']],
    ['Hurt', ['Let down', 'Wounded']],
    ['Low', ['Empty', 'Heavy']],
    ['Guilty', ['Ashamed', 'Sorry']],
  ]],
  ['Afraid', '#b7a3d9', [
    ['Anxious', ['Worried', 'On edge']],
    ['Insecure', ['Unsure', 'Small']],
    ['Overwhelmed', ['Swamped', 'Frozen']],
    ['Exposed', ['Judged', 'Helpless']],
  ]],
  ['Angry', '#ea9a94', [
    ['Frustrated', ['Stuck', 'Impatient']],
    ['Annoyed', ['Irritated', 'Bothered']],
    ['Resentful', ['Bitter', 'Jealous']],
    ['Mistreated', ['Used', 'Betrayed']],
  ]],
  ['Tired', '#c9b79f', [
    ['Drained', ['Worn out', 'Sleepy']],
    ['Bored', ['Restless', 'Flat']],
    ['Numb', ['Detached', 'Foggy']],
    ['Stressed', ['Rushed', 'Tense']],
  ]],
];

const section = (title, ...lines) => ({ title, text: lines.join('\n') });
const words = (title, list) => ({ title, text: list.split(', ').join('\n') });

/** Starting text for each kind of card: [title, sections]. */
export const REFERENCE_CARDS = {
  wheel: ['Feeling wheel', []],
  feelings: ['List of feelings', [
    words('Happy', 'amused, cheerful, content, delighted, eager, excited, glad, joyful, playful, proud'),
    words('Loved', 'accepted, appreciated, cared for, close, included, safe, supported, tender, trusted, understood'),
    words('Calm', 'at ease, balanced, clear, grounded, patient, peaceful, quiet, relaxed, rested, steady'),
    words('Confident', 'bold, brave, capable, determined, free, hopeful, inspired, motivated, sure, strong'),
    words('Sad', 'blue, disappointed, down, empty, grieving, heavy, homesick, hurt, lonely, tearful'),
    words('Afraid', 'alarmed, anxious, dreading, insecure, nervous, on edge, overwhelmed, panicky, uneasy, worried'),
    words('Angry', 'annoyed, bitter, frustrated, furious, impatient, irritated, jealous, offended, resentful, tense'),
    words('Ashamed', 'awkward, embarrassed, exposed, foolish, guilty, inadequate, judged, regretful, rejected, small'),
    words('Tired', 'bored, detached, drained, flat, foggy, numb, restless, sleepy, stretched, worn out'),
  ]],
  affirmations: ['Self-love affirmations', [
    section('Worth',
      'I am enough as I am today.', 'My worth does not depend on what I get done.',
      'I deserve the kindness I give to others.', 'I am allowed to take up space.'),
    section('Growth',
      'I can do hard things one step at a time.', 'Mistakes are how I learn, not who I am.',
      'I am proud of how far I have come.', 'I can begin again at any moment.'),
    section('Care',
      'Rest is something I need, not something I earn.', 'I can say no and still be a good person.',
      'My feelings are allowed to be here.', 'I listen to my body and treat it gently.'),
  ]],
  mirror: ['Mirror guide', [
    section('How to do it',
      'Stand or sit in front of a mirror and take three slow breaths.',
      'Look into your own eyes, the way you would look at a friend.',
      'Say one affirmation out loud, slowly, using your name.',
      'Notice what comes up without arguing with it.',
      'Say it twice more, then thank yourself for showing up.'),
    section('If it feels awkward',
      'That is normal, and it usually fades with practice.',
      'Choose a sentence you can believe a little, such as “I am learning to like myself”.',
      'Start with thirty seconds.'),
  ]],
  tips: ['Concentration tips', [
    section('Before you start',
      'Decide on one task and write down what “done” looks like.', 'Put your phone in another room.',
      'Clear the desk of everything the task does not need.', 'Have water within reach.'),
    section('While you work',
      'Work for 25 minutes, then rest for 5.', 'Park stray thoughts on paper and return to them later.',
      'If you are stuck, do the smallest next step.', 'Do one thing at a time.'),
    section('Look after your focus',
      'Do demanding work when you have the most energy.', 'Move your body between sessions.',
      'Sleep first: tired minds wander.', 'Notice what pulled you away, without blaming yourself.'),
  ]],
  custom: ['Reference card', [section('Heading', 'Write one point per line.')]],
};
