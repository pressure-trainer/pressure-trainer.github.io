// לוגיקה בלי תצוגה: מיקומים לאורך זמן. x,y מנורמלים 0..1 כמו בקבצי התרחישים.
export const W = 68, L = 105;

// טעינה עקשנית: קובץ אחד שנתקע ברשת סלולרית לא מפיל את כל המסך. run מקבל סיומת לכתובת, שמהניסיון השני עוקפת עותק פגום בדפדפן
export const loading = { done: 0, tick: null };
export async function persist(file, run, tries = 4) {
  for (let i = 0; ; i++) {
    let timer;
    try {
      const got = await Promise.race([run(i ? `?r=${Date.now()}` : ''), new Promise((_, no) => { timer = setTimeout(() => no(new Error('timeout')), 20000 + i * 10000); })]);
      loading.tick?.(++loading.done); return got;
    } catch (e) {
      if (i >= tries - 1) throw Object.assign(new Error(`${file} ${e?.message || 'network'}`), { file });
      await new Promise(ok => setTimeout(ok, 400 * 2 ** i));
    } finally { clearTimeout(timer); }
  }
}
export const meters = (a, b) => Math.hypot((a[0] - b[0]) * W, (a[1] - b[1]) * L);

export function at(track, t) {
  if (t <= track[0][0]) return [track[0][1], track[0][2]];
  for (let i = 1; i < track.length; i++) {
    const a = track[i - 1], b = track[i];
    if (t <= b[0]) {
      const k = (t - a[0]) / (b[0] - a[0] || 1);
      return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    }
  }
  const e = track[track.length - 1];
  return [e[1], e[2]];
}

// השוער שלהם תמיד בשער שלו: עומד בין הכדור לאמצע השער, מטר עד שניים וחצי מהקו, וזז איתו קצת באיחור כמו בן אדם
const calm = ball => { let x = 0, y = 0; for (const u of [-60, -140, -220, -300]) { const g = guard(ball(u)); x += g[0] / 4; y += g[1] / 4; } return [x, y]; };
export function guard(ball) {
  const x = (ball[0] - .5) * W, y = Math.max(.1, ball[1] * L), D = Math.hypot(x, y), out = 1 + Math.min(1.4, D * .04);
  return [.5 + Math.max(-2.6, Math.min(2.6, x / D * out * 1.25)) / W, Math.max(.6, y / D * out) / L];
}

// המסירה הראשונה: הכדור מחכה ברגל של המוסר, יוצא בבעיטה ומגיע בקצב של מסירה חזקה (עד 18 מטר בשנייה). רגע ההגעה ומקומות השחקנים לא משתנים.
// המוסר עומד עם הכדור עד הבעיטה, כדי שהכדור לא יחכה לבד על הדשא (הערה של אייל, 29.12.2026)
export const PASS = 18;
export function firstPass(sc) {
  const T = sc.freezeAtMs, ball = sc.entities.find(e => e.id === 'ball'), me = sc.entities.find(e => e.id === 'me');
  if (sc.type === 'marking' || sc.passed || !ball || !me || ball.track.length < 2) return sc;
  const b0 = at(ball.track, 0), end = at(ball.track, T), mates = sc.entities.filter(e => e.team === 'home' || e.team === 'gk');
  const giver = mates.map(e => [Math.min(meters(at(e.track, 0), b0), meters(at(e.track, T), b0)), e]).sort((a, b) => a[0] - b[0])[0][1];
  const g = at(giver.track, T), D = meters(g, end), from = [g[0] + (end[0] - g[0]) * .8 / D, g[1] + (end[1] - g[1]) * .8 / D];
  // הכדור לא עובר צמוד ליריב בדרך: אם במהירות הזו הוא עובר לידו, הוא יוצא קצת לפני
  const foes = sc.entities.filter(e => e.team === 'away' && e.id !== 'gkA'), least = Math.max(800, meters(from, end) / PASS * 1000);
  const room = fly => { let m = 99; for (let k = 0; k <= 1; k += .04) { const b = [from[0] + (end[0] - from[0]) * k, from[1] + (end[1] - from[1]) * k]; for (const e of foes) m = Math.min(m, meters(at(e.track, T - fly * (1 - k)), b)); } return m; };
  let fly = least; for (let f = least, top = 0; f < Math.min(1900, least + 700); f += 50) { const m = room(f); if (m > top + .05) { top = m; fly = f; } if (m >= 1.7) break; }
  const go = Math.round(T - fly);
  giver.track = [[0, ...g], [T, ...g]];
  ball.track = [[0, ...from], [go, ...from], [T, ...end]]; sc.passed = giver.id;
  return sc;
}

// שמירה צמודה (בקשה של אייל, 29.12.2026): בלם אחד צמוד לחלוץ מצד השער ויורד איתו, והשני מכסה. אותו דבר אצלנו מול החלוצים שלהם.
// לא נוגעים במי שלוחץ על השחקן, במי שהוא תשובה או מוסר, ובחלוץ שהתשובה הנכונה היא לברוח איתו מאחורי ההגנה
export function tightMarks(sc) {
  if (!sc.id.startsWith('p3-') || sc.marked) return sc;
  const T = sc.freezeAtMs, by = Object.fromEntries(sc.entities.map(e => [e.id, e])), pt = (id, t) => at(by[id].track, t), press = Object.keys(sc.timeoutOutcome.tracks).filter(k => k !== 'ball'), aims = sc.options.map(o => o.target), best = sc.options.find(o => o.id === sc.correctOptionId), right = best.target, part = id => !!best.outcome.tracks[id];   // מי שמשתתף בהמשך הכתוב נשאר במקומו
 
  sc.marked = []; sc.marks = {};
  const foes = sc.entities.filter(e => e.team === 'away' && e.id !== 'gkA').map(e => e.id), all = sc.entities.filter(e => !['ball', 'gk', 'gkA'].includes(e.id)).map(e => e.id);
  // side = לאיזה שער שומרים: 1- השער שלהם, 1 השער שלנו. gap = כמה מטרים ממנו בסוף
  const stick = (id, man, side, gap) => {
    const spot = (t, g) => { const p = pt(man, t), dx = (.5 - p[0]) * W, dy = ((side < 0 ? 0 : 1) - p[1]) * L, n = Math.hypot(dx, dy) || 1; return [p[0] + dx / n * g / W, p[1] + dy / n * g / L]; };
    for (const g of [gap, gap + .6, gap + 1.2]) {
      const b = spot(T, g), a0 = spot(0, Math.max(g, 2)), keep = by[id].track;
      if (meters(pt(id, T), pt(man, T)) <= g + .1) return;
      const far = meters(a0, b) / (T / 1000), a = far > 6 ? [b[0] + (a0[0] - b[0]) * 6 / far, b[1] + (a0[1] - b[1]) * 6 / far] : a0;
      by[id].track = [[0, ...a], [T, ...b]];
      const ball = by.ball.track, go = ball[ball.length - 2][0];
      const ok = [0, .25, .5, .75, 1].every(k => all.every(o => o === id || meters(pt(id, k * T), pt(o, k * T)) > (o === man ? 1.3 : 1.7))) && [0, .2, .4, .6, .8, 1].every(k => { const t = go + (T - go) * k; return meters(pt(id, t), at(ball, t)) > 1.7; });
      if (ok) { sc.marked.push(id); sc.marks[id] = man; return; } by[id].track = keep;
    }
  };
  const st = by.st && 'st', cbs = foes.filter(id => id === 'cA' || id === 'cB');
  if (st) {
    const drop = (pt(st, T)[1] - pt(st, 0)[1]) * L > 6, free = cbs.filter(id => !press.includes(id) && !part(id)).sort((a, b) => meters(pt(a, T), pt(st, T)) - meters(pt(b, T), pt(st, T)));
    const turns = sc.options.find(o => o.target === 'st')?.outcome.goal;          // יורד, מסתובב ובועט: הבלם יורד איתו אבל מאחר
    if (free[0] && (right !== 'st' || drop)) stick(free[0], st, -1, right === 'st' && turns ? 4 : right === 'st' ? 2.2 : 1.9);
  }
  const ours = ['cbL', 'cbR'].filter(id => by[id] && id !== sc.passed && !aims.includes(id) && !part(id));
  for (const s of foes.filter(id => /^s\d/.test(id) && !press.includes(id))) {
    const near = ours.filter(id => !sc.marked.includes(id)).sort((a, b) => meters(pt(a, T), pt(s, T)) - meters(pt(b, T), pt(s, T)))[0];
    if (near && meters(pt(near, T), pt(s, T)) < 18) stick(near, s, 1, 2.2);
  }
  return sc;
}
// מי שמקבל את הכדור בריצה ממשיך איתו עוד כמה צעדים (בקשה של אייל, 29.12.2026)
export function carryOn(sc) {
  if (sc.type === 'marking' || sc.carried) return sc;
  const T = sc.freezeAtMs, me = sc.entities.find(e => e.id === 'me'), ball = sc.entities.find(e => e.id === 'ball'), a = at(me.track, T - 100), b = at(me.track, T), vx = (b[0] - a[0]) * W * 10, vy = (b[1] - a[1]) * L * 10, v = Math.hypot(vx, vy);
  sc.carried = true; if (v < 1.2) return sc;
  const k = Math.min(v, 3.4) / v * .55, at0 = at(ball.track, T), q = [vx * k / W, vy * k / L];
  me.track = me.track.filter(p => p[0] < T).concat([[T, ...b]]); ball.track = ball.track.filter(p => p[0] < T).concat([[T, ...at0]]);
  for (let i = 1; i <= 20; i++) { const g = 1 - Math.exp(-i * .1 / .55), t = T + i * 100; me.track.push([t, b[0] + q[0] * g, b[1] + q[1] * g]); ball.track.push([t, at0[0] + q[0] * g, at0[1] + q[1] * g]); }
  // מי שלוחץ מגיע למקום שבו השחקן באמת נמצא
  for (const id in sc.timeoutOutcome.tracks) sc.timeoutOutcome.tracks[id] = sc.timeoutOutcome.tracks[id].map((p, i) => i || id === 'ball' ? [p[0], p[1] + q[0], p[2] + q[1]] : p);
  return sc;
}

// מי שמקבל קדימה פנוי לרגע, לא לבד בשטח ריק (הערה של אייל, 29.12.2026): היריבים הקרובים אליו עומדים קרוב יותר,
// כל עוד המסירה אליו עדיין עוברת והוא מספיק לקבל, ואף תשובה אחרת לא נפתחת בגלל זה
export function closeUp(sc) {
  if (!sc.id.startsWith('p3-') || sc.near) return sc; sc.near = [];
  const best = sc.options.find(o => o.id === sc.correctOptionId), to = best.target; if (isMove(to) || to === 'gk') return sc;
  const T = sc.freezeAtMs, by = Object.fromEntries(sc.entities.map(e => [e.id, e])), P = (id, t = T) => at(by[id].track, t), R = P(to); if ((P('me')[1] - R[1]) * L < 3) return sc;
  const press = Object.keys(sc.timeoutOutcome.tracks), aims = sc.options.filter(o => o !== best && !isMove(o.target)).map(o => o.target), foes = sc.entities.filter(e => e.team === 'away' && e.id !== 'gkA').map(e => e.id), mates = sc.entities.filter(e => e.team === 'home' && e.id !== 'me').map(e => e.id), all = [...foes, ...mates, 'me'];
  const ball = by.ball.track, go = ball[ball.length - 2][0], states = () => { const p = new Play(sc); return [0, .5, 1].flatMap(k => [...mates, 'gk', ...(sc.moves || [])].map(id => [id, moveState(p, id, T + k * p.pressMs).state === 'free'])); }, was = states();
  const free = foes.filter(id => !press.includes(id) && !best.outcome.tracks[id] && !sc.marks?.[id] && !mates.some(m => m !== to && meters(P(id), P(m)) < 4)).sort((a, b) => meters(P(a), R) - meters(P(b), R)).filter(id => meters(P(id), R) < 30);
  let n = 0;
  for (const id of free) {
    if (n === 2) break; const D = meters(P(id), R), keep = by[id].track; if (D < 7.5 + n * 2) { n++; continue; }
    for (let g = Math.max(6.5 + n * 2, D - 9); g < D - .7; g += .75) {
      const k = 1 - g / D, dx = (R[0] - P(id)[0]) * k, dy = (R[1] - P(id)[1]) * k; by[id].track = keep.map(q => [q[0], q[1] + dx, q[2] + dy]);
      const deep = Math.min(...foes.map(f => P(f)[1]));
      const ok = [0, .25, .5, .75, 1].every(u => all.every(o => o === id || meters(P(id, u * T), P(o, u * T)) > 3)) && [0, .2, .4, .6, .8, 1].every(u => { const t = go + (T - go) * u; return meters(P(id, t), at(ball, t)) > 2; })
        && mates.every(m => P(m)[1] >= Math.min(deep, .5) - .004) && states().every(([w, f], i) => w === to ? f || !was[i][1] : !f || was[i][1]);
      if (ok) { sc.near.push(id); (sc.marked ||= []).push(id); n++; break; } by[id].track = keep;
    }
  }
  return sc;
}

