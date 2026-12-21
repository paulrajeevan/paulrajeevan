import fs from 'node:fs';
import path from 'node:path';

const username = process.env.GITHUB_REPOSITORY_OWNER || 'paulrajeevan';
const token = process.env.GITHUB_TOKEN;

if (!token) {
  console.error('GITHUB_TOKEN is required.');
  process.exit(1);
}

const query = `
  query($login: String!) {
    user(login: $login) {
      contributionsCollection {
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              date
              contributionCount
            }
          }
        }
      }
    }
  }
`;

const res = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    'User-Agent': 'paulrajeevan-profile-graph',
  },
  body: JSON.stringify({ query, variables: { login: username } }),
});

if (!res.ok) {
  const txt = await res.text();
  throw new Error(`GitHub GraphQL error ${res.status}: ${txt.slice(0, 300)}`);
}

const payload = await res.json();
if (payload.errors?.length) {
  throw new Error(`GraphQL errors: ${JSON.stringify(payload.errors)}`);
}

const calendar = payload.data.user.contributionsCollection.contributionCalendar;
const allDays = calendar.weeks.flatMap((w) => w.contributionDays);
const days = allDays.slice(-31);
const recentTotal = days.reduce((s, d) => s + d.contributionCount, 0);
const maxCount = Math.max(4, ...days.map((d) => d.contributionCount));

// Chart geometry
const width = 900;
const height = 260;
const padLeft = 48;
const padRight = 28;
const padTop = 58;
const padBottom = 42;
const plotW = width - padLeft - padRight;
const plotH = height - padTop - padBottom;

const points = days.map((d, i) => {
  const x = padLeft + (days.length > 1 ? (i / (days.length - 1)) * plotW : plotW / 2);
  const y = padTop + plotH - (d.contributionCount / maxCount) * plotH;
  return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), date: d.date, count: d.contributionCount };
});

// Smooth cubic bezier line path
function buildSmoothPath(pts) {
  if (!pts.length) return '';
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const cx = Number(((prev.x + curr.x) / 2).toFixed(1));
    d += ` C ${cx} ${prev.y}, ${cx} ${curr.y}, ${curr.x} ${curr.y}`;
  }
  return d;
}

const linePath = buildSmoothPath(points);
const areaPath = `${linePath} L ${points[points.length - 1].x} ${(padTop + plotH).toFixed(1)} L ${points[0].x} ${(padTop + plotH).toFixed(1)} Z`;

// Horizontal grid lines (4 intervals)
const gridLines = [];
for (let step = 0; step <= 4; step++) {
  const val = Math.round((maxCount * step) / 4);
  const y = Number((padTop + plotH - (plotH * step) / 4).toFixed(1));
  gridLines.push(
    `<line x1="${padLeft}" y1="${y}" x2="${width - padRight}" y2="${y}" stroke="#1e293b" stroke-width="1" stroke-dasharray="4 4" />`,
    `<text x="${padLeft - 10}" y="${y + 4}" text-anchor="end" fill="#64748b" font-size="11" font-family="ui-monospace,SFMono-Regular,Menlo,monospace">${val}</text>`
  );
}

// X-axis labels every 5 days
const xLabels = points
  .filter((_, i) => i % 5 === 0 || i === points.length - 1)
  .map((p) => {
    const [, m, day] = p.date.split('-');
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const label = `${monthNames[Number(m) - 1]} ${Number(day)}`;
    return `<text x="${p.x}" y="${height - 16}" text-anchor="middle" fill="#64748b" font-size="11" font-family="ui-sans-serif,system-ui,sans-serif">${label}</text>`;
  });

// Data points
const dots = points.map((p, i) => {
  const r = p.count > 0 ? 3.8 : 2.2;
  const fill = p.count > 0 ? '#38bdf8' : '#334155';
  const delay = (i * 0.04).toFixed(2);
  return `<circle cx="${p.x}" cy="${p.y}" r="${r}" fill="${fill}" stroke="#0f172a" stroke-width="1.5" class="dot" style="animation-delay:${delay}s">
    <title>${p.date}: ${p.count} contribution${p.count === 1 ? '' : 's'}</title>
  </circle>`;
});

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" height="${height}" role="img" aria-label="Contribution Activity Graph for ${username}">
  <defs>
    <linearGradient id="strokeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#6366f1" />
      <stop offset="55%" stop-color="#818cf8" />
      <stop offset="100%" stop-color="#38bdf8" />
    </linearGradient>
    <linearGradient id="areaGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#6366f1" stop-opacity="0.38" />
      <stop offset="100%" stop-color="#0f172a" stop-opacity="0.02" />
    </linearGradient>
    <filter id="glow" x="-10%" y="-10%" width="120%" height="120%">
      <feGaussianBlur stdDeviation="2.5" result="blur" />
      <feMerge>
        <feMergeNode in="blur" />
        <feMergeNode in="SourceGraphic" />
      </feMerge>
    </filter>
    <style>
      .line-draw {
        stroke-dasharray: 1600;
        stroke-dashoffset: 1600;
        animation: draw 2s ease-out forwards;
      }
      .area-fade {
        opacity: 0;
        animation: fadeIn 1.4s ease-out 0.35s forwards;
      }
      .dot {
        opacity: 0;
        animation: fadeIn 0.4s ease-out forwards;
      }
      @keyframes draw {
        to { stroke-dashoffset: 0; }
      }
      @keyframes fadeIn {
        to { opacity: 1; }
      }
    </style>
  </defs>

  <rect width="${width}" height="${height}" rx="14" fill="#0f172a" />
  <rect x="0.75" y="0.75" width="${width - 1.5}" height="${height - 1.5}" rx="13.5" fill="none" stroke="#1e293b" stroke-width="1.5" />

  <text x="${padLeft}" y="31" fill="#818cf8" font-size="16" font-weight="700" font-family="ui-sans-serif,system-ui,sans-serif">
    Paul Rajeevan's Contribution Graph
  </text>
  <rect x="${width - 210}" y="14" width="182" height="26" rx="13" fill="#1e293b" />
  <text x="${width - 119}" y="31" text-anchor="middle" fill="#cbd5e1" font-size="12" font-weight="600" font-family="ui-sans-serif,system-ui,sans-serif">
    ${recentTotal} contributions (31d)
  </text>

  ${gridLines.join('\n  ')}
  <path d="${areaPath}" fill="url(#areaGrad)" class="area-fade" />
  <path d="${linePath}" fill="none" stroke="url(#strokeGrad)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" filter="url(#glow)" class="line-draw" />
  ${dots.join('\n  ')}
  ${xLabels.join('\n  ')}
</svg>`;

const outDir = path.resolve(process.cwd(), 'dist');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'activity-graph.svg'), svg, 'utf8');
console.log(`Generated dist/activity-graph.svg (${days.length} days, ${recentTotal} recent, ${calendar.totalContributions} yearly total).`);
