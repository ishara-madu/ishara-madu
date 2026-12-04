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
  const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const time = `${months[d.getUTCMonth()]} ${pad(d.getUTCDate())} · ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;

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

function wrapText(text, maxUnits = 86) {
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
  HOST: { bg: '#E63946', border: '#E63946', text: '#FFFFFF', accent: '#E63946', label: 'HOST' },
  CHAT: { bg: '#21262D', border: '#30363D', text: '#E6EDF3', accent: '#6E7681', label: 'MSG' },
  WAVE: { bg: '#16202A', border: '#388BFD', text: '#79C0FF', accent: '#388BFD', label: 'HI' },
  IDEA: { bg: '#262012', border: '#9E6A03', text: '#E3B341', accent: '#D29922', label: 'IDEA' },
  VIBE: { bg: '#271722', border: '#BF4B8A', text: '#F778BA', accent: '#DB61A2', label: 'VIBE' }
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
  const headerH = 54;
  const gap = 16;
  let cursorY = headerH + 20;

  const clipDefs = [];
  const cardsSvg = [];

  messages.forEach((msg, idx) => {
    const style = tagStyles[msg.tag] || tagStyles.CHAT;
    const lines = wrapText(msg.text, 86);
    const cardH = Math.max(70, 48 + lines.length * 21 + 8);
    const y = cursorY;

    const avX = 22;
    const avY = y + 4;
    const avSize = 44;

    clipDefs.push(`<clipPath id="av-${idx}"><rect x="${avX}" y="${avY}" width="${avSize}" height="${avSize}" rx="4"/></clipPath>`);

    const initials = esc((msg.user || 'U').slice(0, 2).toUpperCase());
    const avatarEl = avatars[idx]
      ? `<image href="${avatars[idx]}" x="${avX}" y="${avY}" width="${avSize}" height="${avSize}" clip-path="url(#av-${idx})" preserveAspectRatio="xMidYMid slice"/>`
      : `<rect x="${avX}" y="${avY}" width="${avSize}" height="${avSize}" rx="4" fill="#21262D"/><text x="${avX + avSize / 2}" y="${avY + 27}" text-anchor="middle" fill="#F0F6FC" font-size="13" font-weight="700" class="f-mono">${initials}</text>`;

    // Single-path manga speech bubble with left pointer tail
    const bubblePath = `M 90 ${y} H 832 Q 836 ${y} 836 ${y + 4} V ${y + cardH - 4} Q 836 ${y + cardH} 832 ${y + cardH} H 90 Q 86 ${y + cardH} 86 ${y + cardH - 4} V ${y + 32} L 75 ${y + 25} L 86 ${y + 18} V ${y + 4} Q 86 ${y} 90 ${y} Z`;

    const userDisplay = `@${msg.user}`;
    const tagX = 104 + Math.min(userDisplay.length * 8.4 + 12, 230);
    const tagW = style.label.length * 7.5 + 16;
    const entryNum = `#${String(messages.length - idx).padStart(2, '0')}`;

    const textLinesSvg = lines
      .map((line, li) => `<text x="104" y="${y + 49 + li * 21}" fill="#C9D1D9" font-size="14" class="f-ui">${esc(line)}</text>`)
      .join('\n      ');

    cardsSvg.push(`
    <g>
      <!-- Manga Framed Avatar -->
      <rect x="${avX + 3}" y="${avY + 3}" width="${avSize}" height="${avSize}" rx="4" fill="#010409"/>
      ${avatarEl}
      <rect x="${avX}" y="${avY}" width="${avSize}" height="${avSize}" rx="4" fill="none" stroke="${style.accent}" stroke-opacity="0.75" stroke-width="1.3"/>

      <!-- Speech Bubble Hard Shadow & Panel -->
      <path d="${bubblePath}" transform="translate(4, 4)" fill="#010409"/>
      <path d="${bubblePath}" fill="#161B22" stroke="#30363D" stroke-width="1.3"/>

      <!-- Sender & Flat Ink Stamp Tag -->
      <text x="104" y="${y + 25}" fill="#F0F6FC" font-size="13.5" font-weight="700" class="f-mono">${esc(userDisplay)}</text>
      <rect x="${tagX}" y="${y + 12}" width="${tagW}" height="17" rx="2" fill="${style.bg}" stroke="${style.border}" stroke-width="1"/>
      <text x="${tagX + tagW / 2}" y="${y + 23.5}" text-anchor="middle" fill="${style.text}" font-size="9.5" font-weight="700" letter-spacing="0.8" class="f-mono">${style.label}</text>

      <!-- Index & Timestamp -->
      <text x="818" y="${y + 24}" text-anchor="end" fill="#6E7681" font-size="11" class="f-mono">${entryNum} · ${esc(msg.time)}</text>

      <!-- Message Body -->
      ${textLinesSvg}
    </g>`);

    cursorY += cardH + gap;
  });

  const totalH = cursorY + 10;
  const countLabel = `${String(messages.length).padStart(2, '0')} ${messages.length === 1 ? 'POST' : 'POSTS'}`;

  const svg = `<svg width="${width}" height="${totalH}" viewBox="0 0 ${width} ${totalH}" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <pattern id="mangaDots" width="7" height="7" patternUnits="userSpaceOnUse">
      <circle cx="1.5" cy="1.5" r="0.9" fill="#30363D" opacity="0.6"/>
    </pattern>
    ${clipDefs.join('\n    ')}
    <style>
      .f-ui { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif; }
      .f-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
    </style>
  </defs>

  <!-- Outer Manga Panel Frame -->
  <rect x="2" y="2" width="${width - 4}" height="${totalH - 4}" rx="4" fill="#0D1117" stroke="#30363D" stroke-width="1.5"/>

  <!-- Halftone Header Strip -->
  <rect x="3" y="3" width="${width - 6}" height="${headerH - 3}" fill="url(#mangaDots)"/>
  <line x1="2" y1="${headerH}" x2="${width - 2}" y2="${headerH}" stroke="#30363D" stroke-width="1.5"/>

  <!-- Japanese Hanko Seal & Title -->
  <rect x="20" y="15" width="24" height="24" rx="2" fill="#E63946"/>
  <text x="32" y="31.5" text-anchor="middle" fill="#FFFFFF" font-size="13" font-weight="700" class="f-ui">伝</text>
  <text x="54" y="32" fill="#F0F6FC" font-size="13" font-weight="700" letter-spacing="2" class="f-mono">GUESTBOOK</text>
  <text x="158" y="32" fill="#6E7681" font-size="12" class="f-mono">/ 伝言板</text>

  <!-- Post Count -->
  <rect x="752" y="18" width="84" height="20" rx="2" fill="#161B22" stroke="#30363D" stroke-width="1"/>
  <text x="794" y="31.5" text-anchor="middle" fill="#8B949E" font-size="10.5" font-weight="700" letter-spacing="1" class="f-mono">${countLabel}</text>

  <!-- Corner Crop Marks -->
  <path d="M 2 14 V 2 H 14 M ${width - 14} 2 H ${width - 2} V 14 M 2 ${totalH - 14} V ${totalH - 2} H 14 M ${width - 14} ${totalH - 2} H ${width - 2} V ${totalH - 14}" stroke="#8B949E" stroke-width="1.5" fill="none"/>
  ${cardsSvg.join('\n')}
</svg>`;

  fs.writeFileSync('assets/live-board.svg', svg, 'utf8');

  let readme = fs.readFileSync('README.md', 'utf8');
  const ver = Date.now();
  const repo = process.env.GITHUB_REPOSITORY || 'ishara-madu/ishara-madu';
  const branch = process.env.GITHUB_REF_NAME || 'main';
  const boardRegex = /<!-- BOARD:START -->[\s\S]*?<!-- BOARD:END -->/;
  const newBoardBlock = `<!-- BOARD:START -->\n<div align="center">\n  <img src="https://raw.githubusercontent.com/${repo}/${branch}/assets/live-board.svg?v=${ver}" width="100%" alt="Guestbook Live Message Board" />\n</div>\n<!-- BOARD:END -->`;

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
  console.log('Successfully rendered Manga Guestbook assets/live-board.svg');
})();