// קו המסירה של התשובה הנכונה נראה פתוח ברגע ההחלטה ובזמן שהכדור בדרך (הערה של אייל, 30.12.2026: "הוא חסום").
// sc.clear אומר מי מהיריבים עומד כמה מטרים הצידה. חושב מראש (project files: player-types/iphone-30dec/source/clear.mjs), אחרי closeUp
export function clearWay(sc) {
  if (!sc.clear || sc.cleared) return sc; sc.cleared = Object.keys(sc.clear);
  for (const id of sc.cleared) { const e = sc.entities.find(x => x.id === id), k = sc.mirrored ? -1 : 1, [dx, dy] = sc.clear[id]; e.track = e.track.map(q => [q[0], q[1] + dx * k / W, q[2] + dy / L]); }
  return sc;
}

export class Play {
  constructor(sc) {
    this.sc = sc;
    this.T = sc.freezeAtMs;
    this.ents = Object.fromEntries(sc.entities.map(e => [e.id, e]));
    this.home = sc.entities.filter(e => e.team === 'home' || e.team === 'gk').map(e => e.id);
    this.away = sc.entities.filter(e => e.team === 'away').map(e => e.id);
    // "על מי לשמור": אין מי שלוחץ עליך, כולם ממשיכים לרוץ והזמן קבוע
    this.marking = sc.type === 'marking';
    if (this.marking) { this.presser = null; this.pressMs = 2600; return; }
    // הלוחץ: היריב שרץ לסגור אם לא מחליטים; אם אין כזה, הקרוב ביותר. לכל שחקן יש מסלול, אבל הרוב רק זזים קצת
    const me = at(this.ents.me.track, this.T);
    const tr = sc.timeoutOutcome?.tracks || {};
    const near = ids => [...ids].sort((a, b) => meters(at(this.ents[a].track, this.T), me) - meters(at(this.ents[b].track, this.T), me))[0];
    const runs = id => tr[id]?.[1] && meters(tr[id][0].slice(1), tr[id][1].slice(1)) / Math.max(.1, (tr[id][1][0] - tr[id][0][0]) / 1000) > 2.2;
    const run = this.away.filter(runs), toBall = id => meters(tr[id][1].slice(1), at(tr.ball, tr[id][1][0]));
    const got = tr.ball && run.filter(id => toBall(id) < 2).sort((a, b) => toBall(a) - toBall(b))[0];   // מי שהגיע לכדור
    this.presser = got || near(run) || near(this.away.filter(id => tr[id])) || near(this.away);
    const from = at(this.ents[this.presser].track, this.T);
    this.pressTo = tr[this.presser]?.[1] ? tr[this.presser][1].slice(1) : [me[0], me[1] - .01];
    this.pressMs = Math.min(2600, Math.max(1100, meters(from, this.pressTo) / 5.2 * 1000));
  }
  // לפני החלטה: t במילישניות מתחילת התרחיש, ממשיך גם אחרי רגע העצירה
  // המקום לפי התרחיש, ועליו התנועה בלי כדור (runs)
  live(id, t) {
    if (id === 'gkA') return calm(u => this.live('ball', t + u));
    const p = this.pure(id, t); if (!this.runs) return p;
    const o = this.off(id, t), q = [p[0] + o[0], p[1] + o[1]];
    // hold: מי שמחכה למסירה לא עובר את הבלם האחרון שלהם, גם אם מחכים להחלטה
    if (t > this.T && this.sc.hold?.includes(id)) q[1] = Math.max(q[1], Math.min(.5, ...this.away.filter(i => i !== 'gkA').map(i => this.live(i, t)[1])) + .003);
    return q;
  }
  pure(id, t) {
    const e = this.ents[id], p = at(e.track, t);
    if (t <= this.T || (id === 'ball' && !this.marking)) return p;
    const dt = t - this.T;
    if (id === this.presser) {
      const k = Math.min(1, dt / this.pressMs);
      return [p[0] + (this.pressTo[0] - p[0]) * k, p[1] + (this.pressTo[1] - p[1]) * k];
    }
    if (id === 'me') return p;   // מסלול ההמשך שלו כבר כתוב (carryOn)
    const q = at(e.track, this.T - 100), glide = 5 * (1 - Math.exp(-dt / 500));
    return [p[0] + (p[0] - q[0]) * glide, p[1] + (p[1] - q[1]) * glide];
  }
  // אחרי החלטה: d = רגע ההחלטה, s = זמן מאז. מתחיל מהמקום שבו השחקן באמת היה.
  after(id, d, s, outcome, isTimeout) {
    const c = !isTimeout && s > 0 && outcome.goal && id !== 'gkA' && this.away.includes(id) && this.defend(d, outcome)[id];
    if (c && s > c.from) return c.at(s);
    // בלם שצמוד לחלוץ ממשיך איתו גם אחרי המסירה, חצי צעד מאחור ולצדו
    const man = !isTimeout && s > 0 && !outcome.goal && !outcome.beat && !outcome.tracks[id] && this.away.includes(id) && this.sc.marks?.[id];
    if (man) { const a = this.live(id, d), b = this.live(man, d), q = this.base(man, d, Math.max(0, s - 140 * soft(s / 500)), outcome), k = soft(s / 2600), dx = (a[0] - b[0]) * W, dy = (a[1] - b[1]) * L, side = dx < 0 ? -1 : 1; return [q[0] + (dx + (side * 1.7 - dx) * k) / W, q[1] + (dy + (-.7 - dy) * k) / L]; }
    if (!isTimeout && s > 0 && this.away.includes(id)) { const b = this.block(d, outcome)?.[id]; if (b) return b(s); }
    return this.base(id, d, s, outcome, isTimeout);
  }
  // אחרי מסירה טובה שלא נגמרת בשער: ההגנה שלהם מחזיקה קו ולא בורחת אחורה (הערה של אייל, 29.12.2026). הקרוב יוצא למי שמקבל עוד כשהכדור בדרך,
  // שני סוגר מהצד, הקו מצטמצם לצד הכדור ויורד רק כשהכדור מגיע אליו, והקשרים חוזרים אל מאחורי הכדור. אף אחד לא מגיע לכדור
  block(d, out) {
    if (this.marking || out.kind !== 'good' || out.goal || out.shot || out.beat || !out.tracks.ball || !this.sc.id.startsWith('p3-')) return null;
    if (this.wall?.d === d && this.wall.out === out) return this.wall.by;
    const by = {}, W0 = this.wall = { d, out, by: null, line: null }, H = .04, m = p => [p[0] * W, p[1] * L], tr = this.ballTrack(d, out), h = this.keep(d, out), N = Math.ceil((this.ends(d, out) + 2200) / 1000 / H);
    const B = [], F = []; for (let j = 0; j <= N; j++) B.push(m(this.move('ball', d, j * H * 1000, out)));
    for (let j = 0; j <= N; j++) { const t = j * H * 1000 - 220; let i = 1; while (i < tr.length && tr[i][0] <= t) i++; const last = h.id && t >= h.rest; F.push(t < 0 ? B[0] : last || i >= tr.length ? B[Math.min(N, j + 7)] : m(tr[i].slice(1))); }   // לאן הכדור הולך, ברבע שנייה איחור
    const ids = this.away.filter(i => i !== 'gkA' && !out.tracks[i] && !this.sc.marks?.[i]), done = this.home.concat(this.away.filter(i => out.tracks[i] || this.sc.marks?.[i])).map(id => { const P = []; for (let j = 0; j <= N; j++) P.push(j % 3 ? P[j - 1] : m(this.after(id, d, (j + 1) * H * 1000, out))); return { id, P }; });
    const S = Object.fromEntries(ids.map(id => { const a = m(this.base(id, d, 0, out)), b = m(this.live(id, d - 100)); return [id, { a, x: a[0], y: a[1], vx: (a[0] - b[0]) * 10 * .8, vy: (a[1] - b[1]) * 10 * .8, P: [a] }]; }));
    const back = id => /^[cf]/.test(id), cost = (id, f) => Math.hypot(S[id].x - f[0], S[id].y - f[1]) + (S[id].y > f[1] + 1 ? 2.5 : 0) + (/^s/.test(id) ? 6 : 0); let one = null, two = null, step = 0;
    for (let j = 1; j <= N; j++) {
      const f = F[j], paths = [0, 7, 14, 21, 28].map(k => [B[Math.min(N, j + k)], B[Math.min(N, j + k + 3)]]), calmBall = f[1] > m(this.live('me', d))[1] + 6;
      if (!step--) { step = 6; const o = [...ids].sort((p, q) => cost(p, f) - (p === one ? 2.5 : 0) - cost(q, f) + (q === one ? 2.5 : 0)); one = o[0]; two = o.slice(1).sort((p, q) => cost(p, f) - (p === two ? 2.5 : 0) - cost(q, f) + (q === two ? 2.5 : 0)).find(i => !(back(i) && back(one))) || null; }
      for (const id of ids) {
        const q = S[id]; let tx, ty, top, stop = 1;
        const g = [W / 2 - f[0], -f[1]], gn = Math.hypot(...g) || 1;
        if (id === one && cost(id, f) < (calmBall ? 16 : 30)) { tx = f[0] + g[0] / gn * 2.5; ty = f[1] + g[1] / gn * 2.5; top = 5.8; stop = .5; }
        else if (id === two && !calmBall) { const side = Math.sign(q.x - f[0]) || 1; tx = f[0] + side * 4; ty = f[1] + (q.y > f[1] ? 2 : -3); top = 5.2; }
        else if (back(id)) { tx = q.a[0] + Math.max(-6, Math.min(6, (f[0] - q.a[0]) * .24)); ty = Math.min(q.a[1], Math.max(8, f[1] - 7)); top = 5; }
        else if (/^s/.test(id)) { tx = q.a[0] + (f[0] - q.a[0]) * .2; ty = q.a[1] + Math.max(-12, Math.min(3, (f[1] - q.a[1]) * .4)); top = 3; }
        else { tx = q.a[0] + (f[0] - q.a[0]) * .3; ty = q.a[1] > f[1] ? Math.max(f[1] + 1, q.a[1] - 22) : Math.min(q.a[1], Math.max(12, f[1] - 4)); top = 4.7; }
        const dx = tx - q.x, dy = ty - q.y, n = Math.hypot(dx, dy) || 1, v = top * Math.min(1, Math.max(0, n - stop * .3) / 2.4); let wx = dx / n * v, wy = dy / n * v;
        for (const o of [...done.map(o => o.P[j]), ...ids.filter(i => i !== id).map(i => [S[i].x, S[i].y])]) { const ax = q.x - o[0], ay = q.y - o[1], r = Math.hypot(ax, ay) || .1; if (r < 2) { wx += ax / r * (2 - r) * 4; wy += ay / r * (2 - r) * 4; } }
        paths.forEach(([o, e], k) => { const ax = q.x - o[0], ay = q.y - o[1], r = Math.hypot(ax, ay) || .1, R = 2.3 - k * .12; if (r >= R) return; const ux = e[0] - o[0], uy = e[1] - o[1], un = Math.hypot(ux, uy), z = un > .5 ? Math.sign(ax * -uy + ay * ux) || 1 : 0, F = (R - r) * (k ? 5 : 8); wx += (z ? -uy / un * z : ax / r) * F; wy += (z ? ux / un * z : ay / r) * F; });   // זז מהדרך של הכדור ולא נוגע בו
        const wn = Math.hypot(wx, wy), cap = wn > 6.4 ? 6.4 / wn : 1, ex = (wx * cap - q.vx) / .2, ey = (wy * cap - q.vy) / .2, e = Math.hypot(ex, ey), lim = e > 8 ? 8 / e : 1;
        q.vx += ex * lim * H; q.vy += ey * lim * H;
      }
      for (const id of ids) { const q = S[id]; q.x = Math.max(1, Math.min(W - 1, q.x + q.vx * H)); q.y = Math.max(3, q.y + q.vy * H); const b = B[j], ax = q.x - b[0], ay = q.y - b[1], r = Math.hypot(ax, ay) || .1; if (r < 1.6) { const e = Math.min(.2, 1.6 - r); q.x += ax / r * e; q.y += ay / r * e; } q.P.push([q.x, q.y]); }
    }
    for (const id of ids) { const P = S[id].P; by[id] = s => { const k = Math.max(0, Math.min(N - .001, s / 1000 / H)), a = Math.floor(k), f = k - a; return [(P[a][0] + (P[a + 1][0] - P[a][0]) * f) / W, (P[a][1] + (P[a + 1][1] - P[a][1]) * f) / L]; }; }
    W0.line = s => Math.min(...ids.filter(back).map(i => by[i](s)[1]), 1); W0.by = by; return by;
  }
  base(id, d, s, outcome, isTimeout) {
    let p = this.move(id, d, s, outcome, isTimeout);
    if (!isTimeout && outcome.kind === 'good' && s > 0 && id !== 'gk' && outcome.tracks[id] && this.home.includes(id)) {      // בלי היסוס של רגע בין הריצה לקבלה
      const r = Math.min(240, s); let x = 0, y = 0; for (const [u, w] of [[-1, .15], [-.5, .22], [0, .26], [.5, .22], [1, .15]]) { const q = this.move(id, d, s + u * r, outcome, false); x += q[0] * w; y += q[1] * w; } p = [x, y]; }
    const f = this.flow(id, d, s, outcome, isTimeout), g = isTimeout ? null : this.momentum(id, d, s, outcome), h = isTimeout ? null : this.regroup(id, d, s, outcome); let x = p[0], y = p[1];
    for (const o of [f, g, h]) if (o) { x += o[0]; y += o[1]; } return f || g || h ? [x, y] : p;
  }
  // חבר שמקבל בריצה ומוסר הלאה לא נעצר: הוא ממשיך עוד כמה צעדים ומאט. אם הכדור מחכה אצלו, הכדור ממשיך איתו ומשם יוצא
  momentum(id, d, s, out) {
    if (this.marking || out.beat || !out.tracks.ball || !this.home.includes(id) && id !== 'ball') return null;
    if (this.push?.d !== d || this.push.out !== out) {
      const tr = this.ballTrack(d, out), list = []; this.push = { d, out, list }; const h = this.keep(d, out);
      for (let i = 1; i < tr.length; i++) {
        const t = tr[i][0], b = tr[i].slice(1), [q, who] = this.home.filter(x => x !== 'me' && x !== 'gk').map(x => [meters(this.script(x, d, t, out), b), x]).sort((x, y) => x[0] - y[0])[0] || [9];
        if (q > 1.6 || list.some(e => e.id === who) || h.id === who && t >= h.rest - 20) continue;
        const a = this.script(who, d, t - 160, out), c = this.script(who, d, t - 20, out), vx = (c[0] - a[0]) * W / .14, vy = (c[1] - a[1]) * L / .14, v = Math.hypot(vx, vy); if (v < 1.2 || v > 7) continue;
        const e = this.move(who, d, t + 60, out), f = this.move(who, d, t + 200, out); if (((f[0] - e[0]) * W * vx + (f[1] - e[1]) * L * vy) / .14 > v * v * .4) continue;   // המסלול כבר ממשיך בריצה
        let j = i; while (j + 1 < tr.length && meters(tr[j + 1].slice(1), b) < 1) j++; const n = tr[j + 1], k = Math.min(v, 5) / v * .8;   // עד מתי הכדור אצלו
        if (n && n[0] - tr[j][0] > 0 && meters(n.slice(1), b) / Math.max(1, n[0] - tr[j][0]) * 1000 < 7) continue;   // ממשיך להוביל לפי המסלול
        list.push({ id: who, t, off: tr[j][0], next: n ? n[0] : Infinity, dx: vx * k / W, dy: vy * k / L });
      }
    }
    for (const e of this.push.list) {
      if (id === e.id && s > e.t) { const u = (s - e.t) / 1000, g = (1 - Math.exp(-u / .8)); return [e.dx * g, e.dy * g]; }
      if (id === 'ball' && e.off > e.t + 60 && s > e.t && s < e.next) { const u = (Math.min(s, e.off) - e.t) / 1000, g = (1 - Math.exp(-u / .8)) * (s > e.off ? 1 - (s - e.off) / (e.next - e.off) : 1); return [e.dx * g, e.dy * g]; }
    }
    return null;
  }
  // אחרי מסירה אחורה: ההגנה שלנו מתקרבת לעזור למי שקיבל, ושני יריבים עולים ללחוץ בלי להגיע לכדור (הערה של אייל: "נעלם כאן כל ההגנה")
  regroup(id, d, s, out) {
    if (s <= 0 || this.marking || out.goal || out.shot || out.beat || !out.rec || !this.runs || ['me', 'ball', 'gk', 'gkA'].includes(id)) return null;
    if (this.group?.d !== d || this.group.out !== out) {
      const G = this.group = { d, out, by: {} }, tr = this.ballTrack(d, out), me = this.live('me', d), e = tr.at(-1), to = tr[1].slice(1); if ((to[1] - me[1]) * L < 5) return null;
      const t1 = tr[1][0], used = new Set([out.rec, ...Object.keys(out.tracks)]), spots = [], where = i => this.live(i, d + t1), R = [to[0] * W, to[1] * L], c = R[0] < W / 2 ? 1 : -1;
      const ways = out.rec === 'gk' ? [[9, -8], [-9, -9], [1, -17]] : [[c * 8.5, 1.5], [-c * 8.5, -2], [c * 3, -10]];
      const put = (ids, w, most) => { for (const [x, y] of w) { const a = [Math.max(4, Math.min(W - 4, R[0] + x)), Math.max(6, Math.min(L - 7, R[1] + y))], n = ids.filter(i => !G.by[i]).map(i => { const p = where(i); return [Math.hypot(p[0] * W - a[0], p[1] * L - a[1]), i, p]; }).sort((p, q) => p[0] - q[0])[0]; if (!n || n[0] > 45 || spots.some(q => Math.hypot(q[0] - a[0], q[1] - a[1]) < 3)) continue; spots.push(a); const k = Math.min(1, most / Math.max(.1, n[0])); G.by[n[1]] = [(a[0] - n[2][0] * W) * k / W, (a[1] - n[2][1] * L) * k / L, n[0] * k]; } };
      put(this.home.filter(i => i !== 'me' && i !== 'gk' && !used.has(i)), ways, Math.min(26, 4.4 * (t1 / 1000 + .9)));
      if (out.kind === 'neutral') put(this.away.filter(i => i !== 'gkA' && !used.has(i)), [[c * 2.5, -4.5], [-c * 6, -7]], Math.min(20, 4 * (t1 / 1000 + .9)));
    }
    const g = this.group.by[id]; if (!g) return null; const x = Math.max(0, Math.min(1, (s / 1000 - .15) / Math.max(1.2, g[2] / 4.4))), k = x < .2 ? x * x / .32 : x > .8 ? 1 - (1 - x) ** 2 / .32 : (x - .1) / .8; return [g[0] * k, g[1] * k];
  }
  // מהלך שנגמר בבעיטה: היריבים לא עומדים. הקרובים רצים לסגור על מי שעם הכדור, אחרים נכנסים לקו הבעיטה, והשאר חוזרים.
  // הם מאחרים ברגע: אף אחד לא מגיע לכדור, כך שהתוצאה לא משתנה. מי שהיה מגיע רץ קצת יותר לאט
  defend(d, out) {
    if (this.guards?.d === d && this.guards.out === out) return this.guards.by;
    const H = .04, g = out.goal, shot = g.from / 1000, end = g.to / 1000, N = Math.ceil((Math.max(out.durationMs, g.to) + 2600) / 1000 / H), m = p => [p[0] * W, p[1] * L];
    const B = []; for (let j = 0; j <= N + 20; j++) B.push(m(this.move('ball', d, j * H * 1000, out)));
    const ball = t => B[Math.max(0, Math.min(B.length - 1, Math.round(t / H)))], S = ball(shot), E = ball(end), n = Math.hypot(E[0] - S[0], E[1] - S[1]) || 1, u = [(E[0] - S[0]) / n, (E[1] - S[1]) / n], by = {}, done = ['gkA', ...this.home].map(id => { const P = []; for (let j = 0; j <= N; j++) P.push(j % 4 ? P[j - 1] : m(this.base(id, d, (j + 1.5) * H * 1000, out))); return { P, j0: 0 }; }), off = shot + Math.max(.25, Math.min(end - shot, .9 - shot)); let first = 0;   // כדי שלא ירוצו דרך אף אחד
    const ids = this.away.filter(i => i !== 'gkA').map(id => ({ id, p: m(this.base(id, d, 0, out)) })).sort((a, b) => Math.hypot(a.p[0] - S[0], a.p[1] - S[1]) - Math.hypot(b.p[0] - S[0], b.p[1] - S[1]));
    ids.forEach(({ id }, rank) => {
      const own = out.tracks[id], t0 = Math.max(.22 + rank % 4 * .07, own ? (own.at(-1)[0]) / 1000 : 0), j0 = Math.ceil(t0 / H); if (j0 >= N) return;
      const p0 = m(this.base(id, d, j0 * H * 1000, out)), pr = m(this.base(id, d, j0 * H * 1000 - 100, out)), side = Math.sign((p0[0] - S[0]) * -u[1] + (p0[1] - S[1]) * u[0]) || 1, twin = rank === 1 && side === first; if (!rank) first = side;
      const role = rank < 2 ? 'press' : rank < 5 ? 'cover' : 'back';
      let P;
      for (const pace of [1, .88, .76, .64, .5, .35, .2, 0]) {
        P = []; let [x, y] = p0, vx = (p0[0] - pr[0]) * 10, vy = (p0[1] - pr[1]) * 10, ok = true; const v0 = Math.hypot(vx, vy); if (v0 > 6) { vx *= 6 / v0; vy *= 6 / v0; }
        for (let j = j0; j <= N; j++) {
          P.push([x, y]); const t = j * H, b = ball(t); if (t < end && Math.hypot(b[0] - x, b[1] - y) < 1.25) { ok = false; break; }
          const f = ball(Math.min(t + .55, shot)), late = t > off ? Math.exp(-(t - off) / .45) : 1; let to, top, stop;
          if (role === 'press') { const a = twin ? 3.4 : 1.3, z = (twin ? 2.4 : 1.5) * side; to = [f[0] + u[0] * a - u[1] * z, f[1] + u[1] * a + u[0] * z]; top = 6.4; stop = .4; }
          else if (role === 'cover') { const k = Math.min(n * .6, 4 + (rank - 2) * 2.6), z = 1.7 + (rank - 2) * .5; to = [S[0] + u[0] * k - u[1] * side * z, S[1] + u[1] * k + u[0] * side * z]; top = 5.9; stop = .5; }
          else { to = [p0[0] + (S[0] - p0[0]) * .55, Math.min(p0[1], Math.max(S[1] + 3, 9))]; top = 4.8; stop = 1; }
          const dx = to[0] - x, dy = to[1] - y, q = Math.hypot(dx, dy) || 1, v = top * pace * late * Math.min(1, Math.max(0, q - stop * .3) / 2.2);
          let wx = dx / q * v, wy = dy / q * v;
          for (const o of done) { const c = o.P[j - o.j0]; if (!c) continue; const ax = x - c[0], ay = y - c[1], r = Math.hypot(ax, ay) || .1; if (r < 2.4) { const k = (2.4 - r) * 3.2, z = Math.sign(ax * vy - ay * vx) || 1; wx += ax / r * k + ay / r * k * .5 * z; wy += ay / r * k - ax / r * k * .5 * z; if (r < 1) { x += ax / r * (1 - r) * .14; y += ay / r * (1 - r) * .14; } } }
          const ex = (wx - vx) / .2, ey = (wy - vy) / .2, e = Math.hypot(ex, ey), lim = e > 7.5 ? 7.5 / e : 1; vx += ex * lim * H; vy += ey * lim * H; x += vx * H; y = Math.max(1, y + vy * H);
        }
        if (ok) break; P = null;
      }
      if (!P) return; done.push({ P, j0 });
      by[id] = { from: j0 * H * 1000, role, at: s => { const k = Math.max(0, Math.min(P.length - 1.001, s / 1000 / H - j0)), a = Math.floor(k), f = k - a; return [(P[a][0] + (P[a + 1][0] - P[a][0]) * f) / W, (P[a][1] + (P[a + 1][1] - P[a][1]) * f) / L]; } };
    });
    this.guards = { d, out, by }; return by;
  }
  // אחרי מסירה טובה שתי הקבוצות זזות עם הכדור: שלנו עולים, שלהם חוזרים לשער. ככה המהלך ממשיך ולא רק מי שקיבל
  flow(id, d, s, out, isTimeout) {
    if (s <= 0 || isTimeout || this.marking || out.kind !== 'good' || (out.goal && !out.flow) || out.shot || out.beat || out.tracks[id] || !out.tracks.ball || ['me', 'ball', 'gk', 'gkA'].includes(id)) return null;
    if (this.wave?.d !== d || this.wave.out !== out) {
      const H = .04, tr = this.ballTrack(d, out), b0 = tr[0].slice(1), P = [[0, 0]]; let v = [0, 0], q = [0, 0];
      for (let j = 1; j < 260; j++) { const b = at(tr, j * H * 1000 - 200), want = [Math.max(-4, Math.min(4, (b[0] - b0[0]) * W * .3)), Math.max(-24, Math.min(0, (b[1] - b0[1]) * L * .75))]; let g = want.map((x, i) => (x - q[i]) * 1.3); const n = Math.hypot(...g), c = n > 4 ? 4 / n : 1; v = v.map((x, i) => x + (g[i] * c - x) * H / .45); q = q.map((x, i) => x + v[i] * H); P.push(q); }
      this.wave = { d, out, P, H };
    }
    const { P, H } = this.wave, mine = this.home.includes(id), hold = !out.goal && this.sc.id.startsWith('p3-'); if (hold && !mine) return null; const k = Math.min(258.999, s / 1000 / H), a = Math.floor(k), o = [0, 1].map(i => (P[a][i] + (P[a + 1][i] - P[a][i]) * (k - a)));
    const part = mine ? .62 + (id.charCodeAt(0) + id.length * 3) % 5 * .06 : 1, y = this.live(id, d)[1] * L, low = mine ? 16 : 10, dy = o[1] * part;
    const line = hold && this.wall?.d === d && this.wall.out === out && this.wall.line ? this.wall.line(s) * L + .4 : 0, floor = Math.max(low, line);
    return [o[0] * part / W, (dy < 0 ? -soften(-dy, Math.max(0, y - floor)) : dy) / L];
  }
  move(id, d, s, outcome, isTimeout) {
    if (id === 'gkA' && !outcome.tracks.gkA) { const e = Math.min(s, outcome.goal ? outcome.goal.from : Infinity); return calm(x => e + x < 0 ? this.live('ball', d + e + x) : this.move('ball', d, e + x, outcome, isTimeout)); }
    const h = this.keep(d, outcome, isTimeout);
    if (h && s > h.at) {
      const u = (s - h.at) / 1000;
      if (id === h.id) return h.pos(u);
      if (id === 'ball') return h.ball(u);
    }
    if (h.id && id === 'ball' && s > h.at - 250) {
      const b = this.script(id, d, Math.min(s, h.rest), outcome, isTimeout), p = this.script(h.id, d, s, outcome, isTimeout), gap = meters(b, p);
      return gap < .5 ? [p[0] + h.side[0] / W, p[1] + h.side[1] / L] : b;
    }
    if (h.id && id === 'ball' && s > h.rest) return this.script(id, d, h.rest, outcome, isTimeout);
    let end = outcome.tracks[id] && id !== 'ball' && !this.marking ? outcome.tracks[id].at(-1)[0] - this.skip(outcome, isTimeout) : Infinity;
    if (end < Infinity) { this.script(id, d, 0, outcome, isTimeout); end = Math.max(end, this.capped?.t[id]?.end || 0); }
    if (s <= end || (h && id === h.id)) return this.script(id, d, s, outcome, isTimeout);
    return this.onward(id, d, s, Math.max(0, end), h, outcome, isTimeout);
  }
  // מתי המהלך נגמר: שנייה אחרי שמישהו השתלט על הכדור ואין לו למי למסור. בלי שניות שבהן רק מובילים כדור
  ends(d, out, isTimeout) { if (out.goal) return Math.min(out.durationMs, out.goal.to + 850); const h = this.keep(d, out, isTimeout); return h.id ? Math.min(out.durationMs, Math.max(h.at, h.rest) + 1000) : out.durationMs; }
  skip(outcome, isTimeout) { return isTimeout ? (outcome.tracks[this.presser]?.[1]?.[0] || 0) : 0; }
  // המסלול הכתוב נגמר: מי שצמוד לבעל הכדור ממשיך איתו, והשאר מאטים בהדרגה ולא קופאים
  onward(id, d, s, end, h, out, isTimeout) {
    const c = (h.on ||= {})[id] ||= (() => {
      const p = this.script(id, d, end, out, isTimeout), q = this.script(id, d, Math.max(0, end - 100), out, isTimeout), v = [(p[0] - q[0]) * W * 10, (p[1] - q[1]) * L * 10], n = Math.hypot(...v), f = n > 5 ? 5 / n : 1;
      const k = h.id && id !== h.id && end >= h.at ? h.pos((end - h.at) / 1000) : null;
      return { p, v: end > 50 ? v.map(x => x * f) : [0, 0], k: k && meters(k, p) < 4 ? k : null };
    })();
    const g = .6 * (1 - Math.exp(-(s - end) / 600)), now = this.script(id, d, s, out, isTimeout);
    if (c.k) { const e = h.pos((s - h.at) / 1000), w = .85 * soft((s - end) / 400); return [now[0] + (e[0] - c.k[0]) * w, now[1] + (e[1] - c.k[1]) * w]; }
    return [now[0] + c.v[0] * g / W, now[1] + c.v[1] * g / L];
  }
  // מי שהכדור נשאר אצלו: עוצר, מסתובב, מאיץ ומוביל אותו בנגיעות עד סוף המהלך. הכיוון לפי התרחיש, המהירות של שחקן אמיתי
  keep(d, out, isTimeout) {
    const c = this.held; if (c && c.d === d && c.out === out) return c;
    const r = this.held = { d, out, id: null, at: Infinity }, tr = this.ballTrack(d, out, isTimeout), skip = this.skip(out, isTimeout);
    if (this.marking || !tr || tr.length < 2 || out.shot || out.goal || out.loose) return r;
    const all = [...this.home, ...this.away], time = i => Math.max(0, tr[i][0] - skip), spot = (id, t) => this.script(id, d, t, out, isTimeout);
    const who = i => { const n = all.map(id => [meters(this.plain(id, d, time(i), out, isTimeout), tr[i].slice(1)), id]).sort((a, b) => a[0] - b[0])[0]; return n[0] < 2.7 ? n[1] : null; }, has = (id, i) => meters(this.plain(id, d, time(i), out, isTimeout), tr[i].slice(1)) < 2.7;
    let i = out.node || tr.length - 1; let id = out.rec || who(i);
    if (!id && out.kind === 'good' && i > 1) {     // כדור ארוך לאזור: החבר הקרוב רץ אליו
      const to = tr[i].slice(1), [q, near] = this.home.filter(x => x !== 'me' && x !== 'gk').map(x => [meters(this.live(x, d + time(i)), to), x]).sort((a, b) => a[0] - b[0])[0];
      if (q < 14) { const e = this.live(near, d + time(i)); id = near; this.fetch = { d, out, id, from: Math.max(0, Math.min(time(i - 1), time(i) - q * 260)), to: time(i), add: [to[0] - e[0], to[1] - e[1]] }; }
    } if (!id || id === 'me' || tr[i][2] > .985) return r;
    while (i > (out.node || 1) && has(id, i - 1)) i--;
    let at = time(i); while (at < 6000 && meters(spot(id, at), tr[i].slice(1)) > Math.max(1.3, meters(this.plain(id, d, time(i), out, isTimeout), tr[i].slice(1)) + .1)) at += 20;   // הכדור מחכה למי שעוד בדרך
    const m = p => [p[0] * W, p[1] * L], p0 = m(spot(id, at)), b0 = m(spot('ball', time(i))), before = m(spot(id, Math.max(0, at - 100))), end = m(tr.at(-1).slice(1)), mine = this.home.includes(id), foes = (mine ? this.away : this.home).filter(x => x !== 'gkA' && x !== 'gk');
    const v0 = [(p0[0] - before[0]) * 10, (p0[1] - before[1]) * 10], n0 = Math.hypot(...v0), cap = n0 > 5.5 ? 5.5 / n0 : 1; let vx = v0[0] * cap, vy = v0[1] * cap;
    const far = Math.hypot(end[0] - b0[0], end[1] - b0[1]), secs = (tr.at(-1)[0] - tr[i][0]) / 1000, keeper = id === 'gk' || id === 'gkA', held = mine && out.kind === 'bad';
    const foe = foes.map(x => m(spot(x, at))).sort((a, b) => Math.hypot(a[0] - p0[0], a[1] - p0[1]) - Math.hypot(b[0] - p0[0], b[1] - p0[1]))[0];
    let dir;
    if (far > 1.5) dir = [end[0] - b0[0], end[1] - b0[1]];
    else { const ax = foe ? p0[0] - foe[0] : 0, ay = foe ? p0[1] - foe[1] : 0, a = Math.hypot(ax, ay) || 1, g = held ? .2 : 1; dir = [ax / a * .9, ay / a * .9 + (mine ? -g : g)]; }
    const dn = Math.hypot(...dir) || 1; dir = dir.map(x => x / dn);
    if (n0 > 1.5 && !keeper && far <= 1.5) { const a = dir.map((x, i) => x * .45 + v0[i] / n0 * .8), q = Math.hypot(...a) || 1; dir = a.map(x => x / q); }   // בלי יעד כתוב: ממשיך לאן שרץ
    const top = held ? 3 : keeper ? 2.6 : far > 1.5 ? Math.max(3.8, Math.min(6, far / Math.max(.3, secs))) : 4.6, H = .02, P = [p0], N = Math.ceil((Math.max(out.durationMs, at) + 2600 - at) / 1000 / H), near = foes.map(x => [x, 0, 0]);
    const run = n0 > 1.5 && !keeper, from = m(this.live('me', d)), A = [Math.atan2(from[1] - p0[1], from[0] - p0[0])]; let [x, y] = p0;
    for (let j = 1; j <= N; j++) {
      const t = j * H; let wx = dir[0], wy = dir[1];
      if (!held && !(j % 5 - 1)) for (const f of near) { const o = this.flow(f[0], d, at + t * 1000, out, isTimeout), q = spot(f[0], at + t * 1000); [f[1], f[2]] = m(o ? [q[0] + o[0], q[1] + o[1]] : q); }
      if (!held) for (const f of near) {       // עוקף יריב שעומד בדרך
        const fx = x - f[1], fy = y - f[2], q = Math.hypot(fx, fy); if (q > 4 || fx * dir[0] + fy * dir[1] > 1) continue;
        const side = Math.sign(fx * -dir[1] + fy * dir[0]) || 1, k = (4 - q) / 4 * 1.6; wx += -dir[1] * side * k; wy += dir[0] * side * k;
      }
      if ((x < 3 && wx < 0) || (x > W - 3 && wx > 0)) wx *= Math.max(0, Math.min(x, W - x) - 1) / 2;
      const room = Math.max(0, Math.min(1, (Math.min(y, L - y) - 5) / 8)); if ((y < 13 && wy < 0) || (y > L - 13 && wy > 0)) wy *= room;
      if (run) { const w = 1 - soft(t / .9); wx = wx * (1 - w) + v0[0] / n0 * w; wy = wy * (1 - w) + v0[1] / n0 * w; }   // מי שקיבל בריצה ממשיך איתה, ורק אחר כך פונה
      const n = Math.max(1, Math.hypot(wx, wy)), v = Math.max(top * (t < .3 ? .4 : .4 + .6 * soft((t - .3) / .9)), run ? Math.min(n0, 5.5) * (1 - .45 * soft(t / 1.1)) : 0); wx *= v / n; wy *= v / n;
      const ex = (wx - vx) / .22, ey = (wy - vy) / .22, e = Math.hypot(ex, ey), lim = e > 7 ? 7 / e : 1;
      vx += ex * lim * H; vy += ey * lim * H; x += vx * H; y += vy * H; P.push([x, y]);
      const sp = Math.hypot(vx, vy), c = A[j - 1], ga = angleDiff(sp > 1 ? Math.atan2(vy, vx) : Math.atan2(dir[1], dir[0]), c); A.push(c + Math.max(-6, Math.min(6, ga * 7)) * H * soft(t / .3));
    }
    const pos = u => { const k = Math.max(0, Math.min(N - 1e-6, u / H)), a = Math.floor(k), f = k - a; return [P[a][0] + (P[a + 1][0] - P[a][0]) * f, P[a][1] + (P[a + 1][1] - P[a][1]) * f]; };
    // הכדור: נבלם על הרגל ומתגלגל ממנה קצת (cushion), נשאר ליד הרגל בסיבוב, ואז נגיעה קדימה כל שני צעדים
    // הכדור נעצר על הרגל שיצאה אליו, חצי מטר מהגוף בצד שממנו הוא בא, ולא נכנס לתוך הגוף
    const c0 = m(tr[i - 1].slice(1)), cd = Math.hypot(c0[0] - p0[0], c0[1] - p0[1]) || 1, side = [(c0[0] - p0[0]) / cd * .5, (c0[1] - p0[1]) / cd * .5];
    const back = Math.hypot(b0[0] - p0[0], b0[1] - p0[1]) < .5 ? side : [b0[0] - p0[0], b0[1] - p0[1]];
    const ball = u => {
      const p = pos(u), q = pos(u + .04), sp = Math.hypot(q[0] - p[0], q[1] - p[1]) / .04, k = Math.max(0, Math.min(N - 1e-6, u / H)), a = A[Math.floor(k)] + (A[Math.floor(k) + 1] - A[Math.floor(k)]) * (k % 1);
      const beat = ((u - .5) / .62 % 1 + 1) % 1, cushion = u < .6 ? .3 * Math.sin(u / .6 * Math.PI) : 0, push = u > .5 ? Math.sin(beat * Math.PI) * Math.min(1, (u - .5) / .4) * Math.max(0, sp - 1) * .15 : 0, g = .5 + push + cushion, w = 1 - soft(u / .3);
      return [(p[0] + Math.cos(a) * g * (1 - w) + back[0] * w) / W, (p[1] + Math.sin(a) * g * (1 - w) + back[1] * w) / L];
    };
    return Object.assign(r, { id, at, rest: time(i), node: i, side, pos: u => { const p = pos(u); return [p[0] / W, p[1] / L]; }, ball });
  }
  // המסלול הכתוב, בלי לרוץ מהר יותר מבן אדם: קטע שכתוב מהר מדי נפרס על יותר זמן
  script(id, d, s, out, isTimeout) {
    const tr = out.tracks[id]; if (id === 'ball' || !tr || this.marking) return this.plain(id, d, s, out, isTimeout);
    if (this.capped?.d !== d || this.capped.out !== out) this.capped = { d, out, t: {} };
    const c = this.capped.t[id] ??= (() => {
      if (!(this.away.includes(id) && !isTimeout && this.stride(d, out)) && !tr.some((n, i) => i && meters(n.slice(1), tr[i - 1].slice(1)) > (n[0] - tr[i - 1][0]) * .0078)) return 0;
      const P = [this.plain(id, d, 0, out, isTimeout)]; let [x, y] = P[0];
      for (let j = 1; j <= 350; j++) { const q = this.plain(id, d, j * 20, out, isTimeout), g = meters([x, y], q), k = g > .156 ? .156 / g : 1; x += (q[0] - x) * k; y += (q[1] - y) * k; P.push([x, y]); }
      P.end = P.findIndex(p => meters(p, P[350]) < .05) * 20; return P;
    })();
    if (!c) return this.plain(id, d, s, out, isTimeout);
    const k = Math.max(0, Math.min(349.999, s / 20)), a = Math.floor(k), f = k - a; return [c[a][0] + (c[a + 1][0] - c[a][0]) * f, c[a][1] + (c[a + 1][1] - c[a][1]) * f];
  }
  // מי שרץ כשמסרו לו ממשיך לרוץ, והכדור נמסר לפניו (הערה של אייל, 30.12.2026: המגן נעצר, הסתובב, קיבל והמשיך).
  // S = כמה רחוק מהמקום הכתוב הוא מקבל. כל מה שהוא עושה עם הכדור זז איתו, והמסירה הבאה יוצאת משם
  stride(d, out) {
    if (this.going?.d === d && this.going.out === out) return this.going.r;
    const c = this.going = { d, out, r: null }, id = out.to || out.rec, tr = out.tracks.ball, A = tr?.[1]?.[0] || 0;
    if (this.marking || !this.runs || !A || !id || id === 'gk' || out.beat || !this.home.includes(id)) return null;
    const own = out.tracks[id], m = p => [p[0] * W, p[1] * L], pt = m(tr[1].slice(1)), was = own ? m(at(own, A)) : m(this.pure(id, d));
    if (Math.hypot(was[0] - pt[0], was[1] - pt[1]) > 2.7) return null;                         // המסירה לא הגיעה אליו
    const p0 = m(this.live(id, d)), b = m(this.live(id, d - 160)), vx = (p0[0] - b[0]) / .16, vy = (p0[1] - b[1]) / .16, v0 = Math.hypot(vx, vy);
    if (v0 < .9) return null;
    const T0 = m(this.live(id, this.T)), T1 = m(this.live(id, this.T - 300)), quick = Math.hypot(T0[0] - T1[0], T0[1] - T1[1]) / .3;   // כמה מהר הוא רץ ברגע שהכדור הגיע אליך
    const me = m(this.live('me', d)), ux = vx / v0, uy = vy / v0, gap = Math.hypot(me[0] - p0[0], me[1] - p0[1]), come = ((me[0] - p0[0]) * ux + (me[1] - p0[1]) * uy) / gap;
    const top = come > .5 ? Math.max(2.2, Math.min(v0, 3.4)) : Math.max(Math.min(v0, 5.6), quick > 3 ? 3.4 : 2.2), a = A / 1000, far = u => v0 * u + (top - v0) * (u - .35 * (1 - Math.exp(-u / .35)));
    const foes = this.away.filter(i => i !== 'gkA' && !out.tracks[i]), late = own ? own.filter(n => n[0] > A).map(n => m(n.slice(1))) : [], inside = p => p[0] > 2 && p[0] < W - 2 && p[1] > 6 && p[1] < L - 6;
    // אם הדרך ישר חסומה או נגמר המגרש, הוא מתעקל קצת, ורק אם גם זה לא עוזר הוא מאט
    const tries = [1.8, 1.35].flatMap(room => [1, .8, .65].flatMap(f => [0, .3, -.3, .6, -.6, .9, -.9].map(w => [f, w, room]))).concat([[.45, 0, 1.35], [.45, .6, 1.35], [.45, -.6, 1.35], [.28, 0, 0]]);
    for (const [f, w, room] of tries) {
      const run = u => { const t = w * soft(u / a), c = Math.cos(t), n = Math.sin(t), e = far(u) * f; return [p0[0] + (ux * c - uy * n) * e, p0[1] + (ux * n + uy * c) * e]; }, q = run(a), S = [q[0] - was[0], q[1] - was[1]], D = Math.hypot(q[0] - me[0], q[1] - me[1]);
      if (f > .28 && (!inside(q) || late.some(p => !inside([p[0] + S[0], p[1] + S[1]])) || D / a > 22 || D < Math.min(5, gap * .7))) continue;
      if (f > .28 && out.kind !== 'bad') { let ok = true; for (let k = .1; k <= 1 && ok; k += .05) { const x = me[0] + (q[0] - me[0]) * k, y = me[1] + (q[1] - me[1]) * k; for (const o of foes) { const e = m(this.live(o, d + k * A)); if (Math.hypot(e[0] - x, e[1] - y) < room) { ok = false; break; } } } if (!ok) continue; }
      const cruise = (top + (v0 - top) * Math.exp(-a / .35)) * f, still = !late.some((p, i) => Math.hypot(p[0] - was[0], p[1] - was[1]) > 1.5);
      let last = 1; while (last + 1 < tr.length && Math.hypot(...(() => { const n = m(tr[last + 1].slice(1)), h = own ? m(at(own, tr[last + 1][0])) : was; return [n[0] - h[0], n[1] - h[1]]; })()) < 2.7) last++;
      return c.r = { id, A, f, w, S: [S[0] / W, S[1] / L], last, at: s => {
        const u = Math.max(0, s) / 1000; let p;
        if (u <= a) p = run(u); else if (still) { const e = cruise * .7 * (1 - Math.exp(-(u - a) / .7)); const c = Math.cos(w), n = Math.sin(w); p = [q[0] + (ux * c - uy * n) * e, q[1] + (ux * n + uy * c) * e]; }
        else { const n = m(at(own, s)); p = [n[0] + S[0], n[1] + S[1]]; }
        return [p[0] / W, p[1] / L];
      } };
    }
    return null;
  }
  plain(id, d, s, outcome, isTimeout) {
    const go = isTimeout ? null : this.stride(d, outcome); if (go && go.id === id) return go.at(s);
    const tr = id === 'ball' ? this.ballTrack(d, outcome, isTimeout) : outcome.tracks[id];
    const f = this.fetch;
    if (f && f.id === id && f.d === d && f.out === outcome) { const p = this.live(id, d + s), k = soft((s - f.from) / (f.to - f.from)); return [p[0] + f.add[0] * k, p[1] + f.add[1] * k]; }
    if (!tr) return this.live(id, id === this.presser ? d : d + s);
    const skip = isTimeout ? (outcome.tracks[this.presser]?.[1]?.[0] || 0) : 0, own = this.runs && !outcome.abs;
    const base = own ? this.pure(id, d) : this.live(id, d);
    if (go && !own && id !== 'ball' && meters(at(tr, go.A), at(outcome.tracks.ball, go.A)) < 3.5) { const p = at(tr, s), k = Math.min(1, s / go.A); return [p[0] + go.S[0] * k, p[1] + go.S[1] * k]; }
    const p = at(tr, s + skip), z = at(tr, skip), k = Math.max(0, 1 - s / 500), q = [p[0] + (base[0] - z[0]) * k, p[1] + (base[1] - z[1]) * k];
    if (!own || id === 'ball') return q;
    const o = this.carry(id, d, s, outcome, isTimeout); return [q[0] + o[0], q[1] + o[1]];
  }
  // מי שרץ בלי כדור כשמסרו: מקבל המסירה ממשיך בריצה והכדור מגיע אליו, והשאר חוזרים בהדרגה למסלול הכתוב
  pass(d, out, isTimeout) {
    const c = this.last; if (c && c.d === d && c.out === out) return c;
    const tr = out.tracks.ball, A = tr?.[1]?.[0] || 0, r = { d, out, A, own: null, shift: [0, 0], with: new Set() }; this.last = r;
    if (isTimeout || !A) return r;
    const pt = tr[1].slice(1), was = id => out.tracks[id] ? at(out.tracks[id], A) : this.pure(id, d + A), dist = id => meters(was(id), pt);
    const near = [...this.home, ...this.away].sort((a, b) => dist(a) - dist(b))[0];
    if (dist(near) > 2.6 || near === 'me') return r;
    r.own = near; const go = this.stride(d, out);
    if (go) { r.go = go; r.own = go.id; r.shift = go.S; for (const id in out.tracks) if (id !== 'ball' && this.away.includes(id) && dist(id) < 3.5) r.with.add(id); return r; }
    if (this.home.includes(near)) r.shift = this.off(near, d + A);
    else if (out.to) { const me = this.pure('me', d), k = Math.min(1, meters(me, pt) / Math.max(1, meters(me, this.pure(out.to, d)))), o = this.off(out.to, d + A); r.shift = [o[0] * k, o[1] * k]; }
    for (const id in out.tracks) if (id !== 'ball' && id !== near && this.away.includes(id) && dist(id) < 3.5) r.with.add(id);
    if (this.away.includes(near)) r.with.add(near);
    return r;
  }
  carry(id, d, s, out, isTimeout) {
    const r = this.pass(d, out, isTimeout), A = Math.max(r.A, 500), back = r.go ? 1 : 1 - soft((s - r.A) / 900);
    if (r.own === id && !r.with.has(id)) { const o = s < r.A ? this.off(id, d + s) : r.shift; return [o[0] * back, o[1] * back]; }
    const o = this.off(id, d + s), w = 1 - soft(s / (r.with.has(id) ? A : Math.max(A, 1600))), g = r.with.has(id) ? (r.go ? Math.min(1, s / r.A) : soft(s / Math.max(1, r.A))) * back : 0;
    return [o[0] * w + r.shift[0] * g, o[1] * w + r.shift[1] * g];
  }
  ballTrack(d, out, isTimeout) {
    const tr = out.tracks.ball; if (!tr || !this.runs) return tr;
    const go = isTimeout ? null : this.stride(d, out), last = tr.length - 1;
    if (go) return go.ball ||= tr.map(([ms, x, y], i) => i && i <= go.last && !(i === last && (out.shot || out.goal)) ? [ms, x + go.S[0], y + go.S[1]] : [ms, x, y]);
    if (out.abs) return tr;
    const r = this.pass(d, out, isTimeout); if (r.ball) return r.ball;
    return r.ball = tr.map(([ms, x, y], i) => {
      if (!i || (i === last && (out.shot || out.goal))) return [ms, x, y];
      const k = i === 1 ? 1 : 1 - soft((ms - r.A) / 900); return [ms, x + r.shift[0] * k, y + r.shift[1] * k];
    });
  }

