import { useState } from 'react';
import Head from 'next/head';
import Layout from '../components/Layout';
import { getTodoState, isOwnerRequest } from '../lib/todos';

async function callApi(action, payload = {}) {
  const res = await fetch('/api/essence-todo/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, payload }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || '请求失败');
  return data;
}

function LockScreen({ onUnlocked }) {
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!passcode.trim() || loading) return;
    setLoading(true);
    setError('');
    try {
      const data = await callApi('login', { passcode });
      onUnlocked(data);
    } catch (err) {
      setError(err.message || '口令错误');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="my-16 mx-auto max-w-sm w-full bg-white border border-slate-200 p-6 shadow-sm">
      <h1
        className="text-lg font-bold text-slate-900 mb-4"
        style={{ fontFamily: "'LXGW WenKai', Kaiti SC, sans-serif" }}
      >
        私密清单
      </h1>
      <form onSubmit={handleSubmit} className="space-y-3">
        <input
          type="password"
          value={passcode}
          onChange={(e) => setPasscode(e.target.value)}
          placeholder="输入口令..."
          autoFocus
          className="w-full px-3 py-2 text-sm border border-slate-300 focus:border-slate-900 focus:outline-none"
        />
        {error ? <p className="text-xs text-rose-600">{error}</p> : null}
        <button
          type="submit"
          disabled={loading}
          className="w-full py-2 text-sm bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {loading ? '解锁中...' : '进入'}
        </button>
      </form>
    </div>
  );
}

