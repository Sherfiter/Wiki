import {
  AUTH_COOKIE,
  AUTH_MAX_AGE,
  createOwnerToken,
  getTodoState,
  isOwnerRequest,
  mutateTodoState,
  suggestFirstPrinciple,
  verifyPasscode,
} from '../../lib/todos';

function firstHeader(value) {
  return String(value || '')
    .split(',')[0]
    .trim();
}

function isHttps(req) {
  return (
    firstHeader(req.headers['x-forwarded-proto']) === 'https' || Boolean(req.socket?.encrypted)
  );
}

function setAuthCookie(req, res) {
  const token = createOwnerToken();
  res.setHeader(
    'Set-Cookie',
    `${AUTH_COOKIE}=${token}; Path=/; Max-Age=${AUTH_MAX_AGE}; HttpOnly; SameSite=Lax${
      isHttps(req) ? '; Secure' : ''
    }`
  );
}

function clearAuthCookie(req, res) {
  res.setHeader(
    'Set-Cookie',
    `${AUTH_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${isHttps(req) ? '; Secure' : ''}`
  );
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (req.method === 'GET') {
    if (!isOwnerRequest(req)) {
      return res.status(401).json({ authenticated: false });
    }
    const state = await getTodoState();
    return res.status(200).json({ authenticated: true, ...state });
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const { action, payload } = body;

  if (action === 'login') {
    if (!verifyPasscode(payload?.passcode)) {
      return res.status(403).json({ error: '口令不正确' });
    }
    setAuthCookie(req, res);
    const state = await getTodoState();
    return res.status(200).json({ authenticated: true, ...state });
  }

  if (action === 'logout') {
    clearAuthCookie(req, res);
    return res.status(200).json({ authenticated: false });
  }

  if (!isOwnerRequest(req)) {
    return res.status(401).json({ error: '未授权访问' });
  }

  if (action === 'suggest') {
    try {
      const suggestion = await suggestFirstPrinciple(payload?.task);
      return res.status(200).json({ suggestion });
    } catch (e) {
      return res.status(500).json({ error: e?.message || 'AI 建议生成失败' });
    }
  }

  try {
    const state = await mutateTodoState(action, payload || {});
    return res.status(200).json({ authenticated: true, ...state });
  } catch (e) {
    return res.status(500).json({ error: e?.message || '操作失败' });
  }
}
