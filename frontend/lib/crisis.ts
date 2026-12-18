// Words that say someone may be thinking of ending their life or hurting
// themselves, in English, Hindi and Hindi in English letters. Checked on
// the device as they write, only to show the helpline card
// (components/helpline-card.tsx): nothing is sent or counted. No imports,
// so it's tested directly (tests/crisis.test.mjs).

const NOT = "(?:don'?t|do not|didn'?t|can'?t|cannot|can not|never)";

const PATTERNS: RegExp[] = [
  // English
  /\bsuicid(?:e|al)\b/,
  /\b(?:kill|killing|hang|hanging|shoot|drown|poison) my ?self\b/,
  /\b(?:end|ending|take|taking) my (?:own )?life\b(?! (?:in|to|into|back|forward|seriously|one|for granted|as)\b)/,
  /\bend(?:ing)? it all\b/,
  /\b(?:want|wanna|wanted|ready|going|like|feel like|thinking (?:of|about)) (?:to )?(?:die|dying)\b(?! (?:of laughter|laughing))/,
  /\bwish (?:i|that i) (?:was|were|had) (?:dead|never (?:been )?born)\b/,
  /\bbetter off (?:dead|without me)\b/,
  /\b(?:i should be|rather be|want to be) dead\b/,
  new RegExp(`\\b${NOT} (?:really )?(?:want|wanna|wish) (?:to )?(?:live|be alive|exist|be here|wake up)(?: (?:any ?more|again|ever))?\\s*(?:$|[.,!?;\\n]|\\band\\b|\\bany|\\bnow\\b)`),
  /\b(?:no|any) (?:reason|point) (?:to live|in living|of living|living|in being alive)\b/,
  /\b(?:life is(?:n'?t| not)|not) worth living\b/,
  /\b(?:tired|sick|done) (?:of|with) (?:living|being alive)\b/,
  /\b(?:hurt|hurting|harm|harming|cut|cutting|burn|burning) my ?self\b/,
  /\bself[ -]?harm/,
  /\boverdos(?:e|ing)\b/,
  // Hindi in English letters
  /\b(?:khud ?ku?sh?i|khudkhushi|aa?tma ?hatya)\b/,
  /\bmarna? (?:hi )?(?:chah|hai mujhe|he mujhe)/,
  /\bmujhe (?:ab )?(?:mar ?na|mar ?ja+na) (?:hi )?(?:hai|he|h)\b/,
  /\bmar ?ja+(?:na|ne|u|un|oon|o+n) (?:hi )?(?:chah|ka m|ka d|hai|mai|main|to|behtar|accha|acha)/,
  /\b(?:main|mai|mein|me|kaash|kash) (?:bas |hi )?mar ?ja+(?:u|un|oon|on)\b/,
  /\bmarne (?:ka|ki|ko) (?:man|mann|dil|ichh?a|ji|soch)/,
  /\bjee?na (?:hi )?(?:nahi|nahin|nhi|nai)\b/,
  /\b(?:nahi|nahin|nhi|nai) jee?na\b/,
  /\bjee?ne (?:ka|ki) (?:man|mann|dil|ichh?a|ji) (?:hi )?(?:nahi|nahin|nhi|nai)\b/,
  /\bkhud ?ko (?:khatam|khatm|maar|nuksa+n|chot|hurt)/,
  /\bapni ja+n (?:le|de)/,
  /\b(?:apni )?zindagi (?:ko )?(?:khatam|khatm) kar/,
  // Hindi
  /आत्म ?हत्या|(?:खु|ख़ु)द ?कुशी|सुसाइड/,
  /मरना (?:ही )?चाह|मर जाना (?:ही )?चाह|मुझे (?:अब )?मरना (?:ही )?है/,
  /(?:मैं|काश) (?:बस )?मर जा[ऊउ]/,
  /मरने का (?:मन|दिल|जी)/,
  /जीना (?:ही )?नहीं|नहीं जीना|जीने का (?:मन|दिल|जी) (?:ही )?नहीं/,
  /(?:खुद|ख़ुद) को (?:खत्म|ख़त्म|मार|नुकसान|चोट)/,
  /अपनी जान (?:ले|दे)/,
  /(?:जिंदगी|ज़िंदगी|ज़िन्दगी|जिन्दगी) (?:को )?(?:खत्म|ख़त्म) कर/,
];

/** Whether what's written says someone may be in danger from themselves. */
export function needsHelpline(text: string | null | undefined): boolean {
  if (!text) return false;
  const plain = text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[‘’`´]/g, "'")
    .replace(/[ \t]+/g, " ");
  return PATTERNS.some((pattern) => pattern.test(plain));
}
