// The unique view counter in the footer. Runs on Cloudflare Pages; public/masthead.js calls it.
//   POST counts this visitor, if they have not been counted before, and answers with the total.
//   GET answers with the total alone.
// Kept in the D1 database (see tools/views.sql): one code per visitor and nothing else. The code is
// a salted SHA-256 of the internet address and the browser's name. The address itself, the time
// and the page are never stored, and no cookie is set.

const BOTS = /bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|curl|wget|python/i;

// A home's IPv6 devices change the second half of their address daily, so only the first half
// (the network) is used. IPv4 addresses are used whole.
function network(ip) {
  if (!ip.includes(':')) return ip;
  const [head, tail] = ip.split('::');
  const a = head ? head.split(':') : [], b = tail ? tail.split(':') : [];
  if (tail !== undefined) while (a.length + b.length < 8) a.push('0');
  return a.concat(b).slice(0, 4).map(part => parseInt(part, 16).toString(16)).join(':');
}

async function visitorCode(salt, ip, agent) {
  const bytes = new TextEncoder().encode([salt, network(ip), agent].join('\n'));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// Rows are numbered from 1 and never deleted, so the last number is the total.
async function total(db) {
  return (await db.prepare('SELECT MAX(id) AS n FROM visitors').first('n')) || 0;
}

const answer = views => Response.json({ views }, { headers: { 'Cache-Control': 'no-store' } });

export async function onRequestGet({ env }) {
  return answer(await total(env.VIEWS));
}

export async function onRequestPost({ request, env }) {
  // Only the site's own pages may count a visitor.
  if (request.headers.get('Origin') !== new URL(request.url).origin) return new Response(null, { status: 403 });
  const ip = request.headers.get('CF-Connecting-IP'), agent = request.headers.get('User-Agent') || '';
  if (ip && agent && !BOTS.test(agent)) {
    const salt = await env.VIEWS.prepare('SELECT value FROM salt WHERE id = 1').first('value');
    if (!salt) throw new Error('The views database has no salt: run tools/views.sql');
    await env.VIEWS.prepare('INSERT OR IGNORE INTO visitors (code) VALUES (?)').bind(await visitorCode(salt, ip, agent)).run();
  }
  return answer(await total(env.VIEWS));
}
