const fs = require('fs');

fs.mkdirSync('data', { recursive: true });
fs.mkdirSync('assets', { recursive: true });

const dataPath = 'data/messages.json';
let messages = [];

if (fs.existsSync(dataPath)) {
  try {
    messages = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
  } catch {
    messages = [];
  }
}

if (messages.length === 0) {
  messages.push({
    user: 'ishara-madu',
    tag: 'HOST',
    text: 'Lounge doors are open! Click any button above to leave your mark on the board.',
    time: 'PINNED'
  });
}

const eventName = process.env.EVENT_NAME;
let isIssuePosted = false;

if (eventName === 'issues') {
  const title = (process.env.ISSUE_TITLE || '').trim();
  const rawBody = process.env.ISSUE_BODY || '';
  const user = (process.env.ISSUE_USER || 'visitor').replace(/[^a-zA-Z0-9-]/g, '');
  const createdAt = process.env.ISSUE_CREATED_AT || new Date().toISOString();

  const match = title.match(/^\[(CHAT|HI|IDEA|VIBE|MSG)\]\s*(.*)$/i);
  if (!match) {
    console.log('Not a message board issue. Skipping.');
    process.exit(0);
  }

  const rawTag = match[1].toUpperCase();
  const tagMap = { CHAT: 'CHAT', MSG: 'CHAT', HI: 'WAVE', IDEA: 'IDEA', VIBE: 'VIBE' };
  const tag = tagMap[rawTag] || 'CHAT';

  const titleRest = (match[2] || '').trim();
  const cleanBody = rawBody.replace(/<!--[\s\S]*?-->/g, '').trim();

  let rawMsg = cleanBody || titleRest;
  if (!rawMsg && tag === 'WAVE') {
    rawMsg = 'Konnichiwa Ishara! Just stopped by your midnight lounge.';
  }
  if (!rawMsg) {
    console.log('Empty message. Skipping.');
    process.exit(0);
  }

  const cleanText = rawMsg.replace(/\r?\n+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180);
  const d = new Date(createdAt);
  const pad = (n) => String(n).padStart(2, '0');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const time = `${months[d.getUTCMonth()]} ${pad(d.getUTCDate())} • ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;

  messages.unshift({ user, tag, text: cleanText, time });
  messages = messages.slice(0, 8);
  isIssuePosted = true;
}

fs.writeFileSync(dataPath, JSON.stringify(messages, null, 2), 'utf8');

const esc = (s) => String(s)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

function wrapText(text, maxUnits = 74) {
  const words = text.split(' ');
  const lines = [];
  let current = '';

  const charWeight = (ch) => (ch.charCodeAt(0) > 127 ? 1.55 : 1);
  const strWeight = (str) => [...str].reduce((a, c) => a + charWeight(c), 0);

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (current && strWeight(candidate) > maxUnits) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 3);
}

const tagStyles = {
  HOST: { bg: '#3B1234', border: '#F472B6', text: '#FBCFE8', ring: '#F472B6', label: 'HOST' },
  CHAT: { bg: '#0C2D48', border: '#38BDF8', text: '#BAE6FD', ring: '#38BDF8', label: 'CHAT' },
  WAVE: { bg: '#083344', border: '#06B6D4', text: '#A5F3FC', ring: '#06B6D4', label: 'WAVE' },
  IDEA: { bg: '#2E1065', border: '#A78BFA', text: '#DDD6FE', ring: '#A78BFA', label: 'IDEA' },
  VIBE: { bg: '#4A044E', border: '#E879F9', text: '#F5D0FE', ring: '#E879F9', label: 'VIBE' }
};

async function fetchAvatarDataUri(username) {
  try {
    const res = await fetch(`https://github.com/${encodeURIComponent(username)}.png?size=96`);
    if (!res.ok) return null;
    const mime = (res.headers.get('content-type') || 'image/png').split(';')[0];
    const buf = Buffer.from(await res.arrayBuffer());
    return `data:${mime};base64,${buf.toString('base64')}`;
  } catch {
    return null;
  }
}