  /* ---------- תנועה בלי כדור ---------- */
  // כמה השחקן זז מהמסלול הכתוב. ברגע T אף אחד לא זז ממנו כמעט, כך שהתמונה שעליה מחליטים היא התמונה של התרחיש
  off(id, t) {
    const R = this.runs[id]; if (!R) return [0, 0];
    let g = 0; const u = t - this.T - (R.lag || 0);
    if (R.D) {
      if (u >= 0) { const x = u * R.v / R.D; g = R.D * (R.pre ? 1 - Math.exp(-x) : 1 - Math.exp(-x) * (1 + x)); }
      else if (R.pre) {
        const w = R.S * .7, x = (u + R.S) / w;
        if (x >= 1) g = R.v * u;
        else if (x > 0) g = -R.v * (R.S - w) - R.v * w * (.5 - (x ** 3 - x ** 4 / 2));
        else g = -R.v * (R.S - w) - R.v * w * .5 + R.back * (1 - soft((u + R.S + 1200) / 1200));   // קודם צעד לכיוון הכדור, ואז פריצה
      }
    }
    const live = soft((t - (R.from ?? -1e9)) / 600), n = R.n;   // תזוזות קטנות במקום, כמו שחקן ערני
    const wx = .3 * Math.sin(t / 780 + n * 2.1) + .12 * Math.sin(t / 410 + n), wy = .3 * Math.sin(t / 890 + n * 1.3) + .12 * Math.cos(t / 370 + n * 3);
    return [(R.dx * g + wx * live) / W, (R.dy * g + wy * live) / L];
  }
  // בוחר לכל חבר ריצה. ריצה נכנסת רק אם התשובה הנכונה נשארת פנויה, ואף מסירה חסומה לא נפתחת בגללה
  addRuns(right, giver, go) {
    if (this.marking) return this;
    const T = this.T, times = [0, .25, .5, .75, 1].map(k => T + k * this.pressMs), mates = this.home.filter(id => id !== 'me' && id !== 'gk');
    const state = (id, d) => moveState(this, id, d).state, free = {}, moves = this.sc.moves || []; this.runs = null;
    for (const id of [...this.home, ...moves]) if (id !== 'me') free[id] = times.map(d => state(id, d) === 'free');
    const runs = this.runs = {}, m = id => { const p = this.pure(id, T); return [(p[0] - .5) * W, p[1] * L]; }, me = m('me');
    [...mates, ...this.away].forEach((id, n) => { if (id !== this.presser && id !== 'gkA') runs[id] = { n, D: 0, dx: 0, dy: 0, from: id === giver ? go : undefined }; });
    for (const id in free) times.forEach((d, i) => { const f = state(id, d) === 'free'; free[id][i] = id === right ? free[id][i] && f : free[id][i] || f; });
    const moved = id => { let s = 0; const k = this.ents[id].track; for (let i = 1; i < k.length; i++) s += k[i][0] <= T + 1 ? meters(k[i].slice(1), k[i - 1].slice(1)) : 0; return s; };
    const ok = who => {
      for (const d of times) {
        const y = this.away.filter(i => i !== 'gkA').map(i => this.live(i, d)[1]).sort((a, b) => a - b), line = y[1] === undefined ? 0 : Math.min(y[0], .5);
        for (const id of who) { const p = this.live(id, d); if (p[0] < .02 || p[0] > .98 || p[1] < .06 || p[1] > .97) return false; if (this.home.includes(id) && p[1] < line - .004) return false; }
      }
      for (const t of [-2600, -1200, 0, T / 2, ...times]) for (const id of who) { const p = this.live(id, t); if (p[0] < .01 || p[0] > .99) return false; for (const o of [...this.home, ...this.away]) if (o !== id && meters(p, this.live(o, t)) < 1.1 && meters(this.pure(id, t), this.pure(o, t)) > 1.1) return false; }
      for (const id in free) for (let i = 0; i < times.length; i++) if (id === right ? free[id][i] && state(id, times[i]) !== 'free' : !free[id][i] && state(id, times[i]) === 'free') return false;
      return true;
    };
    const deep = id => m(id)[1] < me[1] - 5, order = [...mates].sort((a, b) => (a === right) - (b === right) || m(a)[1] - m(b)[1]);
    for (const id of order) {
      const far = deep(id), own = moved(id) > 2.4, R = runs[id], wing = Math.abs(m(id)[0]) > 18, inside = -Math.sign(m(id)[0] || 1);
      const taken = new Set(Object.values(runs).filter(r => r.of).map(r => r.id));
      // השומרים שצמודים אליו הולכים איתו, קצת באיחור
      const marks = this.away.filter(o => runs[o] && !taken.has(o) && meters(this.pure(o, T), this.pure(id, T)) < 7.5);
      const keep = marks.map(o => ({ ...runs[o] })), dists = id === right ? [3, 2, 1.2] : far ? [6, 4.5, 3, 1.8] : [2.6, 1.8, 1];
      const turns = far ? (wing ? [0, .35, .8, -.3, 1.3] : [.3, -.3, .8, -.8, 1.4, -1.4]) : [1.9, -1.9, 2.8, 1.2, -1.2, 0]; let good = false;
      // מי שכבר רץ או יורד לקבל לא הופך כיוון (הערה של אייל: "החלוץ ירד לקבל ואז עלה")
      const k0 = this.pure(id, T - 500), k1 = this.pure(id, T), gx = (k1[0] - k0[0]) * W * 2, gy = (k1[1] - k0[1]) * L * 2, gn = Math.hypot(gx, gy), back = (dx, dy) => gn > 1.2 && dx * gx + dy * gy < gn * .2;
      if (gn > 1.2 && gy / gn > .4) { turns.unshift(2.8, -2.8, 2.1, -2.1); dists.splice(0, 9, 1, .6); }
      search: for (const D of dists) for (const a of turns) {
        const dx = Math.sin(a) * inside, dy = -Math.cos(a); if (back(dx, dy)) continue; const v = (far ? 3 + D * .32 : 2) / 1000, S = far ? 1250 + (R.n * 230) % 600 : 700;
        Object.assign(R, { D, dx, dy, v, S, back: far ? 1.5 : .4, pre: !own && id !== giver });
        marks.forEach(o => Object.assign(runs[o], { D: D * .92, dx, dy, v: v * .92, S, back: R.back, pre: R.pre, lag: 0, of: id, id: o }));
        if (ok([id, ...marks])) { good = true; break search; }
      }
      if (!good) { R.D = 0; marks.forEach((o, i) => { runs[o] = keep[i]; }); }
    }
    return this;
  }
}
const soften = (v, most) => most <= 0 ? 0 : most * (1 - Math.exp(-v / most));   // מאט בהדרגה לקראת הגבול
const soft = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);

