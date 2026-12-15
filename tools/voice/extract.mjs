// Collect every piece of literal text the commentary can speak, straight from index.html.
import fs from 'fs'; import * as acorn from 'acorn'; import * as walk from 'acorn-walk';
const html = fs.readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const js = html.match(/<script>([\s\S]*)<\/script>/)[1];
const ast = acorn.parse(js, { ecmaVersion: 'latest', locations: true });
const CALLS = new Set(['commentate', 'appendCommentary', 'pickFresh', 'voiceSay']);
const VARS = new Set(['tail', 'line', 'outNote', 'suffix', 'flavour', 'dropClause', 'milestoneNote', 'lenTxt', 'lenAdj', 'adj', 'spinType', 'del', 'rTxt']);
const FUNCS = new Set(['deliveryDesc', 'cricketShotName', 'corridorName', 'posLabel', 'shotClauseFor']);
const pieces = [], exprs = new Set();
walk.fullAncestor(ast, (node, _st, anc) => {
  if (!(node.type === 'Literal' && typeof node.value === 'string') && node.type !== 'TemplateLiteral') return;
  if (anc.slice(0, -1).some(a => a.type === 'TemplateLiteral')) { /* nested pieces handled by own visit */ }
  const ok = anc.some(a =>
    (a.type === 'CallExpression' && CALLS.has(a.callee.name)) ||
    (a.type === 'VariableDeclarator' && VARS.has(a.id.name)) ||
    (a.type === 'AssignmentExpression' && a.left.type === 'Identifier' && VARS.has(a.left.name)) ||
    (a.type === 'FunctionDeclaration' && FUNCS.has(a.id.name)));
  if (!ok) return;
  // skip args that are pickFresh keys / object keys
  const parent = anc[anc.length - 2];
  if (parent && parent.type === 'CallExpression' && parent.callee.name === 'pickFresh' && parent.arguments[0] === node) return;
  if (parent && parent.type === 'BinaryExpression' && /[=!]==?/.test(parent.operator)) return; // comparisons
  if (parent && parent.type === 'CallExpression' && parent.callee.type === 'MemberExpression') return; // .test()/.replace() args
  if (node.type === 'Literal') pieces.push(node.value);
  else { node.quasis.forEach(q => pieces.push(q.value.cooked)); node.expressions.forEach(e => exprs.add(js.slice(e.start, e.end))); }
});
export const literalPieces = pieces;
export const templateExprs = [...exprs];
// game data spoken via ${...}
const grab = re => [...js.matchAll(re)].map(m => m[1]);
export const dataWords = [
  ...grab(/name: '([^']+)', nick/g), ...grab(/nick: '([^']+)'/g),
  ...grab(/const PACE\d = \{ name: '([^']+)'/g), ...grab(/\{ name: '([^']+)', type: '[^']+', kind: 'spin'/g),
  ...grab(/type: '([A-Z -]+)'/g).map(s => s.toLowerCase()),
  ...grab(/\['([A-Z][a-z0-9 -]+)', -?\d/g).map(s => s.toLowerCase()), 'the keeper', 'first slip', 'second slip',
  'outswinger', 'inswinger', 'off-break', 'leg-break', 'shot', 'balls', 'ball', 'runs', 'run', 'wickets', 'wicket',
  ...Array.from({ length: 151 }, (_, i) => String(i))
];
if (process.argv[1] && process.argv[1].endsWith('extract.mjs')) {
  console.log(templateExprs.join('\n')); console.log('---'); console.log(literalPieces.length, 'pieces'); console.log(dataWords.join(' | '));
}
