import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

// 私密清单（待办事项 + 对应的第一性原理）存储层
// 数据落在本机 .cache/todos.json（已被 .gitignore 忽略，绝不进 Git 仓库）
const CACHE_DIR = path.join(process.cwd(), '.cache');
const CACHE_FILE = path.join(CACHE_DIR, 'todos.json');

export const AUTH_COOKIE = 'sw_owner';
export const AUTH_MAX_AGE = 90 * 24 * 3600; // 90 天免重复输密码

// 默认口令可通过环境变量 OWNER_PASSCODE 覆盖
// 这里只存 SHA-256 哈希，不暴露明文口令
const DEFAULT_PASSCODE_HASH = '638756813a6c517915a9eb21f6265f4100f0d632c26ba79b960b938d67e60038';

function getSecret() {
  return process.env.OWNER_SECRET || `sherfiter-wiki-essence::${DEFAULT_PASSCODE_HASH}`;
}

export function createOwnerToken() {
  return crypto.createHmac('sha256', getSecret()).update('owner-authenticated-v1').digest('hex');
}

export function verifyPasscode(input) {
  const given = String(input || '').trim();
  if (process.env.OWNER_PASSCODE) {
    const a = Buffer.from(given);
    const b = Buffer.from(process.env.OWNER_PASSCODE.trim());
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }
  const givenHash = crypto.createHash('sha256').update(given).digest('hex');
  const a = Buffer.from(givenHash);
  const b = Buffer.from(DEFAULT_PASSCODE_HASH);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function readCookie(header, name) {
  if (!header) return '';
  for (const part of String(header).split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    if (part.slice(0, index).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(index + 1).trim());
    } catch {
      return part.slice(index + 1).trim();
    }
  }
  return '';
}

export function isOwnerRequest(req) {
  const token = readCookie(req?.headers?.cookie, AUTH_COOKIE);
  if (!token) return false;
  const expected = createOwnerToken();
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

const DEFAULT_ITEMS = [
  {
    id: 'demo-1',
    task: '示例：重构项目里的核心模块',
    principle: '不是为了代码好看，本质是解决改需求慢的问题；只拆最耦合的那一个文件即可。',
    done: false,
    createdAt: Date.now(),
  },
];

function normalizeItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  // 兼容旧字段 surface / strike / realProblem
  const task = String(raw.task || raw.surface || raw.strike || '').trim();
  if (!task) return null;

  const principle = String(
    raw.principle ?? raw.realProblem ?? raw.strike ?? ''
  ).trim();

  const done =
    typeof raw.done === 'boolean' ? raw.done : raw.status === 'done';

  return {
    id: String(raw.id || crypto.randomBytes(6).toString('hex')),
    task,
    principle,
    done,
    createdAt: Number(raw.createdAt) || Date.now(),
  };
}

function normalizeDb(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.items)) {
    return { items: DEFAULT_ITEMS, updatedAt: Date.now() };
  }
  return {
    items: data.items.map(normalizeItem).filter(Boolean),
    updatedAt: Number(data.updatedAt) || Date.now(),
  };
}

let memory = null;

function load() {
  if (memory) return memory;
  try {
    memory = normalizeDb(JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8')));
  } catch {
    memory = { items: DEFAULT_ITEMS, updatedAt: Date.now() };
    save(memory);
  }
  return memory;
}

function save(db) {
  memory = db;
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    const tmp = `${CACHE_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
    fs.renameSync(tmp, CACHE_FILE);
  } catch {
    // 只读环境退回内存
  }
}

let queue = Promise.resolve();

function withLock(task) {
  const run = queue.then(task, task);
  queue = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

export async function getTodoState() {
  return withLock(() => load());
}

// 优先使用专属的 TODO_LLM_API_KEY，未配置时回退到全站 LLM_API_KEY（默认 DeepSeek）
// 针对一条待办事项，直接生成一句一针见血的「第一性原理」建议
export async function suggestFirstPrinciple(taskText) {
  const task = String(taskText || '').trim();
  if (!task) throw new Error('请先输入待办事项');

  const apiKey = process.env.TODO_LLM_API_KEY || process.env.LLM_API_KEY || '';
  const baseUrl = (
    process.env.TODO_LLM_BASE_URL ||
    process.env.LLM_BASE_URL ||
    'https://api.deepseek.com'
  ).replace(/\/$/, '');
  const model = process.env.TODO_LLM_MODEL || process.env.LLM_MODEL || 'deepseek-chat';

  if (!apiKey) {
    throw new Error('服务器未配置 LLM_API_KEY');
  }

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    signal: AbortSignal.timeout(20000),
    body: JSON.stringify({
      model,
      temperature: 0.3,
      messages: [
        {
          role: 'system',
          content:
            '你是一位第一性原理（First Principles）导师，擅长残忍地剥离表面形式。用户会给你一条「待办事项」，你必须直接指出两件事：1）哪些环节根本不用关心（形式、惯例、别人以为重要的东西）；2）哪些才是真正决定成败的关键（最底层的本质机制）。' +
            '风格要一针见血、反直觉、像行业老手说真话，例如：「考试：掌握知识不重要，机械刷题掌握做题技巧才重要」「学英语：背单词不重要，在真实场景里高频输出才重要」。' +
            '输出格式：一句话，不超过 70 字，用「不用关心：……；真正要关心：……」的结构（也可以更自然的「X 不重要，Y 才重要」措辞）。不要客套，不要分点编号，直接输出那句话。',
        },
        {
          role: 'user',
          content: task,
        },
      ],
    }),
  });

  if (!res.ok) {
    throw new Error(`AI 请求失败 (HTTP ${res.status})`);
  }

  const json = await res.json();
  const suggestion = String(json?.choices?.[0]?.message?.content || '')
    .trim()
    .replace(/^["'「『]|["'」』]$/g, '');

  if (!suggestion) {
    throw new Error('AI 未返回有效建议');
  }

  return suggestion;
}

export async function mutateTodoState(action, payload = {}) {
  return withLock(() => {
    const db = load();
    const now = Date.now();

    if (action === 'add') {
      const item = normalizeItem({
        task: payload.task,
        principle: payload.principle,
        done: false,
        createdAt: now,
      });
      if (item) db.items.unshift(item);
    } else if (action === 'toggle') {
      const item = db.items.find((i) => i.id === payload.id);
      if (item) item.done = !item.done;
    } else if (action === 'update') {
      const idx = db.items.findIndex((i) => i.id === payload.id);
      if (idx >= 0) {
        const next = normalizeItem({
          ...db.items[idx],
          ...payload,
          id: db.items[idx].id,
        });
        if (next) db.items[idx] = next;
      }
    } else if (action === 'delete') {
      db.items = db.items.filter((i) => i.id !== payload.id);
    }

    db.updatedAt = now;
    save(db);
    return db;
  });
}
