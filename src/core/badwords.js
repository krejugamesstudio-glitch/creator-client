'use strict';
// Swear-word filter for what players write on their card (bio, pronouns).
// It sees through the usual tricks: digits and symbols for letters (kurw4, j3b, $hit), letters from other alphabets,
// Polish letters (ł, ó), stretched letters (kuuurwa), dots or spaces between letters (k.u.r.w.a, ku rwa) and sound-alikes
// (qrwa, kurva, huj for chuj). Kept free of imports: the launcher, the page and the server all use this same file's logic.

// roots blocked anywhere inside a word (rare enough not to be in normal words)
const ROOTS = [
  'kurw', 'huj', 'jeb', 'pierdol', 'pierdal', 'pizd', 'kutas', 'dziwk', 'szmat', 'cwel', 'skurw', 'spierd', 'wypierd',
  'fuck', 'fvck', 'cunt', 'bitch', 'whore', 'asshole', 'motherf', 'pedofil', 'retard',
];
// roots that are often parts of normal words: blocked only as the start of a word
const STARTS = ['cipa', 'cipe', 'cipk', 'cipy', 'cipo', 'fiut', 'slut', 'porn', 'pussy', 'faggot', 'pedzio', 'pedal'];
// whole words only
const WORDS = ['qrwa', 'qurwa', 'dick', 'dicks', 'fag', 'fags', 'ass', 'cock', 'cocks', 'fck', 'fcking', 'wtf', 'kys', 'nazi', 'hitler'];
// with the double letters kept (so "night" is fine)
const RAW_ROOTS = ['nigg', 'shit'];

const LEET = { 0: 'o', 1: 'i', 2: 'z', 3: 'e', 4: 'a', 5: 's', 6: 'g', 7: 't', 8: 'b', 9: 'g', '!': 'i', '|': 'i', '@': 'a', $: 's', '+': 't', '€': 'e', '¡': 'i' };
// look-alike letters from other alphabets
const LOOK = { а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', у: 'y', х: 'x', к: 'k', і: 'i', ј: 'j', ѕ: 's', ԁ: 'd', ɡ: 'g', ı: 'i' };

function letters(text) {
  let s = String(text || '').toLowerCase().replace(/ł/g, 'l').replace(/ó/g, 'u');
  s = s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  return [...s].map((c) => LEET[c] || LOOK[c] || c).join('');
}

// the same word however it is spelled: q=k, v=w, ch=h, no stretched letters
function plain(word) {
  return word.replace(/q/g, 'k').replace(/v/g, 'w').replace(/ch/g, 'h').replace(/(.)\1+/g, '$1');
}

/** The words to check: every word, plus short pieces glued to their neighbours ("k u r w a", "ku rwa"). */
function candidates(text) {
  const tokens = letters(text).split(/[^a-z]+/).filter(Boolean);
  const out = [...tokens];
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i] === 'ci' && (tokens[i + 1] || '').length > 1) continue; // "ci pomoc", "ci powiem" are ordinary Polish
    let glued = tokens[i];
    for (let j = i + 1; j < tokens.length && (tokens[j - 1].length <= 2 || tokens[j].length <= 2); j++) {
      glued += tokens[j];
      out.push(glued);
    }
  }
  return out;
}

/** true when the text has a swear word in it */
function hasBadWords(text) {
  for (const raw of candidates(text)) {
    const w = plain(raw);
    if (RAW_ROOTS.some((r) => raw.includes(r))) return true;
    if (ROOTS.some((r) => w.includes(plain(r)))) return true;
    if (STARTS.some((r) => w.startsWith(plain(r)))) return true;
    if (WORDS.includes(raw) || WORDS.includes(w)) return true;
  }
  return false;
}

/** the text with each swear word covered by stars of the same length (kurwa -> *****); word by word, simple spellings only */
function censor(text) {
  return String(text == null ? '' : text).replace(/[\p{L}\p{N}$@]+/gu, (word) => {
    const raw = letters(word).replace(/[^a-z]/g, '');
    if (!raw) return word;
    const w = plain(raw);
    const bad = RAW_ROOTS.some((r) => raw.includes(r)) || ROOTS.some((r) => w.includes(plain(r))) || STARTS.some((r) => w.startsWith(plain(r))) || WORDS.includes(raw) || WORDS.includes(w);
    return bad ? '*'.repeat([...word].length) : word;
  });
}

module.exports = { hasBadWords, censor };
