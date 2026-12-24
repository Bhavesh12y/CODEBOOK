import type { Line, Speech } from './types';

/** Alpha's mood: drives the face, colour and animation. */
export type Mood =
  | 'idle'
  | 'watching'
  | 'thinking'
  | 'happy'
  | 'excited'
  | 'proud'
  | 'confused'
  | 'worried'
  | 'sad'
  | 'sleepy'
  | 'talking';

export function say(line: Line, speech: Speech): string {
  return line[speech];
}

/** Pick one line at random so Alpha does not repeat itself. */
export function pick(lines: Line[], speech: Speech): string {
  return lines[Math.floor(Math.random() * lines.length)][speech];
}

export const LINES = {
  welcome: {
    en: "Hi, I'm **Alpha**! Read on the left, practise on the right, and ask me anything down here.",
    hi: 'Hi, main **Alpha** hoon! Left mein padh, right mein practice kar, aur kuch bhi poochna ho to yahan pooch.',
  },
  runSuccess: [
    { en: 'It ran! Look at the output below.', hi: 'Chal gaya! Neeche output dekh.' },
    { en: 'Smooth run. Try changing something and run again!', hi: 'Ekdum smooth. Kuch badal ke dobara chala ke dekh!' },
    { en: 'Works! Can you predict what happens if you change a number?', hi: 'Kaam kar raha hai! Number badlega to kya hoga, guess kar sakta hai?' },
  ],
  runError: [
    { en: "Hmm, something went wrong. Let's look at it together.", hi: 'Hmm, kuch gadbad hai. Chal saath mein dekhte hain.' },
    { en: 'Errors are normal — every coder sees them. Here is a clue:', hi: 'Errors normal hain — har coder ko aate hain. Ye raha clue:' },
  ],
  challengePass: [
    { en: 'All tests passed! You nailed it! 🎉', hi: 'Saare tests pass! Kya baat hai! 🎉' },
    { en: 'Perfect! That is exactly right. 🥳', hi: 'Perfect! Bilkul sahi. 🥳' },
  ],
  challengeFail: [
    { en: 'Close! Compare your output with the expected one.', hi: 'Kareeb hai! Apna output expected wale se milake dekh.' },
    { en: 'Not yet. Check the first test that failed.', hi: 'Abhi nahi. Pehla fail hua test dekh.' },
  ],
  stuck: {
    en: 'You have tried a few times. Want a hint? Ask me, or press **Hint**.',
    hi: 'Kaafi try kar liya. Hint chahiye? Mujhse pooch, ya **Hint** daba.',
  },
  sleepy: { en: 'Zzz… press Run when you are ready!', hi: 'Zzz… ready ho to Run daba!' },
  wake: { en: "Oh, you're back! Let's continue.", hi: 'Arre, aa gaya! Chal aage badhte hain.' },
  askRunFirst: { en: 'Run your code first, then I can tell you what happened.', hi: 'Pehle code run kar, phir main bataunga kya hua.' },
  noChallenge: {
    en: 'There is no challenge open. Press **Start challenge** on a "Your turn" card first.',
    hi: 'Koi challenge khula nahi hai. Pehle "Your turn" card pe **Start challenge** daba.',
  },
  noMoreHints: {
    en: 'That was the last hint. You can ask for the **solution** — but try once more first!',
    hi: 'Ye aakhri hint tha. Chahe to **solution** maang le — par ek baar aur try kar!',
  },
  solution: { en: 'Here is one way to solve it. Read it, then type it yourself — that is how it sticks.', hi: 'Ye raha ek tareeka. Padh, phir khud type kar — tabhi yaad rehta hai.' },
  unknown: {
    en: "I don't know that one yet. Try asking about this topic, an error, or a word like *loop* or *array*.",
    hi: 'Ye mujhe abhi nahi pata. Is topic ke baare mein, kisi error ke baare mein, ya *loop* / *array* jaise word ke baare mein pooch.',
  },
  greet: { en: 'Hey! What do you want to learn?', hi: 'Hey! Kya seekhna hai?' },
  thanks: { en: 'Anytime! Keep going 💪', hi: 'Koi baat nahi! Lage reh 💪' },
  aiThinking: { en: 'Let me think…', hi: 'Ruk, sochta hoon…' },
} satisfies Record<string, Line | Line[]>;

export function bracketLine(open: string, line: number, speech: Speech): string {
  const close = open === '(' ? ')' : open === '[' ? ']' : '}';
  return speech === 'hi'
    ? `Line ${line} pe \`${open}\` khula hai, band (\`${close}\`) karna bhool gaya kya?`
    : `The \`${open}\` on line ${line} is never closed. Missing a \`${close}\`?`;
}

export function extraCloserLine(close: string, line: number, speech: Speech): string {
  return speech === 'hi'
    ? `Line ${line} pe ek extra \`${close}\` hai — uska khulne wala bracket nahi mila.`
    : `Line ${line} has an extra \`${close}\` with nothing to close.`;
}

export function stringLine(line: number, speech: Speech): string {
  return speech === 'hi'
    ? `Line ${line} pe quote (\`"\`) khula reh gaya — text ko band karna hai.`
    : `The text on line ${line} has no closing quote (\`"\`).`;
}
