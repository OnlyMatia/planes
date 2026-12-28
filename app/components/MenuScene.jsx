const W = 1600;
const H = 900;

function ridge(base, height, rough, seed) {
  let path = `M0 ${H}`;
  for (let i = 0; i <= 64; i++) {
    const x = i / 64;
    let y = 0;
    let size = 1;
    let wave = 2.3;
    for (let k = 0; k < 5; k++) {
      y += (1 - 2 * Math.abs(Math.sin(x * wave * 3.1 + seed * (k + 1) * 1.7))) * size;
      size *= rough;
      wave *= 2.07;
    }
    path += `L${Math.round(x * W)} ${Math.round(base - y * height)}`;
  }
  return `${path}L${W} ${H}Z`;
}

const RIDGES = [
  { d: ridge(560, 74, 0.5, 4.1), top: '#4d5a72', foot: '#8f747c' },
  { d: ridge(640, 82, 0.46, 1.3), top: '#33445b', foot: '#66626f' },
  { d: ridge(735, 74, 0.44, 7.7), top: '#1d2c3e', foot: '#37424f' },
  { d: ridge(838, 48, 0.42, 2.9), top: '#0f1a26', foot: '#0c151f' },
];

const STARS = Array.from({ length: 70 }, (_, i) => {
  const a = (i * 0.61803) % 1;
  const b = (i * 0.38197 * (1 + (i % 7))) % 1;
  return [Math.round(a * W), Math.round(b * b * 430), i % 9 === 0 ? 1.8 : 1];
});

const JET = 'M0-74l3 18 4 22 5 14 38 40v9l-34-5-3 14 13 14v7l-19-4-3 6h-8l-3-6-19 4v-7l13-14-3-14-34 5v-9l38-40 5-14 4-22z';
const CLOUD = 'M0 40c-34 0-40-26-12-30 4-26 44-34 58-12 18-14 48-4 48 16 30-2 40 26 8 26z';

function Jet({ x, y, turn, size, tone = '#0b1420' }) {
  return <path d={JET} fill={tone} transform={`translate(${x} ${y}) rotate(${turn}) scale(${size})`} />;
}

const trail = (d, width = 5) => <path d={d} fill="none" stroke="#f3e9e6" strokeOpacity="0.5" strokeWidth={width} strokeLinecap="round" />;

const HILL = <path d="M960 900C1040 800 1080 752 1180 748H1480c60 0 80-14 120-22v174z" fill="#0d1723" />;

const ART = {
  ffa: (
    <>
      {trail('M1610 570C1500 556 1392 480 1374 356')}
      {trail('M1010 330C1080 250 1160 236 1214 262', 3)}
      <Jet x={1366} y={300} turn={-10} size={1.25} />
      <Jet x={1236} y={274} turn={116} size={0.62} tone="#16232f" />
      <Jet x={1530} y={236} turn={-64} size={0.38} tone="#2b3d52" />
    </>
  ),
  assault: (
    <>
      {HILL}
      <path d="M1150 752v-44h62v44zM1236 752v-98h-8l-10-30h62l-10 30h-8v98zM1300 752c0-68 110-68 110 0zM1424 752c0-68 110-68 110 0z" fill="#0d1723" />
      <path d="M1172 710l-8-34 40-20 16 32-24 22z" fill="#0d1723" />
      <path d="M1227 632h44M1231 642h36" stroke="#ff9478" strokeWidth="6" />
      <path d="M1336 750v-22h38v22zM1460 750v-22h38v22z" fill="#e7a37c" fillOpacity="0.7" />
      {trail('M1604 170C1520 176 1450 210 1406 268')}
      <Jet x={1380} y={312} turn={214} size={1.05} />
      <path d="M1296 474l8 20-5 24-9-20z" fill="#0b1420" />
    </>
  ),
  ground: (
    <>
      {HILL}
      <path d="M1096 762v-86l50-38 50 38v80zM1206 752V612l60-46 60 46v140zM1520 752V600h-12l8-30h84v182z" fill="#0d1723" />
      <path d="M1124 690h20v26h-20zM1236 632h20v30h-20zM1278 632h20v30h-20zM1550 622h20v30h-20z" fill="#e7a37c" fillOpacity="0.8" />
      <path d="M1366 752V560" stroke="#0d1723" strokeWidth="7" />
      <path d="M1369 566c30-16 46 14 82-2v52c-34 16-52-14-82 2z" fill="#ff9478" />
      <path d="M1388 752c-12-8-12-24 2-28l10-4 12-24h44l8 8h54v8h-52l6 10 14 2c14 4 14 20 2 28z" fill="#0d1723" />
    </>
  ),
  race: (
    <>
      <g fill="none">
        <circle cx="1130" cy="470" r="34" stroke="#ff9478" strokeOpacity="0.55" strokeWidth="5" />
        <circle cx="1216" cy="406" r="58" stroke="#ff9478" strokeOpacity="0.75" strokeWidth="8" />
        <circle cx="1372" cy="320" r="104" stroke="#ff9478" strokeWidth="13" />
      </g>
      {trail('M1610 330C1530 330 1450 326 1392 322')}
      <Jet x={1352} y={318} turn={-76} size={1} />
      <Jet x={1200} y={412} turn={-62} size={0.42} tone="#1b2a3b" />
    </>
  ),
  fleet: (
    <>
      <path d="M1010 250l70-26 40-28h60l14-22h40l8 22h120l60 20 190 14-70 34-230 26H1130z" fill="#0b1420" />
      <path d="M1120 236h70M1220 236h110M1360 240h60" stroke="#e7a37c" strokeOpacity="0.8" strokeWidth="5" strokeDasharray="10 8" />
      <path d="M1190 520l40-14 26-16h50l30 14 96 8-36 20-120 12z" fill="#26374b" />
      {trail('M1012 420C1090 400 1150 392 1210 392', 3)}
      <Jet x={1240} y={392} turn={88} size={0.5} tone="#142130" />
      <Jet x={1410} y={440} turn={70} size={0.8} />
      <Jet x={1490} y={360} turn={74} size={0.42} tone="#142130" />
    </>
  ),
};