export const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
// 0 = לכיוון השער של היריב, חיובי = ימינה
export const bearing = (from, to) => Math.atan2((to[0] - from[0]) * W, -(to[1] - from[1]) * L);

// מבט מסביב = השחקן הזיז את המבט הצידה מהכדור ועצר להסתכל, או הציץ וחזר. כל כיוון חדש הוא מבט נוסף.
// סופרים רק תזוזה של השחקן עצמו: אם הכדור זז והמבט נשאר במקום, זה לא מבט
export class Scan {
  constructor() { this.count = 0; this.seen = {}; this.prev = null; this.home(); }
  home() { this.away = false; this.peak = this.still = this.moved = 0; this.last = null; }
  look(yaw) { this.count++; this.last = yaw; this.moved = 0; }
  fresh(yaw) { return this.away && this.moved > .5 && (this.last === null || Math.abs(angleDiff(yaw, this.last)) > .6); }
  tick(yaw, me, ball, others, halfFov, dt) {
    const off = Math.abs(angleDiff(yaw, bearing(me, ball))), turn = this.prev === null ? 0 : Math.abs(angleDiff(yaw, this.prev));
    this.prev = yaw; this.moved += turn;
    this.still = turn < .00025 * dt ? this.still + dt : 0;          // פחות מ־15 מעלות בשנייה: המבט עצר
    if (off > .6) {
      this.away = true; this.peak = Math.max(this.peak, off);
      if (this.still >= 90 && this.fresh(yaw)) this.look(yaw);
    } else if (this.away && off < .45) {
      if (this.last === null && this.peak > .8 && this.moved > .5) this.count++;   // הצצה מהירה בלי לעצור
      this.home();
    }
    for (const [id, p, shown] of others)
      if (shown ?? Math.abs(angleDiff(yaw, bearing(me, p))) < halfFov * .92) this.seen[id] = (this.seen[id] || 0) + dt;
  }
  // בחרו באמצע תנועה: גם המבט האחרון נספר
  end() { if (this.prev !== null && this.fresh(this.prev)) this.look(this.prev); }
  saw(id) { return (this.seen[id] || 0) >= 120; }
}

