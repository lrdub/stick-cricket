// Lists every clip the commentary needs (phrases from the source + names/numbers/positions),
// reusing speechText() and voicePhrases() from index.html so keys match the game exactly.
// Usage: node build.mjs > jobs.json   (then gen.py renders them)
import fs from 'fs'; import crypto from 'crypto';
const html = fs.readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const js = html.match(/<script>([\s\S]*)<\/script>/)[1];
const fnSrc = name => { const a = js.indexOf(`function ${name}(`); let d = 0, i = js.indexOf('{', a); for (; i < js.length; i++) { if (js[i] === '{') d++; else if (js[i] === '}' && !--d) break; } return js.slice(a, i + 1); };
const { speechText, voicePhrases } = new Function(`const KEEP_CAPS = /^(LBW|DRS|TV|MCG|SCG)$/;\n${fnSrc('speechText')}\n${fnSrc('voicePhrases')}\nreturn { speechText, voicePhrases };`)();
const { literalPieces, dataWords } = await import('./extract.mjs');
// How names etc. should be pronounced (key -> text sent to the voice)
const SAY = { 'ab de villainy': 'A.B. de Villainy', 'mr 360': 'Mister three-sixty', 'lbw': 'L.B.W.', 'smath': 'Smath', 'off break': 'off-break', 'leg break': 'leg-break' };
const jobs = new Map();
const add = (words, end, excited) => {
  const key = words.join(' ');
  if (!key || jobs.has(key)) return;
  const text = (SAY[key] || words.join(' ')) + (end === '!' ? '!' : end === '?' ? '?' : '');
  jobs.set(key, { key, id: crypto.createHash('sha1').update(text).digest('hex').slice(0, 10), text, excited: !!excited });
};
for (const piece of [...literalPieces, ...dataWords]) {
  for (const ph of voicePhrases(speechText(piece))) {
    add(ph.words, ph.end, ph.end === '!');
    ph.words.forEach(w => add([w], '', false)); // single words as a fallback around ${...} gaps
  }
}
for (const d of dataWords) add(voicePhrases(d).flatMap(p => p.words), '', false);
const list = [...jobs.values()];
fs.writeFileSync(new URL('jobs.json', import.meta.url), JSON.stringify(list, null, 1));
const maxWords = Math.max(...list.map(j => j.key.split(' ').length));
fs.mkdirSync(new URL('../../voice/george/', import.meta.url), { recursive: true });
fs.writeFileSync(new URL('../../voice/george/index.json', import.meta.url), JSON.stringify({ voice: 'kokoro bm_george', maxWords, clips: Object.fromEntries(list.map(j => [j.key, j.id])) }));
console.error(list.length, 'clips, longest', maxWords, 'words');