export default function MenuScene({ mode = 'ffa', dim = false }) {
  const space = mode === 'fleet';
  return (
    <div aria-hidden="true" className="absolute inset-0 overflow-hidden bg-[#0a131c]">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMaxYMax slice" className="absolute inset-0 h-full w-full">
        <defs>
          <linearGradient id="menu-sky" x2="0" y2="1">
            <stop offset="0" stopColor="#0b1623" />
            <stop offset="0.36" stopColor="#1f3247" />
            <stop offset="0.54" stopColor="#5d5f74" />
            <stop offset="0.68" stopColor="#c98672" />
          </linearGradient>
          <radialGradient id="menu-moon">
            <stop offset="0.24" stopColor="#dfe9f2" stopOpacity="0.34" />
            <stop offset="1" stopColor="#dfe9f2" stopOpacity="0" />
          </radialGradient>
          {RIDGES.map((r, i) => (
            <linearGradient key={i} id={`menu-ridge-${i}`} x2="0" y2="1">
              <stop offset="0" stopColor={r.top} />
              <stop offset="0.75" stopColor={r.foot} />
            </linearGradient>
          ))}
        </defs>
        <rect width={W} height={H} fill="url(#menu-sky)" />
        <g fill="#e8eff3">
          {STARS.map(([x, y, r], i) => (
            <circle key={i} cx={x} cy={y} r={r} fillOpacity={0.75 - y / 700} />
          ))}
        </g>
        <circle cx="1052" cy="150" r="120" fill="url(#menu-moon)" />
        <circle cx="1052" cy="150" r="30" fill="#e9f0f5" />
        <g fill="#8b8696" fillOpacity="0.34">
          <path d={CLOUD} transform="translate(640 330) scale(2.6 0.8)" />
          <path d={CLOUD} transform="translate(1180 420) scale(3.4 0.9)" />
          <path d={CLOUD} transform="translate(150 410) scale(3 0.8)" />
        </g>
        {RIDGES.map((r, i) => (
          <g key={i}>
            {i === 3 && !space && ART[mode]}
            <path d={r.d} fill={`url(#menu-ridge-${i})`} />
          </g>
        ))}
        {space && ART.fleet}
      </svg>
      <div className="absolute inset-0" style={{ background: dim ? 'rgb(10 19 28 / 0.62)' : 'linear-gradient(90deg, rgb(10 19 28 / 0.9) 0, rgb(10 19 28 / 0.76) 40%, rgb(10 19 28 / 0) 78%)' }} />
    </div>
  );
}