// מסירה לשחקן שאין לו תשובה כתובה בתרחיש: מחשבים אם מישהו מיירט, ואם מי שקיבל נמצא בלחץ.
// זה חישוב פיזי בלבד, לא תוכן שהפאנל אישר, ולכן אף פעם לא "הכי טוב".
export function passOutcome(play, target, d) {
  const me = play.live('me', d), from = play.live(target, d), lofted = meters(me, from) > 30, v = lofted ? 19 : 16;
  // מי שבריצה מקבל את הכדור לפניו
  const lead = play.runs ? meters(me, play.live(target, d + meters(me, from) / v * 1000)) / v * 1000 : 0, to = play.runs ? play.live(target, d + lead) : from, D = meters(me, to), abs = !!play.runs;
  const arrive = D / v, dx = (to[0] - me[0]) * W / D, dy = (to[1] - me[1]) * L / D;
  let cut = null, near = null;
  for (const id of play.away) {
    const p = play.live(id, d + lead * .5), px = (p[0] - me[0]) * W, py = (p[1] - me[1]) * L;
    const s = px * dx + py * dy, h = Math.abs(px * dy - py * dx);
    if (!lofted && s > 1 && s < D && h < .9 + Math.max(0, s / v - .3) * 5 && (!cut || s < cut.s)) cut = { id, s };
    const gap = meters(abs ? play.live(id, d + lead) : p, to) - Math.max(0, arrive - .4) * 5;
    if (!near || gap < near.gap) near = { id, gap };
  }
  if (lofted && near.gap < 0) cut = { id: near.id, s: D };
  const ms = x => Math.round(x * 1000), lerp = k => [me[0] + (to[0] - me[0]) * k, me[1] + (to[1] - me[1]) * k];
  if (cut) {
    const t = ms(cut.s / v), q = lerp(cut.s / D), on = [q[0], q[1] + 5 / L];
    return { kind: 'bad', state: 'cut', abs, durationMs: t + 900, tracks: { ball: [[0, ...me], [t, ...q], [t + 900, ...on]], [cut.id]: [[0, ...play.live(cut.id, d)], [t, ...q], [t + 900, ...on]] } };
  }
  const t = ms(arrive), tight = near.gap < 3.5, p = play.live(near.id, d);
  const tracks = { ball: [[0, ...me], [t, ...to]], [target]: abs ? [0, .25, .5, .75, 1].map(k => [ms(arrive * k), ...play.live(target, d + arrive * k * 1000)]) : [[0, ...to]] };
  if (tight) { const k = Math.max(0, 1 - 1.4 / Math.max(1.4, meters(p, to))); tracks[near.id] = [[0, ...p], [t + 300, p[0] + (to[0] - p[0]) * k, p[1] + (to[1] - p[1]) * k]]; }
  return { rec: target, kind: tight ? 'bad' : 'neutral', state: tight ? 'tight' : 'free', abs, durationMs: t + 700, tracks };
}

