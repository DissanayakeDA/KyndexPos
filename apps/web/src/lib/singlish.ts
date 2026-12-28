/*
 * Singlish: Sinhala typed with English letters. "seeni 1kg" is written in
 * Sinhala letters as "සීනි 1kg", for the Sinhala names of products.
 *
 * The rules are fixed, so the same letters always give the same Sinhala.
 * People spell Singlish in different ways, so the result is shown as it is
 * typed, to check and correct.
 *
 * - Vowels: a, aa ා, ae ැ, aee ෑ, i, ii or ee ී, u, uu or oo ූ, e,
 *   ei or ea ේ, ai ෛ, o, oe or oa ෝ, au ෞ. Small or capital letters alike.
 * - Consonants sound like they read: k ක, g ග, ch ච, j ජ, t ට, th ත, d ද,
 *   n න, p ප, b බ, m ම, y ය, r ර, l ල, v or w ව, s ස, sh ශ, h හ, f ෆ.
 * - Capitals are other letters: N ණ, L ළ, D ඩ, Sh ෂ. Any other capital is
 *   read as a small letter, so "Kiri" is කිරි.
 * - With h, the breathy letters: kh ඛ, gh ඝ, chh ඡ, jh ඣ, thh ථ, dhh ධ,
 *   ph ඵ, bh භ.
 * - ng ඟ, mb ඹ, nnd ඳ, nnD ඬ, x ං.
 * - A consonant then r or y joins them: kr ක්‍ර, vy ව්‍ය.
 * - A word with a digit in it (1kg, 500ml) and text in double quotes
 *   ("Anchor") stay as typed.
 */

const HAL = '\u0DCA';
const ZWJ = '\u200D';

interface Vowel {
  /** At the start of a word, or after another vowel. */
  alone: string;
  /** After a consonant. Empty for the "a" every consonant has. */
  sign: string;
}

/** Keys in small letters: vowels are read the same in capitals. */
const VOWELS: Record<string, Vowel> = {
  aee: { alone: 'ඈ', sign: 'ෑ' },
  aa: { alone: 'ආ', sign: 'ා' },
  ae: { alone: 'ඇ', sign: 'ැ' },
  ai: { alone: 'ඓ', sign: 'ෛ' },
  au: { alone: 'ඖ', sign: 'ෞ' },
  a: { alone: 'අ', sign: '' },
  ii: { alone: 'ඊ', sign: 'ී' },
  ee: { alone: 'ඊ', sign: 'ී' },
  i: { alone: 'ඉ', sign: 'ි' },
  uu: { alone: 'ඌ', sign: 'ූ' },
  oo: { alone: 'ඌ', sign: 'ූ' },
  u: { alone: 'උ', sign: 'ු' },
  ei: { alone: 'ඒ', sign: 'ේ' },
  ea: { alone: 'ඒ', sign: 'ේ' },
  e: { alone: 'එ', sign: 'ෙ' },
  oe: { alone: 'ඕ', sign: 'ෝ' },
  oa: { alone: 'ඕ', sign: 'ෝ' },
  o: { alone: 'ඔ', sign: 'ො' },
};

/** Keys as written after `normalise`: small letters, but N, L, D and Sh. */
const CONSONANTS: Record<string, string> = {
  nndh: 'ඳ',
  nnd: 'ඳ',
  nnD: 'ඬ',
  nng: 'ඟ',
  mmb: 'ඹ',
  chh: 'ඡ',
  thh: 'ථ',
  dhh: 'ධ',
  Dhh: 'ධ',
  kh: 'ඛ',
  gh: 'ඝ',
  ng: 'ඟ',
  ch: 'ච',
  jh: 'ඣ',
  th: 'ත',
  dh: 'ද',
  // "Dhal" with a capital, as a name is often typed.
  Dh: 'ද',
  ph: 'ඵ',
  bh: 'භ',
  mb: 'ඹ',
  sh: 'ශ',
  Sh: 'ෂ',
  k: 'ක',
  g: 'ග',
  c: 'ච',
  j: 'ජ',
  t: 'ට',
  d: 'ද',
  D: 'ඩ',
  n: 'න',
  N: 'ණ',
  p: 'ප',
  f: 'ෆ',
  b: 'බ',
  m: 'ම',
  y: 'ය',
  r: 'ර',
  l: 'ල',
  L: 'ළ',
  v: 'ව',
  w: 'ව',
  s: 'ස',
  h: 'හ',
  z: 'ස',
  q: 'ක',
};

const LONGEST_KEY = 4;

/** Capitals read as small letters, but for N, L, D and the S of Sh. */
function normalise(word: string): string {
  let result = '';
  for (let index = 0; index < word.length; index++) {
    const char = word[index] ?? '';
    const next = word[index + 1];
    if (char === 'N' || char === 'L' || char === 'D') result += char;
    else if (char === 'S' && (next === 'h' || next === 'H')) result += 'S';
    else result += char.toLowerCase();
  }
  return result;
}

function longest<T>(
  table: Record<string, T>,
  text: string,
  at: number,
): { value: T; length: number } | null {
  for (let length = LONGEST_KEY; length > 0; length--) {
    const value = table[text.slice(at, at + length)];
    if (value !== undefined && at + length <= text.length)
      return { value, length };
  }
  return null;
}

/** One word of letters, written in Sinhala. Other characters stay. */
function convertWord(word: string): string {
  const text = normalise(word);
  let out = '';
  /** A consonant waiting for its vowel; with none, it gets the hal mark. */
  let held = '';
  const release = () => {
    if (held) out += held + HAL;
    held = '';
  };

  let index = 0;
  while (index < text.length) {
    const vowel = longest(VOWELS, text, index);
    if (vowel) {
      out += held ? held + vowel.value.sign : vowel.value.alone;
      held = '';
      index += vowel.length;
      continue;
    }
    const consonant = longest(CONSONANTS, text, index);
    if (consonant) {
      const letter = consonant.value;
      // kr ක්‍ර and vy ව්‍ය, but not rr or yy, nor ry: kaarya is කාර්ය.
      const joins =
        held.length === 1 &&
        ((letter === 'ර' && held !== 'ර') ||
          (letter === 'ය' && held !== 'ය' && held !== 'ර'));
      if (joins) held = held + HAL + ZWJ + letter;
      else {
        release();
        held = letter;
      }
      index += consonant.length;
      continue;
    }
    release();
    out += text[index] === 'x' ? 'ං' : (text[index] ?? '');
    index += 1;
  }
  release();
  return out;
}

/** Text outside quotes: each word written in Sinhala, unless it has a digit. */
function convertPlain(text: string): string {
  return text
    .split(/(\s+)/)
    .map((part) => (/\d/.test(part) ? part : convertWord(part)))
    .join('');
}

/** Singlish written in Sinhala letters. */
export function singlishToSinhala(text: string): string {
  // Straight or curly double quotes; an unclosed quote runs to the end.
  return text
    .split(/("[^"]*"?|“[^”]*”?)/)
    .map((part, index) =>
      index % 2 === 1 ? part.replace(/^["“]|["”]$/g, '') : convertPlain(part),
    )
    .join('');
}
