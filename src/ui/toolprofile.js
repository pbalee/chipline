// Alakos maró profilja: átmérő és magasság pontonként, a csúcstól a szár felé, rajzzal.
import { parseProfile } from '../cnc/millstock.js';
const num = s => { const t = String(s).trim().replace(',', '.'); return /^\d+(\.\d+)?$/.test(t) ? parseFloat(t) : NaN; };

export function openProfile(app, t, done) {
  let P = (parseProfile(t.param) || [[0, 2], [2, 2], [5, 5]]).map(p => [String(+(p[1] * 2).toFixed(3)), String(p[0])]);
  const ok = () => { const Q = P.map(p => [num(p[0]), num(p[1])]); return Q.length > 1 && Q.every((q, i) => !Number.isNaN(q[0]) && !Number.isNaN(q[1]) && (!i || q[1] >= Q[i - 1][1])) && Q.some(q => q[0] > 0) && Q[0][1] === 0 ? Q : null; };
  const d = app.dialog({ title: `T${t.t}: alakos maró profilja`, buttons: [['Mégse', 'cancel'], ['Kész', 'ok', true]], body: '<div class="tp"><div class="tp-t"></div><svg class="tp-s" aria-hidden="true"></svg></div><p class="hint">Az első pont a csúcs, a magassága 0. Onnan haladj felfelé a szár felé. A rádiuszt több ponttal közelítsd. A forgás közben vágott átmérőt add meg; ami a szár felé vékonyodik, az felfelé húzva is vág.</p><p class="be-err" role="alert"></p>',
    onClose: v => { const Q = ok(); if (v === 'ok' && Q) { t.param = Q.map(q => `${q[0]}x${q[1]}`).join(' '); t.dia = Math.max(...Q.map(q => q[0])); done(); } } });
  const T = d.querySelector('.tp-t'), S = d.querySelector('.tp-s'), E = d.querySelector('.be-err'), B = d.querySelector('.dlg-foot button.primary');
  const draw = () => {
    const Q = ok(); B.disabled = !Q; E.textContent = Q ? '' : 'A magasság pontról pontra csak nőhet, és az első 0.'; if (!Q) return;
    const R = Math.max(...Q.map(q => q[0])) / 2, H = Q[Q.length - 1][1] || 1, top = H * 1.35 + 2, r = Q.map(q => [q[0] / 2, -q[1]]).concat([[Q[Q.length - 1][0] / 2, -top]]), l = r.map(p => [-p[0], p[1]]).reverse();
    S.setAttribute('viewBox', `${-R * 1.2 - 1} ${-top - 1} ${R * 2.4 + 2} ${top + 2}`); S.innerHTML = `<path d="M${r.concat(l).map(p => p.join(' ')).join('L')}Z"/>`;
  };
  const table = () => {
    T.innerHTML = `<table><tr><th>Ø</th><th>Magasság</th><th></th></tr>${P.map((p, i) => `<tr><td><input type="text" inputmode="decimal" data-i="${i}" data-k="0" value="${p[0]}"></td><td><input type="text" inputmode="decimal" data-i="${i}" data-k="1" value="${p[1]}"></td><td><button type="button" data-x="${i}" aria-label="Pont törlése" ${P.length < 3 ? 'disabled' : ''}>×</button></td></tr>`).join('')}</table><button type="button" data-add>Új pont</button>`;
    T.querySelectorAll('input').forEach(i => { i.oninput = () => { P[+i.dataset.i][+i.dataset.k] = i.value; i.classList.toggle('bad', Number.isNaN(num(i.value))); draw(); }; i.onfocus = () => i.select(); });
    T.querySelectorAll('[data-x]').forEach(b => { b.onclick = () => { P.splice(+b.dataset.x, 1); table(); draw(); }; });
    T.querySelector('[data-add]').onclick = () => { const e = P[P.length - 1]; P.push([e[0], String(+((num(e[1]) || 0) + 1).toFixed(3))]); table(); draw(); T.querySelector(`input[data-i="${P.length - 1}"]`).focus(); };
  };
  d.addEventListener('keydown', e => { if (e.key !== 'Enter' || !e.target.matches('.tp-t input')) return; e.preventDefault(); e.stopPropagation(); const A = [...T.querySelectorAll('input')], n = A[A.indexOf(e.target) + 1]; if (n) n.focus(); else T.querySelector('[data-add]').click(); }, true);
  table(); draw(); return d;
}