/* ---------- בעיטה לשער ומעבר שחקן ---------- */
// sc.moves אומר מה מותר במהלך: goal = בעיטה, beatL / beatR = לעבור את מי שלוחץ משמאלו או מימינו (מהעיניים של השחקן).
// free = מצליח. כמו במסירות, הכול מחושב מהמקום שבו כולם נמצאים ברגע הנגיעה
export const MOVES = ['goal', 'beatL', 'beatR'];
export const isMove = id => MOVES.includes(id);
const mt = p => [p[0] * W, p[1] * L], un = p => [p[0] / W, p[1] / L], POST = 3.3, SHOT = 26;
export function moveState(play, id, d) { return id === 'goal' ? shotPlan(play, d) : isMove(id) ? beatPlan(play, id, d) : passOutcome(play, id, d); }
export function moveOutcome(play, id, d) { return id === 'goal' ? shoot(play, d) : isMove(id) ? beat(play, id, d) : passOutcome(play, id, d); }

// מה קורה בתשובה כתובה. כשמי שלוחץ עליך הוא גם זה שחוטף, מחשבים מהמקום שבו הוא נמצא עכשיו: במסלול הכתוב הוא היה רץ אחורה אל הכדור
export function optionOutcome(play, o, d) {
  if (isMove(o.target)) return moveOutcome(play, o.target, d);
  return play.sc.id.startsWith('p3-') && o.id !== play.sc.correctOptionId && (o.outcome.tracks[play.presser] || play.sc.marked?.some(id => o.outcome.tracks[id])) ? passOutcome(play, o.target, d) : o.outcome;
}