(async () => {
  const avatars = await Promise.all(messages.map((m) => fetchAvatarDataUri(m.user)));

  const width = 860;
  const headerH = 60;
  const gap = 14;
  let cursorY = headerH + 18;

  const clipDefs = [];
  const cardsSvg = [];

  messages.forEach((msg, idx) => {
    const style = tagStyles[msg.tag] || tagStyles.CHAT;
    const lines = wrapText(msg.text, 74);
    const cardH = Math.max(76, 44 + lines.length * 21 + 14);
    const y = cursorY;

    const avatarCx = 46;
    const avatarCy = y + 32;
    const avatarR = 22;

    clipDefs.push(`<clipPath id="av-${idx}"><circle cx="${avatarCx}" cy="${avatarCy}" r="${avatarR}"/></clipPath>`);

    const initials = esc((msg.user || 'U').slice(0, 2).toUpperCase());
    const avatarEl = avatars[idx]
      ? `<image href="${avatars[idx]}" x="${avatarCx - avatarR}" y="${avatarCy - avatarR}" width="${avatarR * 2}" height="${avatarR * 2}" clip-path="url(#av-${idx})" preserveAspectRatio="xMidYMid slice"/>`
      : `<circle cx="${avatarCx}" cy="${avatarCy}" r="${avatarR}" fill="#1E293B"/><text x="${avatarCx}" y="${avatarCy + 5}" text-anchor="middle" fill="#F8FAFC" font-size="13" font-weight="700" class="f-ui">${initials}</text>`;

    const userDisplay = `@${msg.user}`;
    const pillX = 104 + Math.min(userDisplay.length * 8.6 + 14, 240);
    const pillW = style.label.length * 7.6 + 22;

    const textLinesSvg = lines
      .map((line, li) => `<text x="104" y="${y + 52 + li * 21}" fill="#E2E8F0" font-size="14" class="f-ui">${esc(line)}</text>`)
      .join('\n      ');

    cardsSvg.push(`
    <g>
      <circle cx="${avatarCx}" cy="${avatarCy}" r="${avatarR + 2.5}" fill="none" stroke="${style.ring}" stroke-width="2" stroke-opacity="0.85"/>
      ${avatarEl}
      <rect x="84" y="${y}" width="752" height="${cardH}" rx="16" fill="#111A36" stroke="${style.border}" stroke-opacity="0.32" stroke-width="1.2"/>
      <rect x="84" y="${y + 12}" width="3.5" height="${cardH - 24}" rx="2" fill="${style.ring}"/>
      <text x="104" y="${y + 26}" fill="${style.ring}" font-size="14" font-weight="700" class="f-mono">${esc(userDisplay)}</text>
      <rect x="${pillX}" y="${y + 11}" width="${pillW}" height="20" rx="10" fill="${style.bg}" stroke="${style.border}" stroke-opacity="0.7" stroke-width="1"/>
      <text x="${pillX + pillW / 2}" y="${y + 24.5}" text-anchor="middle" fill="${style.text}" font-size="10.5" font-weight="700" class="f-mono">${style.label}</text>
      <text x="818" y="${y + 25}" text-anchor="end" fill="#64748B" font-size="11.5" class="f-mono">${esc(msg.time)}</text>
      ${textLinesSvg}
    </g>`);

    cursorY += cardH + gap;
  });

  const totalH = cursorY + 12;

  const svg = `<svg width="${width}" height="${totalH}" viewBox="0 0 ${width} ${totalH}" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="boardBg" x1="0" y1="0" x2="${width}" y2="${totalH}" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#090D1E"/>
      <stop offset="55%" stop-color="#0D142B"/>
      <stop offset="100%" stop-color="#13102B"/>
    </linearGradient>
    <linearGradient id="frameGrad" x1="0" y1="0" x2="${width}" y2="${totalH}" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#38BDF8" stop-opacity="0.75"/>
      <stop offset="50%" stop-color="#8B5CF6" stop-opacity="0.55"/>
      <stop offset="100%" stop-color="#F472B6" stop-opacity="0.75"/>
    </linearGradient>
    ${clipDefs.join('\n    ')}
    <style>
      .f-ui { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; }
      .f-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
      @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.35; } }
      .live-dot { animation: pulse 1.8s ease-in-out infinite; }
    </style>
  </defs>
  <rect x="1.5" y="1.5" width="${width - 3}" height="${totalH - 3}" rx="20" fill="url(#boardBg)" stroke="url(#frameGrad)" stroke-width="1.8"/>
  <path d="M1.5 21.5C1.5 10.45 10.45 1.5 21.5 1.5H${width - 21.5}C${width - 10.45} 1.5 ${width - 1.5} 10.45 ${width - 1.5} 21.5V${headerH}H1.5V21.5Z" fill="#0B1126"/>
  <line x1="1.5" y1="${headerH}" x2="${width - 1.5}" y2="${headerH}" stroke="#1E293B" stroke-width="1.2"/>
  <circle cx="26" cy="30" r="5.5" fill="#F43F5E"/>
  <circle cx="45" cy="30" r="5.5" fill="#F59E0B"/>
  <circle cx="64" cy="30" r="5.5" fill="#22C55E"/>
  <text x="90" y="35" fill="#F8FAFC" font-size="13.5" font-weight="700" class="f-mono">MIDNIGHT LOUNGE // LIVE FEED</text>
  <rect x="708" y="17" width="128" height="26" rx="13" fill="#0F172A" stroke="#F472B6" stroke-opacity="0.5"/>
  <circle cx="725" cy="30" r="4" fill="#F472B6" class="live-dot"/>
  <text x="737" y="34" fill="#FBCFE8" font-size="11" font-weight="700" class="f-mono">${messages.length} LIVE SIGNALS</text>
  ${cardsSvg.join('\n')}
</svg>`;

  fs.writeFileSync('assets/live-board.svg', svg, 'utf8');

  let readme = fs.readFileSync('README.md', 'utf8');
  const ver = Date.now();
  const repo = process.env.GITHUB_REPOSITORY || 'ishara-madu/ishara-madu';
  const branch = process.env.GITHUB_REF_NAME || 'main';
  const boardRegex = /<!-- BOARD:START -->[\s\S]*?<!-- BOARD:END -->/;
  const newBoardBlock = `<!-- BOARD:START -->\n<div align="center">\n  <img src="https://raw.githubusercontent.com/${repo}/${branch}/assets/live-board.svg?v=${ver}" width="100%" alt="Midnight Lounge Live Message Board" />\n</div>\n<!-- BOARD:END -->`;

  if (boardRegex.test(readme)) {
    readme = readme.replace(boardRegex, newBoardBlock);
  }

  if (isIssuePosted) {
    readme = readme.replace(
      /(SIGNALS%20LOGGED-)(\d+)(-06B6D4)/,
      (_, prefix, num, suffix) => `${prefix}${Number(num) + 1}${suffix}`
    );
  }

  fs.writeFileSync('README.md', readme, 'utf8');

  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, 'updated=true\n');
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `is_issue=${isIssuePosted}\n`);
  }
  console.log('Successfully rendered assets/live-board.svg');
})();
