/* Grafici SVG leggeri, senza librerie esterne (funzionano offline). */
(function (global) {
  'use strict';

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /** Scala "rotonda" per gli assi: restituisce {max, step}. */
  function niceScale(v, ticks) {
    ticks = ticks || 4;
    if (v <= 0) return { max: ticks, step: 1 };
    const raw = v / ticks;
    const exp = Math.pow(10, Math.floor(Math.log10(raw)));
    const f = raw / exp;
    const nf = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
    const step = nf * exp;
    return { max: step * Math.ceil(v / step - 1e-9), step };
  }

  function compact(v) {
    const a = Math.abs(v);
    if (a >= 1000000) return (v / 1000000).toFixed(1).replace('.', ',') + 'M';
    if (a >= 10000) return Math.round(v / 1000) + 'k';
    if (a >= 1000) return (v / 1000).toFixed(1).replace('.', ',').replace(',0', '') + 'k';
    return String(Math.round(v));
  }

  /** Grafico a ciambella. data: [{value, color}] */
  function donut(data, centerTop, centerBottom) {
    const size = 210, r = 78, sw = 26, c = 2 * Math.PI * r;
    const total = data.reduce((s, d) => s + d.value, 0);
    let out = `<svg viewBox="0 0 ${size} ${size}" role="img" aria-label="${esc(centerTop)} ${esc(centerBottom)}">`;
    out += `<circle cx="105" cy="105" r="${r}" fill="none" stroke="rgba(255,255,255,0.06)" stroke-width="${sw}"/>`;
    if (total > 0) {
      let offset = 0;
      const gap = data.length > 1 ? 2 : 0;
      data.forEach((d) => {
        if (d.value <= 0) return;
        const len = (d.value / total) * c;
        const seg = Math.max(len - gap, 0.5);
        out += `<circle cx="105" cy="105" r="${r}" fill="none" stroke="${d.color}" stroke-width="${sw}"
          stroke-dasharray="${seg} ${c - seg}" stroke-dashoffset="${-offset}" transform="rotate(-90 105 105)"/>`;
        offset += len;
      });
    }
    out += `<text x="105" y="100" text-anchor="middle" style="fill:var(--text);font-size:22px;font-weight:700">${esc(centerTop)}</text>`;
    out += `<text x="105" y="122" text-anchor="middle" style="fill:var(--muted);font-size:12px">${esc(centerBottom)}</text>`;
    return out + '</svg>';
  }

  /**
   * Barre raggruppate. groups: [{label, values:[number]}], series: [{name, color}]
   */
  function bars(groups, series, opts) {
    opts = opts || {};
    const W = 340, H = opts.height || 180, pl = 36, pr = 6, pt = 10, pb = 24;
    const iw = W - pl - pr, ih = H - pt - pb;
    const sc = niceScale(Math.max(1, ...groups.flatMap((g) => g.values)));
    const maxV = sc.max;
    let out = `<svg viewBox="0 0 ${W} ${H}" role="img">`;
    for (let i = 0; i * sc.step <= maxV + 1e-9; i++) {
      const v = sc.step * i;
      const y = pt + ih - (v / maxV) * ih;
      out += `<line x1="${pl}" x2="${W - pr}" y1="${y}" y2="${y}" stroke="rgba(255,255,255,${i === 0 ? 0.18 : 0.06})"/>`;
      out += `<text x="${pl - 6}" y="${y + 4}" text-anchor="end">${compact(v)}</text>`;
    }
    const gw = iw / Math.max(groups.length, 1);
    const n = series.length;
    const bw = Math.min(22, (gw * 0.7) / n);
    groups.forEach((g, gi) => {
      const cx = pl + gw * gi + gw / 2;
      const start = cx - (bw * n) / 2;
      g.values.forEach((v, si) => {
        const h = (Math.max(v, 0) / maxV) * ih;
        const x = start + si * bw;
        const y = pt + ih - h;
        const color = (g.colors && g.colors[si]) || series[si].color;
        out += `<rect x="${x + 1}" y="${y}" width="${Math.max(bw - 2, 1)}" height="${Math.max(h, 0)}" rx="3" fill="${color}"><title>${esc(g.label)}: ${esc(opts.fmt ? opts.fmt(v) : v)}</title></rect>`;
      });
      const showLabel = groups.length <= 8 || gi % Math.ceil(groups.length / 8) === 0;
      if (showLabel) out += `<text x="${cx}" y="${H - 6}" text-anchor="middle">${esc(g.label)}</text>`;
    });
    return out + '</svg>';
  }

  /**
   * Linea dell'andamento del saldo.
   * points: [{x: indiceGiorno, y}], totalDays, ideal: [{x,y}] opzionale, labels: [{x, text}]
   */
  function line(points, totalDays, opts) {
    opts = opts || {};
    const W = 340, H = 180, pl = 40, pr = 8, pt = 10, pb = 24;
    const iw = W - pl - pr, ih = H - pt - pb;
    const ys = points.map((p) => p.y).concat((opts.ideal || []).map((p) => p.y), [0]);
    let maxV = Math.max(...ys), minV = Math.min(...ys);
    const sc = niceScale(Math.max(maxV - Math.min(minV, 0), 1));
    maxV = maxV > 0 ? sc.step * Math.ceil(maxV / sc.step - 1e-9) : 0;
    minV = minV < 0 ? -sc.step * Math.ceil(-minV / sc.step - 1e-9) : 0;
    if (maxV === minV) maxV = minV + sc.step;
    const nT = Math.round((maxV - minV) / sc.step);
    const X = (x) => pl + (x / Math.max(totalDays - 1, 1)) * iw;
    const Y = (y) => pt + ih - ((y - minV) / (maxV - minV)) * ih;
    let out = `<svg viewBox="0 0 ${W} ${H}" role="img">`;
    for (let i = 0; i <= nT; i++) {
      const v = minV + sc.step * i;
      const y = Y(v);
      out += `<line x1="${pl}" x2="${W - pr}" y1="${y}" y2="${y}" stroke="rgba(255,255,255,0.06)"/>`;
      out += `<text x="${pl - 6}" y="${y + 4}" text-anchor="end">${compact(v)}</text>`;
    }
    if (minV < 0) out += `<line x1="${pl}" x2="${W - pr}" y1="${Y(0)}" y2="${Y(0)}" stroke="rgba(224,135,106,0.6)" stroke-dasharray="3 3"/>`;
    if (opts.ideal && opts.ideal.length) {
      const d = opts.ideal.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join(' ');
      out += `<path d="${d}" fill="none" stroke="var(--beige)" stroke-width="1.5" stroke-dasharray="5 4" opacity="0.7"/>`;
    }
    if (points.length) {
      const d = points.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join(' ');
      const last = points[points.length - 1];
      const area = `${d} L${X(last.x).toFixed(1)},${Y(Math.max(minV, 0)).toFixed(1)} L${X(points[0].x).toFixed(1)},${Y(Math.max(minV, 0)).toFixed(1)} Z`;
      out += `<path d="${area}" fill="rgba(124,196,127,0.12)"/>`;
      out += `<path d="${d}" fill="none" stroke="var(--green)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
      out += `<circle cx="${X(last.x)}" cy="${Y(last.y)}" r="4" fill="var(--green)"/>`;
    }
    (opts.labels || []).forEach((l, k, arr) => {
      const anchor = k === 0 ? 'start' : k === arr.length - 1 ? 'end' : 'middle';
      out += `<text x="${X(l.x)}" y="${H - 6}" text-anchor="${anchor}">${esc(l.text)}</text>`;
    });
    return out + '</svg>';
  }

  global.Charts = { donut, bars, line, compact };
})(window);
