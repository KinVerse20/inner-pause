// The five Practice paths — 14 days each. Content first authored by Kinverse
// (lib/practice-data.ts on feature/practice-guided-breathing-mindspace),
// rewritten 17 Dec 2026 in plain, everyday words. Each day's action is the
// task: it shows on its own ("Carry this with you", "Last time you planned
// to:", the reminder's "Did you get to: …?"), so it must make sense without
// the rest of the day. Names follow our Practice philosophy (PRODUCT_FLOW.md
// "Help me become better at something": capabilities, not problems). Each day: intention, check-in prompt, exercise,
// one real-world action, reflection, and the sound for that day.
// Rendered by components/programme-screen.tsx in our design system.

/** Kinverse's sound palette; mapped onto our Pause engine via categoryId. */
export type ProgrammeSound = "rain" | "forest" | "waves" | "wind" | "binaural-focus" | "bilateral-calm" | "mindspace" | "frequency-only";
export type TonePreset = "soft" | "balanced" | "clear";

export type ProgrammeId = 'anxiety' | 'confidence' | 'focus' | 'reactivity' | 'sleep';

export interface ProgrammeDay {
  day: number;
  title: string;
  intention: string;
  checkInPrompt: string;
  exercise: string;
  action: string;
  reflection: string;
  emotionIds: string[];
  sound: ProgrammeSound;
  preset: TonePreset;
  minutes: 5 | 10;
}

export interface Programme {
  id: ProgrammeId;
  title: string;
  subtitle: string;
  description: string;
  icon: string;
  color: string;
  frequencyHz: number;
  chakra: string;
  days: ProgrammeDay[];
}

type DaySeed = Omit<ProgrammeDay, 'day' | 'checkInPrompt' | 'emotionIds' | 'sound' | 'preset' | 'minutes'> & {
  checkInPrompt?: string;
  emotionIds?: string[];
  sound?: ProgrammeSound;
  preset?: TonePreset;
  minutes?: 5 | 10;
};

function days(prompt: string, defaults: Pick<ProgrammeDay, 'emotionIds' | 'sound' | 'preset' | 'minutes'>, seeds: DaySeed[]): ProgrammeDay[] {
  return seeds.map((seed, index) => ({
    day: index + 1,
    checkInPrompt: index === 0 ? prompt : seed.checkInPrompt ?? prompt,
    emotionIds: seed.emotionIds ?? defaults.emotionIds,
    sound: seed.sound ?? defaults.sound,
    preset: seed.preset ?? defaults.preset,
    minutes: seed.minutes ?? defaults.minutes,
    ...seed,
  }));
}