// שתי הפינות: מי חוסם בדרך, והאם השוער מגיע. מכוונים לנקודה על קו השער, ומשם הכדור ממשיך עד הרשת. נבחרת הפינה הטובה
function shotPlan(play, d, from = mt(play.live('me', d)), wait = 0, far = false) {   // far = רק לפינה הרחוקה מהמקום שבועטים ממנו
  const k = mt(guard(un(from)));
  let best = null;
  for (const side of far ? [from[0] > W / 2 ? -1 : 1] : [-1, 1]) {
    const gx = W / 2 + side * POST - from[0], g = Math.hypot(gx, from[1]), ux = gx / g, uy = -from[1] / g, deep = Math.min(1.7 / -uy, ux * side > 0 ? .3 / (ux * side) : 9), D = g + deep, to = [from[0] + ux * D, from[1] + uy * D], line = p => [(p[0] - from[0]) * ux + (p[1] - from[1]) * uy, Math.abs((p[0] - from[0]) * uy - (p[1] - from[1]) * ux)];
    let cut = null; for (const id of play.away) if (id !== 'gkA') { const p = mt(play.live(id, d + wait)), [s, h] = line(p); if (s > .6 && s < D && h < .7 + Math.max(0, s / SHOT - .25) * 4 && (!cut || s < cut.s)) cut = { id, s }; }
    const [ks, kh] = line(k), reach = .8 + Math.max(0, ks / SHOT - .25) * 4, room = kh - reach, state = cut ? 'block' : room > 0 && D < 27 ? 'free' : 'save', rank = { free: 2, save: 1, block: 0 }[state];
    if (!best || rank > best.rank || (rank === best.rank && room > best.room)) best = { state, rank, room, side, to, D, ux, uy, cut, ks, k, from };
  }
  return best;
}
const goalAt = (p, t0) => ({ from: Math.round(t0), to: Math.round(t0 + p.D / SHOT * 1000), dir: p.side });
function shoot(play, d) {
  const p = shotPlan(play, d), me = play.live('me', d), t = Math.round(p.D / SHOT * 1000), on = s => un([p.from[0] + p.ux * s, p.from[1] + p.uy * s]);
  if (p.state === 'free') return { kind: 'good', state: 'free', abs: true, goal: { ...goalAt(p, 0), seg: 1 }, durationMs: t + 1300, tracks: { ball: [[0, ...me], [t, ...un(p.to)]] }, events: [] };
  if (p.state === 'save') {
    const s = p.ks, q = on(s), ts = Math.round(s / SHOT * 1000), hand = [q[0] - p.side * 1.5 / W, q[1]], k = play.live('gkA', d);
    return { kind: 'bad', state: 'save', abs: true, goal: { from: 0, to: ts, dir: p.side, seg: 1, saved: true }, durationMs: ts + 1300, events: [],
      tracks: { ball: [[0, ...me], [ts, ...q], [ts + 900, q[0] + p.side * 6 / W, -.03]], gkA: [[0, ...k], [Math.max(120, ts - 250), hand[0], hand[1]]] } };
  }
  const ts = Math.max(120, Math.round((p.cut.s - .35) / SHOT * 1000)), q = on(p.cut.s - .35), b = un([p.from[0] + p.ux * p.cut.s * .5 + p.uy * 3.5, p.from[1] + p.uy * p.cut.s * .5 - p.ux * 3.5]);
  return { kind: 'bad', state: 'block', abs: true, durationMs: ts + 1500, events: [{ at: Math.max(0, ts - 220), id: p.cut.id, do: 'tackle' }], loose: true,
    tracks: { ball: [[0, ...me], [ts, ...q], [ts + 420, ...b], [ts + 1400, b[0], b[1] + 2 / L]], [p.cut.id]: [[0, ...play.live(p.cut.id, d)], [ts, ...on(p.cut.s)]] } };
}

// הקו מתחיל אצלך, עובר לידו ונגמר איפה שהמהלך אומר (sc.beat). סגור = הוא עומד בצד הזה. מכוסה = יש אחריו עוד אחד שמגיע
function beatPlan(play, id, d) {
  const me = mt(play.live('me', d)), P = mt(play.live(play.presser, d)), G = Math.max(.6, Math.hypot(P[0] - me[0], P[1] - me[1])), u = [(P[0] - me[0]) / G, (P[1] - me[1]) / G], k = id === 'beatR' ? 1 : -1, r = [-u[1] * k, u[0] * k];
  const end = play.sc.beat?.[id], C = end ? mt(end) : [me[0] + u[0] * 7 + r[0] * 6, me[1] + u[1] * 7 + r[1] * 6], c = [C[0] - me[0], C[1] - me[1]], D = Math.hypot(...c);
  // כמה מהצד הזה פנוי: הזווית בינו לבין המקום שרצים אליו
  const open = Math.atan2(c[0] * r[0] + c[1] * r[1], c[0] * u[0] + c[1] * u[1]);
  const tm = Math.max(.62, Math.min(1.1, (G - 2.2) / 7.7)), go = Math.max(0, Math.min(2.9 * tm, G - 1.9)), F = [me[0] + u[0] * go - r[0] * .3, me[1] + u[1] * go - r[1] * .3];
  const near = Math.max(1.3, G - 4.5 * tm - .4), stand = [me[0] + u[0] * Math.max(near, go + 1), me[1] + u[1] * Math.max(near, go + 1)], B = [stand[0] + r[0] * 1.35, stand[1] + r[1] * 1.35];
  const tb = tm + Math.max(.3, Math.hypot(B[0] - F[0], B[1] - F[1]) / 5), te = tb + Math.max(.4, Math.hypot(C[0] - B[0], C[1] - B[1]) / 6.6);
  const plan = { me, P, u, r, k, C, F, B, stand, tm, tb, te, G, open };
  if (C[0] < .8 || C[0] > W - .8 || C[1] < 1.5 || D < 3 || open < .42) return { ...plan, state: 'shut' };
  let cut = null;
  for (let t = tb; t <= te + .01; t += .1) { const q = (t - tb) / (te - tb), x = B[0] + (C[0] - B[0]) * q, y = B[1] + (C[1] - B[1]) * q;
    for (const o of play.away) if (o !== play.presser && o !== 'gkA' && !cut) { const p = mt(play.live(o, d)); if (Math.hypot(p[0] - x, p[1] - y) < .8 + Math.max(0, t - .5) * 4.6) cut = { id: o, t, at: [x, y] }; } }
  return { ...plan, cut, state: cut ? 'cover' : 'free' };
}
function beat(play, id, d) {
  const p = beatPlan(play, id, d), then = p.state === 'free' && play.sc.after?.[id], ms = x => Math.round(x * 1000), rid = play.presser, ST = .06;
  // נקודות הדרך: התקרבות איטית עם הטעיה לצד השני, ואז האצה לידו
  const stopAt = p.state === 'shut' ? p.tm + .28 : p.cut ? p.cut.t : Infinity;
  const K = p.state === 'shut' ? [[0, p.me], [p.tm, p.F], [p.tm + .28, [p.stand[0] + p.r[0] * .5 - p.u[0] * .6, p.stand[1] + p.r[1] * .5 - p.u[1] * .6]]] : [[0, p.me], [p.tm, p.F], [p.tb, p.B], [p.te, p.C]];
  const last = K.at(-1), prev = K.at(-2), sp = Math.min(6.6, Math.hypot(last[1][0] - prev[1][0], last[1][1] - prev[1][1]) / (last[0] - prev[0])), dir = [(last[1][0] - prev[1][0]), (last[1][1] - prev[1][1])], dn = Math.hypot(...dir) || 1;
  const cd = [p.C[0] - p.B[0], p.C[1] - p.B[1]], cn = Math.hypot(...cd) || 1;   // עד ההטעיה רצים ישר אליו, ואז חיתוך חד אחד ומשם ישר. בלי עיקולים
  const tan = K.map((a, i) => i === 0 ? [p.u[0] * 2.8, p.u[1] * 2.8] : i === 1 ? [p.u[0] * 2.6, p.u[1] * 2.6] : i === 2 && K.length === 4 ? [cd[0] / cn * 5.6, cd[1] / cn * 5.6] : i === K.length - 1 ? [dir[0] / dn * sp, dir[1] / dn * sp] : [0, 1].map(j => (K[i + 1][1][j] - K[i - 1][1][j]) / (K[i + 1][0] - K[i - 1][0])));
  const pos = t => {
    if (t >= last[0]) { const e = (t - last[0]), far = sp * .55 * (1 - Math.exp(-e / .55)); return [last[1][0] + dir[0] / dn * far, last[1][1] + dir[1] / dn * far]; }
    let i = 1; while (t > K[i][0]) i++; const a = K[i - 1], b = K[i], h = b[0] - a[0], x = (t - a[0]) / h, x2 = x * x, x3 = x2 * x;
    return [0, 1].map(j => (2 * x3 - 3 * x2 + 1) * a[1][j] + (x3 - 2 * x2 + x) * h * tan[i - 1][j] + (3 * x2 - 2 * x3) * b[1][j] + (x3 - x2) * h * tan[i][j]);
  };
  // הכדור: נגיעות קטנות, ונגיעה אחת גדולה ברגע שעוברים אותו
  const ball = t => { const a = pos(Math.max(0, t - .03)), b = pos(t + .05), v = [b[0] - a[0], b[1] - a[1]], n = Math.hypot(...v) || 1, q = pos(t), g = .6 + .4 * Math.sin(Math.max(0, t) * 5) ** 2 + 1.2 * Math.exp(-(((t - p.tb + .05) / .24) ** 2)), w = soft(t / .25); return [q[0] + (v[0] * g - v[1] * .34) / n * w, q[1] + (v[1] * g + v[0] * .34) / n * w]; };   // ליד רגל ימין, כדי שהגוף לא יסתיר אותו
  const far = p.state === 'free' ? then ? p.te : p.te + 1.9 : stopAt, tr = { ball: [], me: [] };
  for (let t = 0; t < far - ST / 2; t += ST) { tr.ball.push([ms(t), ...un(ball(t))]); }
  tr.ball[0] = [0, ...un(p.me)];
  const meEnd = p.state === 'free' ? p.te + 1.9 : stopAt + .5; for (let t = 0; t < meEnd; t += ST) tr.me.push([ms(t), ...un(pos(p.state === 'free' ? t : Math.min(t, stopAt + (1 - Math.exp(-(Math.max(0, t - stopAt)) / .25)) * .25)))]);
  // הוא נמשך להטעיה, נתקע רגע, ואז מסתובב ורודף
  const chase = [[0, ...un(p.P)]], start = p.stand.map((v, i) => v - p.r[i] * .75);
  if (p.state === 'shut') { const b = ball(stopAt), m = pos(stopAt), n = Math.hypot(b[0] - m[0], b[1] - m[1]) || 1; chase.push([ms(stopAt), ...un([b[0] + (b[0] - m[0]) / n * .55, b[1] + (b[1] - m[1]) / n * .55])]); }   // נעצר ליד הכדור ולא בתוך השחקן
  else { chase.push([ms(p.tm + .1), ...un(start)], [ms(p.tb + .15), ...un([start[0] - p.r[0] * .25, start[1] - p.r[1] * .25])]); const e = Math.min(meEnd, p.te + .5), q = pos(e), m = Math.hypot(q[0] - start[0], q[1] - start[1]), go = Math.min(1, 5 * (e - p.tb - .15) / m, Math.max(0, m - 2.2) / m); chase.push([ms(e), ...un([start[0] + (q[0] - start[0]) * go, start[1] + (q[1] - start[1]) * go])]); }
  tr[rid] = chase;
  const out = { kind: 'bad', state: p.state, abs: true, tracks: tr, beat: { dir: p.k, past: ms(p.tb), at: ms(Math.max(0, p.tm - .36)), end: ms(p.state === 'free' ? p.te : stopAt) }, events: [{ at: ms(Math.max(.05, p.tm)), id: 'me', do: 'touch' }] };
  if (p.state !== 'free') {
    const thief = p.cut?.id || rid, q = un(ball(stopAt)), t = ms(stopAt);
    tr.ball.push([t, ...q], [t + 900, q[0], q[1] + 5 / L]); out.node = tr.ball.length - 2; out.rec = thief;
    if (p.cut) tr[thief] = [[0, ...play.live(thief, d)], [ms(Math.max(0, stopAt - 1.6)), ...play.live(thief, d)], [t, ...q]].filter((k, i, a) => !i || k[0] > a[i - 1][0]);
    out.events.push({ at: Math.max(0, t - 260), id: thief, do: 'tackle' }); out.durationMs = t + 1100; return out;
  }
  out.kind = 'good'; out.events.push({ at: ms(p.tb - .1), id: 'me', do: 'touch' }); out.durationMs = ms(p.te) + 700;
  if (then) {                                          // מה עושים אחרי שעברנו: בועטים, או מוסרים לאחור למי שבא
    let t = p.te, at = ball(t); tr.ball.push([ms(t), ...un(at)]); out.events.push({ at: ms(t - .24), id: 'me', do: 'kick', to: null });
    if (then !== 'goal') {
      const to = mt(play.sc.arrive || play.live(then, d + ms(t))), D = Math.hypot(to[0] - at[0], to[1] - at[1]); out.events.at(-1).to = un(to); t += D / 15; const run = play.live(then, d);
      tr[then] = [[0, ...run], [ms(Math.max(.1, t - meters(run, un(to)) / 6)), ...run], [ms(t), ...un(to)]].filter((k, i, a) => !i || k[0] > a[i - 1][0]); tr.ball.push([ms(t), ...un([to[0], to[1] - .5])]); at = [to[0], to[1] - .5]; out.events.push({ at: ms(t - .24), id: then, do: 'kick' });
    }
    // בודקים מול השוער מהמקום שממנו בועטים
    const s = shotPlan(play, d, at, ms(t), !!play.sc.farPost); out.last = s.state; out.goal = { ...goalAt(s, ms(t)), seg: tr.ball.length }; tr.ball.push([out.goal.to, ...un(s.to)]); out.events.at(-1).to = un(s.to);
    out.durationMs = out.goal.to + 1100;
  }
  return out;
}