function TodoRow({ item, onMutate }) {
  const [editing, setEditing] = useState(false);
  const [task, setTask] = useState(item.task);
  const [principle, setPrinciple] = useState(item.principle || '');
  const [aiLoading, setAiLoading] = useState(false);

  async function handleSave(e) {
    e.preventDefault();
    if (!task.trim()) return;
    await onMutate('update', {
      id: item.id,
      task: task.trim(),
      principle: principle.trim(),
    });
    setEditing(false);
  }

  async function handleAiSuggestInEdit() {
    if (!task.trim() || aiLoading) return;
    setAiLoading(true);
    try {
      const { suggestion } = await callApi('suggest', { task: task.trim() });
      if (suggestion) setPrinciple(suggestion);
    } catch (err) {
      alert(err.message || 'AI 生成失败');
    } finally {
      setAiLoading(false);
    }
  }

  async function handleQuickAiFill() {
    if (aiLoading) return;
    setAiLoading(true);
    try {
      const { suggestion } = await callApi('suggest', { task: item.task });
      if (suggestion) {
        await onMutate('update', {
          id: item.id,
          task: item.task,
          principle: suggestion,
        });
        setPrinciple(suggestion);
      }
    } catch (err) {
      alert(err.message || 'AI 生成失败');
    } finally {
      setAiLoading(false);
    }
  }

  return (
    <li className="py-3.5 border-b border-slate-200/80 last:border-b-0 group">
      {editing ? (
        <form onSubmit={handleSave} className="space-y-2 bg-slate-50 p-3 border border-slate-200">
          <input
            type="text"
            value={task}
            onChange={(e) => setTask(e.target.value)}
            placeholder="待办事项..."
            autoFocus
            className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-300 focus:border-slate-800 focus:outline-none"
          />
          <div className="flex gap-2">
            <input
              type="text"
              value={principle}
              onChange={(e) => setPrinciple(e.target.value)}
              placeholder="第一性原理（这件事的本质是...）"
              className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-300 focus:border-slate-800 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleAiSuggestInEdit}
              disabled={aiLoading || !task.trim()}
              className="px-2.5 py-1.5 text-xs border border-slate-300 bg-white text-slate-700 hover:border-slate-800 hover:text-slate-900 disabled:opacity-40 shrink-0"
            >
              {aiLoading ? '思考中...' : '✨ AI 提炼'}
            </button>
          </div>
          <div className="flex justify-end gap-2 text-xs">
            <button
              type="button"
              onClick={() => {
                setTask(item.task);
                setPrinciple(item.principle || '');
                setEditing(false);
              }}
              className="px-2.5 py-1 text-slate-500 hover:text-slate-800"
            >
              取消
            </button>
            <button
              type="submit"
              className="px-3 py-1 bg-slate-900 text-white hover:bg-slate-800"
            >
              保存
            </button>
          </div>
        </form>
      ) : (
        <div className="flex items-start gap-3">
          <input
            type="checkbox"
            checked={item.done}
            onChange={() => onMutate('toggle', { id: item.id })}
            className="mt-1 h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-0 cursor-pointer"
          />
          <div className="flex-1 min-w-0">
            <div
              className={`text-base leading-snug ${
                item.done ? 'line-through text-slate-400' : 'text-slate-900 font-medium'
              }`}
            >
              {item.task}
            </div>
            {item.principle ? (
              <div
                className={`mt-1 text-xs leading-relaxed ${
                  item.done ? 'text-slate-300' : 'text-slate-500'
                }`}
              >
                <span className="text-slate-400 select-none">第一性原理：</span>
                {item.principle}
              </div>
            ) : null}
          </div>
          <div className="opacity-0 group-hover:opacity-100 transition flex items-center gap-2.5 text-xs text-slate-400 shrink-0">
            {!item.done && (
              <button
                type="button"
                onClick={handleQuickAiFill}
                disabled={aiLoading}
                className="hover:text-slate-800"
                title="让 AI 生成/重写第一性原理"
              >
                {aiLoading ? '思考中...' : '✨ AI 建议'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="hover:text-slate-800"
            >
              编辑
            </button>
            <button
              type="button"
              onClick={() => onMutate('delete', { id: item.id })}
              className="hover:text-rose-600"
            >
              删除
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

export default function EssenceTodoPage({ initialAuth, initialData }) {
  const [authenticated, setAuthenticated] = useState(Boolean(initialAuth));
  const [items, setItems] = useState(initialData?.items || []);
  const [task, setTask] = useState('');
  const [principle, setPrinciple] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');

  async function handleMutate(action, payload) {
    const next = await callApi(action, payload);
    setItems(next.items || []);
  }

  async function handleAiSuggest() {
    if (!task.trim() || aiLoading) return;
    setAiLoading(true);
    setAiError('');
    try {
      const { suggestion } = await callApi('suggest', { task: task.trim() });
      if (suggestion) setPrinciple(suggestion);
    } catch (err) {
      setAiError(err.message || 'AI 建议生成失败');
    } finally {
      setAiLoading(false);
    }
  }

  async function handleAdd(e) {
    e.preventDefault();
    if (!task.trim() || submitting) return;
    setSubmitting(true);
    setAiError('');
    try {
      await handleMutate('add', {
        task: task.trim(),
        principle: principle.trim(),
      });
      setTask('');
      setPrinciple('');
    } finally {
      setSubmitting(false);
    }
  }

  const pendingItems = items.filter((i) => !i.done);
  const doneItems = items.filter((i) => i.done);

  return (
    <Layout title="清单">
      <Head>
        <meta name="robots" content="noindex, nofollow" />
      </Head>

      {!authenticated ? (
        <LockScreen
          onUnlocked={(data) => {
            setAuthenticated(true);
            setItems(data.items || []);
          }}
        />
      ) : (
        <div className="wiki bg-neutral-200/10 my-6 mx-auto w-full">
          <h1>待办清单</h1>

          {/* 极简录入框：上面填待办，下面填对应的第一性原理（支持一键 AI 建议） */}
          <form onSubmit={handleAdd} className="not-wiki my-4 space-y-2">
            <input
              type="text"
              value={task}
              onChange={(e) => setTask(e.target.value)}
              placeholder="待办事项..."
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 focus:border-slate-900 focus:outline-none"
            />
            <div className="flex gap-2">
              <input
                type="text"
                value={principle}
                onChange={(e) => setPrinciple(e.target.value)}
                placeholder="对应的第一性原理（可自己写，或点右侧 AI 建议）"
                className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-200 focus:border-slate-900 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAiSuggest}
                disabled={aiLoading || !task.trim()}
                className="px-3 py-1.5 text-xs border border-slate-300 bg-white text-slate-700 hover:border-slate-900 hover:text-slate-900 disabled:opacity-40 shrink-0 transition"
              >
                {aiLoading ? 'AI 思考中...' : '✨ AI 建议'}
              </button>
              <button
                type="submit"
                disabled={submitting || !task.trim()}
                className="px-4 py-1.5 text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-40 shrink-0"
              >
                添加
              </button>
            </div>
            {aiError ? <p className="text-xs text-rose-600">{aiError}</p> : null}
          </form>

          {/* 待办列表 */}
          <div className="not-wiki mt-6">
            {items.length === 0 ? (
              <p className="text-sm text-slate-400 py-8 text-center">暂无待办事项</p>
            ) : (
              <ul className="divide-y divide-slate-200/80">
                {pendingItems.map((item) => (
                  <TodoRow key={item.id} item={item} onMutate={handleMutate} />
                ))}
                {doneItems.map((item) => (
                  <TodoRow key={item.id} item={item} onMutate={handleMutate} />
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </Layout>
  );
}

export async function getServerSideProps({ req, res }) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  const authed = isOwnerRequest(req);
  if (!authed) {
    return {
      props: {
        initialAuth: false,
        initialData: null,
      },
    };
  }

  const state = await getTodoState();
  return {
    props: {
      initialAuth: true,
      initialData: state,
    },
  };
}
