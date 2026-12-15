// Sanity check: run the game's own speechText/voicePhrases/clipPlan over sample lines and report gaps.
import fs from 'fs';
const js = fs.readFileSync(new URL('../../index.html', import.meta.url), 'utf8').match(/<script>([\s\S]*)<\/script>/)[1];
const fnSrc = name => { const a = js.indexOf(`function ${name}(`); let d = 0, i = js.indexOf('{', a); for (; i < js.length; i++) { if (js[i] === '{') d++; else if (js[i] === '}' && !--d) break; } return js.slice(a, i + 1); };
const idx = JSON.parse(fs.readFileSync(new URL('../../voice/george/index.json', import.meta.url)));
const misses = [];
const env = new Function('clipIdx', 'clipMaxWords', 'console', `const KEEP_CAPS = /^(LBW|DRS|TV|MCG|SCG)$/;\n${fnSrc('speechText')}\n${fnSrc('voicePhrases')}\n${fnSrc('clipPlan')}\nreturn { speechText, clipPlan };`)(
  idx.clips, idx.maxWords, { warn: (...a) => misses.push(a.slice(1, 3).join(' ')) });
const inv = Object.fromEntries(Object.entries(idx.clips).map(([k, v]) => [v, k]));
const lines = process.argv.slice(2).length ? process.argv.slice(2) : fs.readFileSync(new URL('samples.txt', import.meta.url), 'utf8').trim().split('\n');
for (const l of lines) {
  const plan = env.clipPlan(env.speechText(l));
  if (process.env.PLAN) console.log(JSON.stringify(plan)); else   console.log((plan ? plan.map(p => inv[p.id]).join(' | ') : 'FALLBACK TO BROWSER VOICE'));
}
console.log(misses.length ? 'MISSES:\n' + misses.join('\n') : 'all words covered');
