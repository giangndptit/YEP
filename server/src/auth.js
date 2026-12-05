import crypto from 'node:crypto';

const USERNAME = 'poorcoder';
const PASSWORD = 'poorcoder';
const TTL_MS = 24 * 60 * 60 * 1000;
const secret = process.env.ADMIN_SECRET || crypto.randomBytes(32).toString('hex');

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

const hmac = (payload) => crypto.createHmac('sha256', secret).update(payload).digest('hex');

export function signToken(issuedAt = Date.now()) {
  const p = String(issuedAt);
  return `${p}.${hmac(p)}`;
}

export function login(username, password) {
  // evaluate both comparisons to avoid short-circuit timing differences
  const u = safeEqual(username ?? '', USERNAME);
  const p = safeEqual(password ?? '', PASSWORD);
  return u && p ? signToken() : null;
}

function verify(token) {
  const [issued, sig, ...rest] = String(token).split('.');
  if (!issued || !sig || rest.length || !/^\d+$/.test(issued)) return false;
  if (!safeEqual(sig, hmac(issued))) return false;
  const age = Date.now() - Number(issued);
  return age >= 0 && age <= TTL_MS;
}

export function requireAdmin(req, res, next) {
  const m = /^Bearer (.+)$/.exec(req.get('authorization') ?? '');
  if (!m || !verify(m[1])) return res.status(401).json({ error: 'UNAUTHORIZED' });
  next();
}