// אותו תרחיש בצד ההפוך, כולל הטקסטים
const LR = { 'ימני': 'שמאלי', 'שמאלי': 'ימני', 'ימינה': 'שמאלה', 'שמאלה': 'ימינה', 'ימין': 'שמאל', 'שמאל': 'ימין' };
export const swapLR = s => String(s).replace(/(^|[\s(\u05BE"'\u05F4])([הלבמו]?)(ימני|שמאלי|ימינה|שמאלה|ימין|שמאל)(?=[\s.,:;!?)\u05BE"'\u05F4]|$)/g, (_, a, pre, w) => a + pre + LR[w]);
export function mirror(sc) {
  const m = structuredClone(sc), flip = tr => tr.forEach(p => { p[1] = 1 - p[1]; });
  const all = o => Object.values(o?.tracks || {}).forEach(flip);
  for (const o of m.options) for (const g of [o.outcome?.goal, o.outcome?.shot]) if (g) g.dir = -g.dir;   // השוער קופץ לצד של הבעיטה
  m.entities.forEach(e => flip(e.track)); m.options.forEach(o => all(o.outcome)); all(m.timeoutOutcome);
  // ימין ושמאל של מעבר שחקן מתחלפים, והמקומות שרצים אליהם מתהפכים
  const LRm = id => id === 'beatL' ? 'beatR' : id === 'beatR' ? 'beatL' : id, keys = o => o && Object.fromEntries(Object.entries(o).map(([k, v]) => [LRm(k), v]));
  if (m.moves) { m.moves = m.moves.map(LRm); m.after = keys(m.after); m.beat = keys(m.beat); for (const k in m.beat) m.beat[k][0] = 1 - m.beat[k][0]; if (m.arrive) m.arrive[0] = 1 - m.arrive[0]; m.options.forEach(o => { o.id = LRm(o.id); o.target = LRm(o.target); }); m.correctOptionId = LRm(m.correctOptionId); }
  m.mirrored = true; return m;
}

// מהירות אמיתית לכדור. מסירה קצרה נוסעת בממוצע כ-13 מטר בשנייה, החלפת צד ארוכה כ-20, ובעיטה עד 26.
// קטע מהיר מזה נמתח, וכל השחקנים נמתחים איתו, כך שכולם מגיעים לאותם מקומות ביחד עם הכדור. hold = הזמן עד שהרגל פוגעת בכדור
export function realPace(out, hold = 0, shot = false) {
  const tr = out?.tracks?.ball; if (!tr || tr.length < 2) return out;
  const old = tr.map(n => n[0]), now = [old[0]];
  for (let i = 1; i < tr.length; i++) {
    const D = meters(tr[i - 1].slice(1), tr[i].slice(1)), kick = (shot && i === 1) || out.goal?.seg === i || (out.shot && out.shot.to === old[i]), v = kick ? SHOT : Math.min(20, 11 + D * .2);
    now.push(now[i - 1] + Math.max(old[i] - old[i - 1], Math.round((D < 3 && i > 1 ? 0 : D / v * 1000) + (i === 1 ? hold : 0))));
  }
  if (now.every((x, i) => x === old[i])) return out;
  const warp = x => { let i = 1; while (i < old.length - 1 && x > old[i]) i++; const a = old[i - 1], b = old[i]; return x >= b ? x - b + now[i] : Math.round(now[i - 1] + (x - a) * (now[i] - now[i - 1]) / (b - a || 1)); };
  const o = structuredClone(out); for (const id in o.tracks) o.tracks[id].forEach(n => { n[0] = warp(n[0]); });
  for (const g of [o.goal, o.shot]) if (g) { g.from = warp(g.from); g.to = warp(g.to); }
  o.events?.forEach(e => { e.at = warp(e.at); }); o.durationMs = warp(o.durationMs); return o;
}

// "תמונה בראש": על מי שואלים. שני חברים בכיוונים שונים, והיריב הכי קרוב אם ברור מי זה.
export function memoryTargets(play, names, rnd = Math.random) {
  const me = play.live('me', play.T), pos = id => play.live(id, play.T), dir = id => bearing(me, pos(id));
  const mates = play.home.filter(id => names[id] && id !== 'gk' && meters(pos(id), me) < 34).map(id => [rnd(), id]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  const near = [...play.away].sort((a, b) => meters(pos(a), me) - meters(pos(b), me));
  const clear = near.length > 1 && meters(pos(near[1]), me) - meters(pos(near[0]), me) > 1.5;
  const need = clear ? 2 : 3, out = [];
  for (const gap of [.6, .3, 0]) for (const id of mates) if (out.length < need && !out.includes(id) && [...out, ...(clear ? [near[0]] : [])].every(o => Math.abs(angleDiff(dir(id), dir(o))) >= gap)) out.push(id);
  return clear ? [...out, near[0]] : out;
}

// בעיטות לשער: הכדור הולך לפינה הרחוקה ונכנס לרשת, במקום לעבור דרך השוער. מחזיר מתי נבעט ולאן.
export function aimShot(out) {
  const tr = out?.tracks?.ball, e = tr?.at(-1), a = tr?.at(-2);
  if (!a || e[2] < .985 || Math.abs(e[1] - .5) > .06 || a[2] > .985) return null;
  if (!out.shot) { if (Math.abs(e[1] - .5) < .045) e[1] = .5 + (a[1] > .5 ? -1 : 1) * .041; e[2] = 1.013; out.shot = { from: a[0], to: e[0], dir: Math.sign(e[1] - .5) }; }
  return out.shot;
}
// מה השחקנים עושים עם הכדור אחרי ההחלטה: מי עוצר, מי בועט ומי מתקל, ומתי
export function ballEvents(play, d, out, isTimeout) {
  if (out.events) return out.events.map(e => ({ ...e })).sort((a, b) => a.at - b.at);
  const all = play.ballTrack(d, out, isTimeout) || [], held = play.keep(d, out, isTimeout), tr = held.id ? all.slice(0, held.node + 1) : all, skip = isTimeout ? (out.tracks[play.presser]?.[1]?.[0] || 0) : 0, ids = [...play.home, ...play.away], ev = [];
  const who = tr.map(([ms, x, y]) => {           // מי הכי קרוב לכדור בכל נקודה
    const near = ids.map(id => [meters(play.after(id, d, Math.max(0, ms - skip), out, isTimeout), [x, y]), id]).sort((a, b) => a[0] - b[0])[0];
    return y < .985 && y > .002 && near?.[0] < 2.6 ? near[1] : null;
  });
  if (held.id) who[held.node] = held.id;
  for (let i = 1; i < tr.length; i++) {
    const id = who[i], s = held.id && i === held.node ? held.at : Math.max(0, tr[i][0] - skip), n = tr[i + 1], last = ev.at(-1); if (!id) continue;
    const far = n ? meters(tr[i].slice(1), n.slice(1)) : 0;
    if (far > 9 && who[i + 1] !== id) { ev.push({ at: Math.max(0, s - 200), id, do: 'kick', look: n.slice(1) }); continue; }
    if (last?.id === id) continue;               // ממשיך לרוץ עם הכדור
    const v = meters(play.after(id, d, Math.max(0, s - 300), out, isTimeout), play.after(id, d, s, out, isTimeout)) / .3;
    ev.push({ at: Math.max(0, s - 200), id, do: play.away.includes(id) && v > 3.2 && far < 3 ? 'tackle' : 'trap' });
  }
  return ev;
}