export const programmes: Programme[] = [
  {
    id: 'confidence', title: 'Confidence', subtitle: 'Trust yourself and take small brave steps',
    description: 'Build confidence with kinder self-talk and one small, real step each day.',
    icon: '◇', color: '#d99a21', frequencyHz: 528, chakra: 'Solar plexus',
    days: days('How did self-doubt affect you yesterday?', { emotionIds: ['self-doubt'], sound: 'forest', preset: 'soft', minutes: 5 }, [
      { title: 'Notice the doubt', intention: 'A doubt is a thought, not a fact.', exercise: 'Think of one time you held back. What did you tell yourself?', action: 'When a doubt comes up today, tell yourself: “This is just doubt.”', reflection: 'What did the doubtful voice try to protect you from?' },
      { title: 'Remember your strengths', intention: 'See what you are already good at.', exercise: 'Think of three things you are good at, and one time you used each.', action: 'Use one of your strengths on purpose today.', reflection: 'Which strength felt easiest to believe?' },
      { title: 'Stand tall', intention: 'Feel steadier in your body.', exercise: 'Sit up straight, relax your shoulders and take five slow breaths.', action: 'Walk into one room slowly today, with your shoulders back.', reflection: 'What changed when your body looked more settled?' },
      { title: 'Talk to yourself like a friend', intention: 'Speak to yourself the way you would speak to a friend.', exercise: 'Take one harsh thing you said to yourself and say it more kindly.', action: 'Before one hard task today, say one kind thing to yourself.', reflection: 'Did fair language make action easier?' },
      { title: 'Keep one promise', intention: 'Trust yourself more by doing what you said you would.', exercise: 'Pick one useful task that takes less than ten minutes, and a time to do it.', action: 'Pick one ten-minute task and finish it at the time you set.', reflection: 'How did keeping the promise affect your trust in yourself?', preset: 'balanced' },
      { title: 'Say what you think', intention: 'Let your opinion be heard.', exercise: 'Get one sentence ready that starts with “I think…” or “I’d prefer…”.', action: 'Share your opinion once today, and don’t take it back.', reflection: 'What happened after you spoke?', preset: 'balanced', emotionIds: ['unheard'], sound: 'binaural-focus' },
      { title: 'Look back at your week', intention: 'See how far you have come.', exercise: 'Think back over the last six days. Which task was the hardest to do?', action: 'Give yourself credit for one thing you did this week.', reflection: 'What can you now do that felt harder a week ago?' },
      { title: 'Decide on your own', intention: 'You don’t need everyone to agree.', exercise: 'Think of one small choice you usually ask others about.', action: 'Make one small choice today without asking anyone.', reflection: 'What did you learn from deciding for yourself?', preset: 'balanced' },
      { title: 'Say no once', intention: 'Your time and needs matter.', exercise: 'Think of one thing you need to say no to, or ask more time for.', action: 'Say no to one thing today, or ask for more time.', reflection: 'How did it feel to protect your limit?', emotionIds: ['powerlessness'] },
      { title: 'Ask for what you need', intention: 'Your needs are worth saying out loud.', exercise: 'Write one simple request, without saying sorry.', action: 'Ask one person clearly for something you need.', reflection: 'Was the response different from what you feared?', preset: 'balanced', emotionIds: ['unheard'] },
      { title: 'Start before you feel ready', intention: 'Confidence often comes after you start.', exercise: 'Think of one task you keep putting off until you feel sure.', action: 'Take the first small step on a task you have been putting off.', reflection: 'What became clearer after beginning?', preset: 'clear', sound: 'binaural-focus' },
      { title: 'Bounce back from a mistake', intention: 'A mistake is something you did, not who you are.', exercise: 'Finish this line: “I made a mistake, and I can still…”', action: 'Fix, retry or learn one thing from a recent mistake.', reflection: 'What remains true about you despite the mistake?', preset: 'clear' },
      { title: 'Take a brave step', intention: 'Use the confidence you have built.', exercise: 'Choose one thing that matters to you and feels a little scary.', action: 'Do one thing that feels a little scary, or start it.', reflection: 'What did courage look like in practice?', preset: 'clear', sound: 'binaural-focus', minutes: 10 },
      { title: 'Keep it going', intention: 'Keep what helped you over these two weeks.', exercise: 'Think of three things that changed, and one habit you will keep.', action: 'Put your next brave step in your calendar.', reflection: 'What do you trust yourself to handle now?', preset: 'clear', minutes: 10 },
    ]),
  },
  {
    id: 'anxiety', title: 'Uncertainty', subtitle: 'Stay steady when you don’t know what’s next',
    description: 'Calm your body, live with not knowing and focus on what you can do now.',
    icon: '≈', color: '#cf646c', frequencyHz: 396, chakra: 'Root',
    days: days('How did worry affect you yesterday?', { emotionIds: ['anxiety'], sound: 'rain', preset: 'soft', minutes: 5 }, [
      { title: 'Name what is here', intention: 'You can feel worried and still be okay.', exercise: 'Notice three things: the worried thought, where you feel it in your body, and what set it off.', action: 'When worry comes today, say: “Worry is here, and I am okay.”', reflection: 'Where did anxiety show up first?' },
      { title: 'Breathe out longer', intention: 'A longer breath out helps your body slow down.', exercise: 'Breathe in for four counts and out for six. Do this six times.', action: 'In one tense moment today, take two slow, long breaths out.', reflection: 'What changed in your body?' },
      { title: 'Come back to the room', intention: 'Bring your mind back to right now.', exercise: 'Name five things you can see, four you can touch and three you can hear.', action: 'When your thoughts race today, name five things you can see.', reflection: 'Which sense brought you back fastest?' },
      { title: 'What I know, what I guess', intention: 'Worry often guesses what will happen.', exercise: 'Think of one worry. What do you know for sure, and what are you only guessing?', action: 'Today, act on what you know for sure, not on the guess.', reflection: 'How much of the worry was prediction?' },
      { title: 'Do one thing you can control', intention: 'One small action helps you feel less stuck.', exercise: 'Split one worry into what you can change and what you can’t.', action: 'Do one small thing about a worry that is in your control.', reflection: 'Did action reduce the sense of being stuck?', preset: 'balanced' },
      { title: 'Let some things stay unknown', intention: 'You don’t need every answer right away.', exercise: 'Tell yourself: “I can take the next step without knowing everything.”', action: 'Leave one small question unanswered for an hour.', reflection: 'What happened when you did not resolve it?', preset: 'balanced', sound: 'bilateral-calm' },
      { title: 'Find what calms you', intention: 'Know what helps you feel steady.', exercise: 'Think of three people, places or things that help you feel calm.', action: 'Spend some time with a person, place or thing that calms you.', reflection: 'Which anchor helped most?' },
      { title: 'Make the worry clear', intention: 'A clear worry is easier to handle.', exercise: 'Finish two lines: “I’m worried that…” and “If it happens, I could…”', action: 'Make one simple plan for a worry, then stop thinking about it.', reflection: 'Did specificity change the size of the worry?' },
      { title: 'Wait before asking', intention: 'You can handle not knowing for a while.', exercise: 'Think of one question you keep asking others to feel better.', action: 'Next time you want to ask that question, wait thirty minutes.', reflection: 'What did you learn while waiting?', preset: 'balanced' },
      { title: 'Move it out', intention: 'Moving your body helps worry settle.', exercise: 'Walk, stretch or shake out your arms and legs for three minutes.', action: 'Before one hard moment today, move your body for a minute or two.', reflection: 'Where did your body feel lighter?', sound: 'bilateral-calm' },
      { title: 'Take a small step', intention: 'Do a little of what worry makes you avoid.', exercise: 'Pick one thing you have been avoiding. What would five minutes of it look like?', action: 'Do five minutes of something you have been avoiding.', reflection: 'Was anticipation harder than the action?', preset: 'clear' },
      { title: 'Be kind to yourself', intention: 'Speak to yourself gently when you are worried.', exercise: 'Write one sentence you would have liked to hear the last time you were worried.', action: 'When worry comes today, say your kind sentence to yourself.', reflection: 'Which words felt believable?', preset: 'clear' },
      { title: 'Ride the wave', intention: 'Worry rises and then falls, if you let it.', exercise: 'Watch a small worry for ninety seconds and keep breathing normally.', action: 'Stay a little longer in one safe moment that feels uncomfortable.', reflection: 'How did the wave change over time?', preset: 'clear', sound: 'bilateral-calm', minutes: 10 },
      { title: 'Make your calm plan', intention: 'Keep what helped you most.', exercise: 'Pick the three things from these two weeks that helped you most.', action: 'Write down when and where you will use your three calm tools.', reflection: 'What can you now do when anxiety arrives?', preset: 'clear', minutes: 10 },
    ]),
  },
  {
    id: 'focus', title: 'Focus', subtitle: 'Pay attention and finish what matters',
    description: 'Clear distractions, stay with one task and come back quickly when your mind drifts.',
    icon: '◎', color: '#347cc2', frequencyHz: 852, chakra: 'Third eye',
    days: days('How did distractions affect you yesterday?', { emotionIds: ['confusion'], sound: 'wind', preset: 'balanced', minutes: 5 }, [
      { title: 'Notice what pulls you away', intention: 'First, see what distracts you.', exercise: 'Think of the three things that distracted you most yesterday.', action: 'Each time something distracts you today, just notice it.', reflection: 'Which distraction had the strongest pull?' },
      { title: 'Pick one thing', intention: 'Give your attention one clear goal.', exercise: 'Decide the one thing that matters most today.', action: 'Work only on your most important task for ten minutes.', reflection: 'Did one clear target reduce friction?', sound: 'binaural-focus' },
      { title: 'Clear your space', intention: 'A clear space helps you focus.', exercise: 'Put away three things that distract you, on your desk or on your phone.', action: 'Keep your phone away during one work session today.', reflection: 'Which removal helped most?' },
      { title: 'Make starting easy', intention: 'A small start makes work easier.', exercise: 'Think of a first step for your task that takes under two minutes.', action: 'Do a two-minute first step on a task you have been delaying.', reflection: 'What changed once you began?' },
      { title: 'Focus for fifteen minutes', intention: 'Practise staying with one task.', exercise: 'Pick one task and set a timer for fifteen minutes.', action: 'Work on one task for fifteen minutes with a timer on.', reflection: 'How many times did you return?', sound: 'binaural-focus' },
      { title: 'Save thoughts for later', intention: 'You don’t have to follow every thought.', exercise: 'Keep a “later” note next to you while you work.', action: 'When a thought pulls you away, write it in a “later” note and go back.', reflection: 'Did parking thoughts make returning easier?' },
      { title: 'Look back at your week', intention: 'Learn when you focus best.', exercise: 'Think of when and where you focused best this week.', action: 'Work today at the time or place where you focus best.', reflection: 'What is your best focus condition?' },
      { title: 'Finish one small thing', intention: 'Finishing gives you energy.', exercise: 'Pick one unfinished task that takes under fifteen minutes.', action: 'Finish one small task before you start anything new.', reflection: 'How did completion affect your energy?' },
      { title: 'Guard your focus time', intention: 'Treat your focus time as important.', exercise: 'Pick twenty minutes today, and tell people you are busy then.', action: 'Spend twenty minutes on one task, with no messages and no switching.', reflection: 'What tried to interrupt the boundary?', sound: 'binaural-focus' },
      { title: 'Come back gently', intention: 'When your mind drifts, just come back.', exercise: 'Tell yourself: “Noticing is coming back.”', action: 'Each time your mind drifts today, gently come back to your task.', reflection: 'Did kindness shorten the distraction?' },
      { title: 'Use your best hours', intention: 'Do hard work when your mind is clearest.', exercise: 'Think of the time of day when you focus best.', action: 'Do one important task at your best time of day.', reflection: 'Was the task easier at the right time?', preset: 'clear' },
      { title: 'Focus a little longer', intention: 'Build your focus step by step.', exercise: 'Plan one task to work on for twenty-five minutes.', action: 'Work on one task for twenty-five minutes, with your “later” note nearby.', reflection: 'What helped you stay?', preset: 'clear', sound: 'binaural-focus', minutes: 10 },
      { title: 'Finish what matters', intention: 'Use your focus for something important.', exercise: 'Choose the next clear step of something that matters to you.', action: 'Work on one important task until its next step is done.', reflection: 'What did sustained attention make possible?', preset: 'clear', minutes: 10 },
      { title: 'Make your focus routine', intention: 'Keep what helps you focus.', exercise: 'Choose a place, a time, a sound and a first step for your focus sessions.', action: 'Put your next three focus sessions in your calendar.', reflection: 'What is your personal signal that focus is beginning?', preset: 'clear', sound: 'binaural-focus', minutes: 10 },
    ]),
  },
  {
    id: 'reactivity', title: 'Emotional Regulation', subtitle: 'Pause before you react',
    description: 'Notice when you’re getting upset, calm your body and respond the way you want to.',
    icon: '⌁', color: '#8b5ac8', frequencyHz: 639, chakra: 'Heart',
    days: days('How did a strong feeling, like anger or hurt, affect you yesterday?', { emotionIds: ['frustration'], sound: 'waves', preset: 'soft', minutes: 5 }, [
      { title: 'See how it starts', intention: 'Learn the first signs before you react.', exercise: 'Think of a time you reacted strongly. What set it off, and what did you feel in your body?', action: 'Notice the first sign you are getting upset today, like a tight jaw or a fast heartbeat.', reflection: 'What was the first signal?' },
      { title: 'Pause with your body', intention: 'Your body can help you pause.', exercise: 'Unclench your jaw, drop your shoulders and take one slow breath.', action: 'Before you reply to someone today, relax your jaw and shoulders and take one breath.', reflection: 'Did the pause change your next action?', sound: 'bilateral-calm' },
      { title: 'Name the feeling', intention: 'Naming a feeling makes it easier to handle.', exercise: 'Which word fits best: angry, hurt, scared, ashamed, frustrated or overwhelmed?', action: 'When a strong feeling comes today, name it in your head before you act.', reflection: 'Was another feeling underneath the first one?' },
      { title: 'Feel it, then choose', intention: 'You can feel angry and still choose what you do.', exercise: 'Finish this line: “I feel ___, and I can choose to ___.”', action: 'When you are upset today, choose one reply that calms things down.', reflection: 'What choice became available?' },
      { title: 'Take a short break', intention: 'A short break lets the feeling cool down.', exercise: 'Get one sentence ready, like: “Give me ten minutes, then let’s talk.”', action: 'If a talk gets heated today, ask for a ten-minute break.', reflection: 'What changed during the break?', preset: 'balanced' },
      { title: 'Find what you need', intention: 'A strong feeling often hides a need.', exercise: 'Ask yourself: did I need respect, safety, clarity, rest or closeness?', action: 'Tell someone what you need, without blaming them.', reflection: 'Which need was most important?', emotionIds: ['unheard'], sound: 'bilateral-calm' },
      { title: 'Look back kindly', intention: 'Learn from what happened without blaming yourself.', exercise: 'Think of one time you reacted. What happened, without calling yourself names?', action: 'Choose one thing you will do differently next time.', reflection: 'What can you learn without excusing harm?' },
      { title: 'Check your first thought', intention: 'Your first idea about why something happened may be wrong.', exercise: 'Think of one thing that upset you. Find two other reasons it might have happened.', action: 'Before you assume, ask one question to understand.', reflection: 'Did another explanation fit?' },
      { title: 'Slow down your words', intention: 'Speaking slowly keeps things calm.', exercise: 'Say one hard sentence at half your usual speed.', action: 'In one tense talk today, speak more slowly.', reflection: 'How did pace affect the interaction?', preset: 'balanced', emotionIds: ['anger'] },
      { title: 'Make it right', intention: 'Saying sorry quickly builds trust.', exercise: 'Get ready to say: “I reacted strongly. What I meant was…”', action: 'If you reacted badly to someone, go back and make it right.', reflection: 'What became possible after repair?', emotionIds: ['hurt'] },
      { title: 'Stay calm and firm', intention: 'You can be clear without being harsh.', exercise: 'Write one limit you need, in a short, calm sentence.', action: 'Say your limit calmly, and repeat it if needed, without arguing.', reflection: 'Could you be clear without becoming harsh?', preset: 'clear' },
      { title: 'Wait before you react', intention: 'The urge to react passes if you wait.', exercise: 'Notice a small urge to react for ninety seconds, without acting on it.', action: 'Wait until you feel calm before you reply to one message.', reflection: 'How did the urge change?', preset: 'clear', sound: 'bilateral-calm', minutes: 10 },
      { title: 'Be who you want to be', intention: 'Let what matters to you guide how you respond.', exercise: 'Name one quality you want to show, like patience, honesty or kindness.', action: 'Show patience, honesty or kindness in one hard moment today.', reflection: 'Did your action match your value?', preset: 'clear' },
      { title: 'Make your calm plan', intention: 'Keep your best tools ready.', exercise: 'Write your three early warning signs and three things that calm you.', action: 'Keep your calm plan somewhere easy to find, like your phone.', reflection: 'What will you do first when activation rises?', preset: 'clear', sound: 'bilateral-calm', minutes: 10 },
    ]),
  },
  {
    id: 'sleep', title: 'Rest', subtitle: 'Help your mind and body let go into sleep',
    description: 'Build a calm evening routine, quiet your mind and worry less about bad nights.',
    icon: '☾', color: '#6656c9', frequencyHz: 963, chakra: 'Crown',
    days: days('How did sleep trouble affect you last night?', { emotionIds: ['overthinking'], sound: 'rain', preset: 'soft', minutes: 10 }, [
      { title: 'Notice your nights', intention: 'Learn your sleep pattern, without judging it.', exercise: 'Think of when you went to bed, when you woke up and what kept you awake.', action: 'Choose one wake-up time and keep to it tomorrow.', reflection: 'What pattern did you notice?' },
      { title: 'End the day clearly', intention: 'Give your day a clear ending.', exercise: 'Pick one simple signal: dim the lights, wash your face or change clothes.', action: 'Do your end-of-day signal thirty minutes before bed.', reflection: 'Did your body notice the transition?' },
      { title: 'Empty your mind', intention: 'Put your thoughts on paper so you can rest.', exercise: 'Write down every task or worry that keeps going round in your head.', action: 'Before bed, write your worries down, then close the notebook.', reflection: 'What became quieter after writing?' },
      { title: 'Wind down earlier', intention: 'A quiet half hour helps you sleep.', exercise: 'Pick one thing that keeps you awake, like your phone or TV.', action: 'Stop using your phone or TV thirty minutes earlier tonight.', reflection: 'What did you do with the quieter time?' },
      { title: 'Relax your body', intention: 'Let go of tension you may not notice.', exercise: 'Relax your feet, legs, stomach, shoulders, jaw and eyes, one by one.', action: 'In bed tonight, relax each part of your body, from your feet to your eyes.', reflection: 'Where were you holding the most tension?', sound: 'bilateral-calm' },
      { title: 'Don’t force sleep', intention: 'Resting is enough. Sleep will come.', exercise: 'Tell yourself: “I don’t have to force sleep. I can just rest.”', action: 'If you keep checking the time tonight, tell yourself: “I can just rest.”', reflection: 'Did less pressure change the experience?' },
      { title: 'Look back at your week', intention: 'Keep what helps you sleep.', exercise: 'Think of your two calmest evenings. What did you do before bed?', action: 'Tonight, repeat one thing that helped you sleep this week.', reflection: 'What is becoming your strongest sleep cue?' },
      { title: 'Breathe slowly', intention: 'Slow breathing helps your body settle.', exercise: 'Take six gentle breaths, breathing out a little longer than you breathe in.', action: 'After you turn off the light, take six slow breaths.', reflection: 'What changed in your body?', sound: 'bilateral-calm' },
      { title: 'Make your room restful', intention: 'Your room can help you sleep.', exercise: 'Check your room for light, noise, heat and clutter.', action: 'Fix one thing in your room before bed, like the light or the noise.', reflection: 'Which environmental change mattered?' },
      { title: 'If you can’t sleep', intention: 'Have a calm plan for nights you lie awake.', exercise: 'Choose something quiet to do in low light if you can’t sleep.', action: 'If you can’t sleep tonight, do something quiet, then go back to bed when sleepy.', reflection: 'Did having a plan reduce worry?' },
      { title: 'Leave tomorrow for tomorrow', intention: 'Tomorrow’s work can wait until morning.', exercise: 'Write tomorrow’s first task and the time you will start it.', action: 'When you think about tomorrow in bed, remind yourself it’s written down.', reflection: 'Which thought was hardest to release?' },
      { title: 'Keep a steady routine', intention: 'Regular times help you sleep better.', exercise: 'Choose a bedtime within a half-hour window.', action: 'Go to bed within your bedtime window tonight, and wake at your usual time.', reflection: 'How did rhythm affect the night?', preset: 'balanced' },
      { title: 'Build your bedtime routine', intention: 'Put together what works best.', exercise: 'Put your three best bedtime habits into one twenty-minute routine.', action: 'Do your full twenty-minute bedtime routine tonight.', reflection: 'Which part most clearly signalled rest?', sound: 'bilateral-calm' },
      { title: 'Keep resting well', intention: 'Plan for good nights and hard ones.', exercise: 'Write your usual routine, and a short one for difficult nights.', action: 'Plan your bedtime routine for the next three nights.', reflection: 'What can you do consistently without forcing sleep?', preset: 'balanced' },
    ]),
  },
];

export function getProgramme(id: ProgrammeId) {
  const issue = programmes.find(item => item.id === id);
  if (!issue) throw new Error(`Unknown practice issue: ${id}`);
  return issue;
}

export function findProgramme(id: string): Programme | undefined {
  return programmes.find((programme) => programme.id === id);
}
