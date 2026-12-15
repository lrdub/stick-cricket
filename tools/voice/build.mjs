// Works out every phrase the commentary can speak, straight from index.html, and writes jobs.json + the clip index.
// Template literals are expanded with every value their ${...} slots can take (names, shots, fielders, scores...).
// A phrase (text between punctuation) is recorded whole, unless its slots multiply past LIMIT variants:
// then it is recorded in parts split just before each extra slot ("launches a booming cover drive" + "through cover").
// Usage: node build.mjs   then   node render.mjs
import fs from 'fs'; import crypto from 'crypto'; import * as acorn from 'acorn'; import * as walk from 'acorn-walk';
const VOICE = { id: 'VC6vCXhVaI8BZefRtXZV', name: 'grant', model: 'eleven_v3' };
const LIMIT = 120, LIMIT_NUM = 400; // number-only phrases ("19 for 1") stay whole up to LIMIT_NUM
const html = fs.readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const js = html.match(/<script>([\s\S]*)<\/script>/)[1];
const fnSrc = name => { const a = js.indexOf(`function ${name}(`); let d = 0, i = js.indexOf('{', a); for (; i < js.length; i++) { if (js[i] === '{') d++; else if (js[i] === '}' && !--d) break; } return js.slice(a, i + 1); };
// the game's own text rules; a copy of speechText that keeps CAPS gives the voice its emphasis
const mk = src => new Function(`const KEEP_CAPS = /^(LBW|DRS|TV|MCG|SCG)$/;\n${src}\nreturn speechText;`)();
const speechText = mk(fnSrc('speechText'));
const speechCased = mk(fnSrc('speechText').replace(/\n\s*\.replace\(\/\\b\[A-Z\]\[A-Z'\]\{1,\}\\b\/g[^\n]*/, ''));
const voicePhrases = new Function(`${fnSrc('voicePhrases')}\nreturn voicePhrases;`)();
const casedSplit = s => { const out = [], re = /([^,.!?;:…()"]+)([,.!?;:…()"]*)/g; let m; while ((m = re.exec(s))) if (/[A-Za-z0-9]/.test(m[1])) out.push((m[1].trim() + (/!/.test(m[2]) ? '!' : /\?/.test(m[2]) ? '?' : /^,/.test(m[2]) ? ',' : '.'))); return out; };

// ---------- collect commentary literals/templates ----------
const ast = acorn.parse(js, { ecmaVersion: 'latest' });
const CALLS = new Set(['commentate', 'appendCommentary', 'pickFresh', 'voiceSay']);
const VARS = new Set(['tail', 'line', 'outNote', 'suffix', 'flavour', 'dropClause', 'milestoneNote', 'lenTxt', 'lenAdj', 'adj', 'spinType', 'del', 'rTxt']);
const FUNCS = new Set(['deliveryDesc', 'cricketShotName', 'corridorName', 'posLabel', 'shotClauseFor']);
const pieces = [], arrays = {}, fnLits = {};
walk.fullAncestor(ast, (node, _s, anc) => {
  if (node.type === 'CallExpression' && node.callee.name === 'pickFresh' && node.arguments[1]?.type === 'ArrayExpression')
    arrays[node.arguments[0].value] = node.arguments[1].elements.filter(e => e.type === 'Literal').map(e => e.value);
  const isStr = node.type === 'Literal' && typeof node.value === 'string';
  if (!isStr && node.type !== 'TemplateLiteral') return;
  const fn = anc.find(a => a.type === 'FunctionDeclaration');
  if (isStr && fn && FUNCS.has(fn.id.name)) (fnLits[fn.id.name] ||= []).push(node.value);
  const ok = anc.some(a => (a.type === 'CallExpression' && CALLS.has(a.callee.name)) || (a.type === 'VariableDeclarator' && VARS.has(a.id.name)) ||
    (a.type === 'AssignmentExpression' && a.left.type === 'Identifier' && VARS.has(a.left.name)) || (a.type === 'FunctionDeclaration' && FUNCS.has(a.id.name)));
  if (!ok) return;
  const parent = anc[anc.length - 2];
  if (parent?.type === 'CallExpression' && parent.callee.name === 'pickFresh' && parent.arguments[0] === node) return;
  if (parent?.type === 'BinaryExpression' && /[=!]==?/.test(parent.operator)) return;
  if (parent?.type === 'CallExpression' && parent.callee.type === 'MemberExpression') return;
  if (anc.slice(0, -1).some(a => a.type === 'TemplateLiteral') && isStr) { /* literal inside ${...}: its own piece */ }
  if (isStr) pieces.push({ parts: [node.value] });
  else pieces.push({ parts: node.quasis.flatMap((q, i) => i < node.expressions.length ? [q.value.cooked, { expr: js.slice(node.expressions[i].start, node.expressions[i].end) }] : [q.value.cooked]) });
});

// ---------- what each ${...} can be ----------
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => String(a + i));
const grab = re => [...js.matchAll(re)].map(m => m[1]);
const nicks = grab(/nick: '([^']+)'/g), bowlers = grab(/name: '([^']+)', type: '[^']+', kind/g), types = grab(/type: '([A-Z -]+)'/g).map(s => s.toLowerCase());
const fielders = [...new Set(grab(/\['([A-Z][a-z0-9 -]+)', -?\d/g).map(n => ({ 'Keeper': 'the keeper', '1st slip': 'first slip', '2nd slip': 'second slip' }[n] || n.toLowerCase())))];
const why = grab(/why = (?:[^']*)'([^']+)'/g).concat(grab(/\? '([A-Z][a-z ,]+)' : '([A-Z][a-z ,]+)'/g));
const whyAll = [...new Set([...js.matchAll(/why = ([^;]+);/g)].flatMap(m => [...m[1].matchAll(/'([^']+)'/g)].map(x => x[1])))];
const shots = [...new Set(fnLits.cricketShotName.filter(s => /\s/.test(s) || s === 'cut'))];
const corridors = [...new Set(fnLits.corridorName.filter(s => /\s/.test(s)))];
const A = k => arrays[k] || (() => { throw new Error('no pickFresh array ' + k); })();
const D = {
  'shotNm': shots, 'corr': corridors, "/^[aeiou]/i.test(shotNm) ? 'an' : 'a'": ['a', 'an'],
  'adj': [...A('bPace1'), ...A('bPace2')], 'line': [...A('bLine'), ...A('offL'), ...A('legL'), ...A('midL')],
  'lenAdj': [...A('spF'), ...A('spS'), ...A('spG'), ...A('swF'), ...A('swG'), 'Short'], 'spinType': ['off-break', 'leg-break'],
  'b.swingName': ['outswinger', 'inswinger'], 'lenTxt': [...A('p1F'), ...A('p1S'), ...A('p1G'), ...A('p2F'), ...A('p2S'), ...A('p2G')],
  'target': range(20, 60), 'OVERS * 6': ['18'], 'bw.name': bowlers, 'bw.type.toLowerCase()': types,
  'why': whyAll, 'cap(fn)': fielders.map(f => f[0].toUpperCase() + f.slice(1)), 'fn': fielders,
  'rTxt': ['no run', 'one run', 'two runs', 'three runs'], 'batter.b.nick': nicks, 'nk': nicks, 'm': ['25', '75'],
  'batter.runs': range(0, 99), 'left': range(1, 17), "left === 1 ? '' : 's'": ['', 's'],
  'score': range(0, 90), 'wickets': range(0, 3), 'target - 1 - score': range(1, 59), "target - 1 - score === 1 ? '' : 's'": ['', 's'],
  'balls / 6': range(1, 3), 'target - score': range(1, 60), 'OVERS * 6 - balls': ['6', '12'],
  // nested templates / composed text are separate pieces of their own
  "chasing() ? `${target} needed off ${OVERS * 6} balls, ` : ''": [''], "left ? ` with ${left} ball${left === 1 ? '' : 's'} to spare` : ' off the very last ball'": [''],
  'deliveryDesc(ball, bowler.bw)': [''], 'flavour': [''],
};
const unknown = new Set();
// ---------- expand ----------
const jobs = new Map(); let maxWords = 1;
// digits are ambiguous to the voice ("for 80" can come out as "four eighty"), so numbers are spelled out
const ONES = 'nought one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const spellNumbers = s => s.replace(/\b\d{1,2}\b/g, d => { const n = +d; return n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : ''); });
const addPhrase = (cased, excitedHint) => {
  const key = (voicePhrases(cased)[0]?.words || []).join(' ');
  if (!key || jobs.has(key)) return;
  if (/\ban [^aeiou\s]|\ba [aeiou]/i.test(key)) return; // a/an never mismatch in the game
  const excited = /!$/.test(cased) || excitedHint;
  const text = (excited ? '[excited] ' : '') + spellNumbers(cased).replace(/\bLBW\b/g, 'L.B.W.').replace(/\bAB de\b/, 'A.B. de').replace(/\bMr 360\b/, 'Mister Three-Sixty');
  jobs.set(key, { key, text, id: crypto.createHash('sha1').update(VOICE.id + VOICE.model + text).digest('hex').slice(0, 12) });
  maxWords = Math.max(maxWords, key.split(' ').length);
};
const SL = i => `Qslot${'abcdefghij'[i]}Q`;
for (const pc of pieces) {
  const slots = pc.parts.filter(p => typeof p === 'object');
  slots.forEach(s => { if (!D[s.expr]) unknown.add(s.expr); });
  if (slots.some(s => !D[s.expr])) continue;
  // pre-expand slots glued to words or containing punctuation (plurals, a/an, the LBW reasons)
  const small = s => D[s.expr].some(v => /[,.!?]/.test(v)) || D[s.expr].length <= 2;
  let variants = [[]];
  pc.parts.forEach(p => {
    if (typeof p === 'string') variants = variants.map(v => [...v, p]);
    else if (small(p)) variants = variants.flatMap(v => D[p.expr].map(x => [...v, x]));
    else variants = variants.map(v => [...v, p]);
  });
  for (const v of variants) {
    const big = v.filter(p => typeof p === 'object');
    const skel = v.map(p => typeof p === 'string' ? p : SL(big.indexOf(p))).join('');
    for (const ph of casedSplit(speechCased(skel))) {
      const tokens = ph.split(/(Qslot[a-j]Q)/);
      const ids = tokens.filter(t => /^Qslot[a-j]Q$/.test(t)).map(t => big['abcdefghij'.indexOf(t[5])]);
      const prod = ids.reduce((n, s) => n * D[s.expr].length, 1);
      // split into units before every slot after the first when the full product is too big
      let units = [tokens];
      if (prod > (ids.every(s => D[s.expr].every(x => /^\d+$/.test(x))) ? LIMIT_NUM : LIMIT)) { units = []; let cur = [], seen = 0; for (const t of tokens) { if (/^Qslot[a-j]Q$/.test(t) && seen++) { units.push(cur); cur = []; } cur.push(t); } units.push(cur); }
      units.forEach((u, ui) => {
        let outs = [''];
        for (const t of u) outs = /^Qslot[a-j]Q$/.test(t) ? outs.flatMap(o => D[big['abcdefghij'.indexOf(t[5])].expr].map(x => o + x)) : outs.map(o => o + t);
        const last = ui === units.length - 1;
        outs.forEach(o => addPhrase(last ? o.trim() : o.trim().replace(/[.!?,]?$/, ''), /!$/.test(ph)));
      });
    }
  }
}
// fallback atoms: every slot value and every single word on its own
Object.values(D).flat().filter(Boolean).forEach(v => casedSplit(speechCased(v)).forEach(p => addPhrase(p.replace(/[.!?,]$/, ''))));
[...jobs.keys()].join(' ').split(' ').forEach(w => addPhrase(w));
if (unknown.size) console.error('WARNING: no values known for', [...unknown]);
const list = [...jobs.values()];
fs.writeFileSync(new URL('jobs.json', import.meta.url), JSON.stringify(list, null, 1));
const dir = new URL(`../../voice/${VOICE.name}/`, import.meta.url);
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(new URL('index.json', dir), JSON.stringify({ voice: `elevenlabs ${VOICE.model} ${VOICE.id}`, maxWords, clips: Object.fromEntries(list.map(j => [j.key, j.id])) }));
fs.writeFileSync(new URL('voice.json', import.meta.url), JSON.stringify(VOICE));
console.error(`${list.length} clips, ${list.reduce((n, j) => n + j.text.length, 0)} characters, longest ${maxWords} words`);
