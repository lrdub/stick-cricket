// Renders jobs.json (from build.mjs) with ElevenLabs into voice/<name>/<id>.mp3. Only missing clips are rendered.
// Key: ELEVENLABS_API_KEY env var, or ~/.config/elevenlabs.env (bare key or KEY=value). Never committed.
// Usage: node render.mjs [--only "phrase key" ...]
import fs from 'fs'; import os from 'os'; import { execFileSync } from 'child_process';
const VOICE = JSON.parse(fs.readFileSync(new URL('voice.json', import.meta.url)));
const KEY = process.env.ELEVENLABS_API_KEY || fs.readFileSync(os.homedir() + '/.config/elevenlabs.env', 'utf8').trim().split('\n')[0].replace(/^\s*(export\s+)?ELEVENLABS_API_KEY\s*=\s*/, '').replace(/["' ]/g, '');
const OUT = new URL(`../../voice/${VOICE.name}/`, import.meta.url).pathname;
let jobs = JSON.parse(fs.readFileSync(new URL('jobs.json', import.meta.url)));
const only = process.argv.includes('--only') ? new Set(process.argv.slice(process.argv.indexOf('--only') + 1)) : null;
if (only) jobs = jobs.filter(j => only.has(j.key));
const RAW = new URL('raw/', import.meta.url).pathname; fs.mkdirSync(RAW, { recursive: true }); // untouched downloads (gitignored)
const TEMPO = 1.12; // Grant is unhurried; speed up without changing pitch so lines keep pace with play
const encode = j => execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', RAW + j.id + '.mp3', '-af',
  `silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.02,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.04,areverse,atempo=${TEMPO},loudnorm=I=-17:TP=-1.5:LRA=11`,
  '-ac', '1', '-ar', '24000', '-b:a', '40k', OUT + j.id + '.mp3']);
if (process.argv.includes('--reencode')) { jobs.filter(j => fs.existsSync(RAW + j.id + '.mp3')).forEach(encode); console.error('re-encoded'); process.exit(0); }
jobs.filter(j => fs.existsSync(RAW + j.id + '.mp3') && !fs.existsSync(OUT + j.id + '.mp3')).forEach(encode);
const todo = jobs.filter(j => !fs.existsSync(OUT + j.id + '.mp3'));
console.error(`${todo.length} to render (${todo.reduce((n, j) => n + j.text.length, 0)} chars)`);
let done = 0, failed = 0;
async function one(j) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE.id}?output_format=mp3_44100_128`, {
      method: 'POST', headers: { 'xi-api-key': KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: j.text, model_id: VOICE.model, voice_settings: { stability: 0.5 } }) });
    if (r.status === 429 || r.status >= 500) { await new Promise(s => setTimeout(s, 2000 * (attempt + 1))); continue; }
    if (!r.ok) { console.error('FAIL', r.status, j.text, (await r.text()).slice(0, 200)); failed++; return; }
    fs.writeFileSync(RAW + j.id + '.mp3', Buffer.from(await r.arrayBuffer()));
    encode(j);
    if (++done % 50 === 0) console.error(`${done}/${todo.length}`);
    return;
  }
  failed++; console.error('GAVE UP', j.text);
}
const q = [...todo];
await Promise.all(Array.from({ length: 4 }, async () => { while (q.length) await one(q.shift()); }));
if (!only) { // drop clips no longer referenced
  const keep = new Set(JSON.parse(fs.readFileSync(new URL('jobs.json', import.meta.url))).map(j => j.id + '.mp3'));
  for (const f of fs.readdirSync(OUT)) if (f.endsWith('.mp3') && !keep.has(f)) fs.unlinkSync(OUT + f);
}
console.error(`rendered ${done}, failed ${failed}`);
