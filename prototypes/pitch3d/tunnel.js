// המנהרה שממנה יוצאים למגרש: מסך הפתיחה של התלת ממד. עומדת מחוץ לקו האמצע, והכול מצויר כאן, בלי קבצי תמונה
import * as THREE from './lib/three-lite.min.js';
import { W } from './logic.js?v=32';
const LEN = 5.75, WIDE = 2.3, HIGH = 2.75, X0 = W / 2 + .5;      // X0: הפתח

export function buildTunnel(scene) {
  const group = new THREE.Group(); scene.add(group);
  const face = (w, h, cw, ch, draw, x, y, z, rx = 0, ry = 0) => {
    const c = document.createElement('canvas'); c.width = cw; c.height = ch; draw(c.getContext('2d'), cw, ch);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, toneMapped: false })); m.position.set(x, y, z); m.rotation.set(rx, ry, 0, 'YXZ'); group.add(m);
  };
  // בהיר ליד הפתח וחשוך בפנים. from: באיזה צד של הציור נמצא הפתח
  const shade = (g, w, h, stops, from = 0) => { const q = g.createLinearGradient(from, 0, w - from, 0); stops.forEach(([a, c]) => q.addColorStop(a, c)); g.fillStyle = q; g.fillRect(0, 0, w, h); };
  const wall = from => (g, w, h) => {
    shade(g, w, h, [[0, '#c3c9b6'], [.3, '#87917f'], [.7, '#4c574f'], [1, '#313a35']], from);
    g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = 3;
    for (let r = 0; r < 11; r++) { const y = r * 50; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); for (let c = 0; c < 16; c++) { const x = c * 100 + r % 2 * 50; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 50); g.stroke(); } }
    g.fillStyle = 'rgba(30,96,62,.75)'; g.fillRect(0, 330, w, 220); g.fillStyle = 'rgba(242,239,230,.75)'; g.fillRect(0, 322, w, 9);
    shade(g, w, h, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(4,8,7,.45)']], from);
  };
  const mid = X0 + LEN / 2;
  face(LEN, HIGH, 1440, 550, wall(0), mid, HIGH / 2, WIDE / 2, 0, Math.PI); face(LEN, HIGH, 1440, 550, wall(1440), mid, HIGH / 2, -WIDE / 2);
  face(LEN, WIDE, 720, 250, (g, w, h) => { shade(g, w, h, [[0, '#a9ad98'], [.3, '#5f665b'], [1, '#1b211e']]); for (let i = 0; i < 5000; i++) { g.fillStyle = i % 2 ? 'rgba(0,0,0,.05)' : 'rgba(255,255,255,.05)'; g.fillRect(Math.random() * w, Math.random() * h, 3, 2); } }, mid, .012, 0, -Math.PI / 2);
  face(LEN, WIDE, 720, 250, (g, w, h) => { shade(g, w, h, [[0, '#59625a'], [.3, '#28302c'], [1, '#0c100e']]); g.fillStyle = '#fff7df'; for (const x of [250, 480]) g.fillRect(x, 95, 70, 60); }, mid, HIGH, 0, Math.PI / 2);
  face(1.8, .414, 1000, 230, (g, w, h) => {
    g.fillStyle = '#0c1a13'; g.fillRect(0, 0, w, h); g.strokeStyle = g.fillStyle = '#FFD23F'; g.lineWidth = 10; g.strokeRect(14, 14, w - 28, h - 28);
    g.font = '400 158px "Secular One",Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl'; g.fillText('יציאה מלחץ', w / 2, h / 2 + 6, w - 80);
  }, X0 + 1.2, HIGH - .27, 0, 0, Math.PI / 2);
  const on = [W / 2 - 9, 2, 0];                                    // קודם ישר החוצה לדשא, ורק אז פונים אל השחקן
  return { group, ms: 1900,
    view(cam, t) { cam.position.set(X0 + 5.5, 1.62 + Math.sin(t * 1.7) * .02, Math.sin(t * .85) * .05); cam.lookAt(X0, 1.2, 0); },
    // cam כבר במקום של המשחק. fly.p ו-fly.q: מאיפה יצאנו
    out(cam, fly) {
      const e = fly.e, b = cam.position, a = fly.p, u = 1 - e, k = e * e * (3 - 2 * e);
      b.set(...['x', 'y', 'z'].map((c, i) => a[c] * u * u + 2 * on[i] * e * u + b[c] * e * e)); cam.quaternion.copy(fly.q.clone().slerp(cam.quaternion, k));
      if (b.x < X0) group.visible = false;
    } };
}
