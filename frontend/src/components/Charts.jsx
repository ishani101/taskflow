// Small SVG charts (no chart library): bars, smooth area lines, donut, horizontal bars.
import { useEffect, useRef, useState } from 'react';

function useWidth() {
  const ref = useRef(null);
  const [w, setW] = useState(600);
  useEffect(() => {
    if (!ref.current) return undefined;
    const ro = new ResizeObserver(([e]) => setW(Math.max(200, e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/** grouped bar chart. series: [{ name, color, values[] }] */
export function Bars({ labels, series, height = 220, unit = '' }) {
  const [ref, W] = useWidth();
  const [hover, setHover] = useState(null);
  const P = { l: 28, r: 8, t: 14, b: 28 };
  const max = Math.max(1, ...series.flatMap((s) => s.values));
  const nice = Math.ceil(max / 4) * 4 || 4;
  const gw = (W - P.l - P.r) / labels.length;
  const bw = Math.min(26, (gw * 0.7) / series.length);
  const y = (v) => P.t + (1 - v / nice) * (height - P.t - P.b);
  return (
    <div className="chart" ref={ref}>
      <svg width={W} height={height}>
        {[0, 0.25, 0.5, 0.75, 1].map((k) => (
          <g key={k}><line x1={P.l} x2={W - P.r} y1={y(nice * k)} y2={y(nice * k)} className="grid" /><text x={P.l - 6} y={y(nice * k) + 4} className="axis" textAnchor="end">{Math.round(nice * k)}</text></g>
        ))}
        {labels.map((lab, i) => {
          const gx = P.l + gw * i + (gw - bw * series.length) / 2;
          return (
            <g key={lab + i} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={P.l + gw * i} y={P.t} width={gw} height={height - P.t - P.b} className={hover === i ? 'hover-col' : 'hit'} />
              {series.map((s, k) => {
                const h = height - P.b - y(s.values[i]);
                return <rect key={s.name} className="bar" x={gx + k * bw + 1} y={y(s.values[i])} width={bw - 3} height={Math.max(0, h)} rx={Math.min(6, (bw - 3) / 2)} fill={s.color} style={{ animationDelay: `${i * 40}ms` }} />;
              })}
              <text x={P.l + gw * i + gw / 2} y={height - 8} className="axis" textAnchor="middle">{lab}</text>
            </g>
          );
        })}
      </svg>
      {hover !== null && (
        <div className="chart-tip" style={{ left: P.l + gw * hover + gw / 2 }}>
          <b>{labels[hover]}</b>
          {series.map((s) => <span key={s.name}><i style={{ background: s.color }} />{s.name}: {s.values[hover]}{unit}</span>)}
        </div>
      )}
    </div>
  );
}

/** smooth line + soft area. series: [{ name, color, values[] }] */
export function Area({ labels, series, height = 220 }) {
  const [ref, W] = useWidth();
  const [hover, setHover] = useState(null);
  const P = { l: 28, r: 10, t: 14, b: 26 };
  const max = Math.max(1, ...series.flatMap((s) => s.values));
  const nice = Math.ceil(max / 4) * 4 || 4;
  const x = (i) => P.l + (i / Math.max(1, labels.length - 1)) * (W - P.l - P.r);
  const y = (v) => P.t + (1 - v / nice) * (height - P.t - P.b);
  const path = (vals) => vals.reduce((d, v, i) => {
    if (!i) return `M${x(0)},${y(v)}`;
    const x0 = x(i - 1), y0 = y(vals[i - 1]), x1 = x(i), y1 = y(v), cxp = (x0 + x1) / 2;
    return `${d} C${cxp},${y0} ${cxp},${y1} ${x1},${y1}`;
  }, '');
  const step = Math.ceil(labels.length / 6);
  return (
    <div className="chart" ref={ref}>
      <svg width={W} height={height} onMouseLeave={() => setHover(null)} onMouseMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        setHover(Math.max(0, Math.min(labels.length - 1, Math.round(((e.clientX - r.left - P.l) / (W - P.l - P.r)) * (labels.length - 1)))));
      }}>
        <defs>{series.map((s, i) => <linearGradient key={i} id={`ag${i}${s.name.replace(/\W/g, '')}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={s.color} stopOpacity="0.35" /><stop offset="1" stopColor={s.color} stopOpacity="0" /></linearGradient>)}</defs>
        {[0, 0.5, 1].map((k) => <g key={k}><line x1={P.l} x2={W - P.r} y1={y(nice * k)} y2={y(nice * k)} className="grid" /><text x={P.l - 6} y={y(nice * k) + 4} className="axis" textAnchor="end">{Math.round(nice * k)}</text></g>)}
        {series.map((s, i) => (
          <g key={s.name}>
            <path d={`${path(s.values)} L${x(labels.length - 1)},${height - P.b} L${x(0)},${height - P.b} Z`} fill={`url(#ag${i}${s.name.replace(/\W/g, '')})`} className="area" />
            <path d={path(s.values)} fill="none" stroke={s.color} strokeWidth="2.6" className="line" pathLength="1" />
          </g>
        ))}
        {labels.map((l, i) => (i % step === 0 || i === labels.length - 1 ? <text key={i} x={x(i)} y={height - 6} className="axis" textAnchor="middle">{l}</text> : null))}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={P.t} y2={height - P.b} className="cursor" />}
        {hover !== null && series.map((s) => <circle key={s.name} cx={x(hover)} cy={y(s.values[hover])} r="5" fill="var(--bg-2)" stroke={s.color} strokeWidth="2.5" />)}
      </svg>
      {hover !== null && (
        <div className="chart-tip" style={{ left: x(hover) }}>
          <b>{labels[hover]}</b>
          {series.map((s) => <span key={s.name}><i style={{ background: s.color }} />{s.name}: {s.values[hover]}</span>)}
        </div>
      )}
    </div>
  );
}

/** donut with legend. parts: [{ label, value, color }] */
export function Donut({ parts, size = 150, center }) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  const r = size / 2 - 12;
  const c = 2 * Math.PI * r;
  let acc = 0;
  const [hover, setHover] = useState(null);
  return (
    <div className="donut">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} className="ring-track" strokeWidth="16" />
        {parts.map((p, i) => {
          const len = (p.value / total) * c;
          const el = <circle key={p.label} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={p.color} strokeWidth={hover === i ? 22 : 16} strokeDasharray={`${Math.max(0, len - 3)} ${c}`} strokeDashoffset={-acc} transform={`rotate(-90 ${size / 2} ${size / 2})`} className="donut-seg" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} />;
          acc += len;
          return el;
        })}
        <text x="50%" y="48%" textAnchor="middle" className="donut-num">{hover !== null ? parts[hover].value : center ?? total}</text>
        <text x="50%" y="62%" textAnchor="middle" className="donut-sub">{hover !== null ? parts[hover].label : 'total'}</text>
      </svg>
      <ul className="legend">
        {parts.map((p, i) => <li key={p.label} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}><i style={{ background: p.color }} />{p.label}<b>{p.value}</b></li>)}
      </ul>
    </div>
  );
}
