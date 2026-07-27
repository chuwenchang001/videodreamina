"use client";

// 自带模型(BYOM)后台:给账号打/取消「bring your own model」标签。
// 鉴权:env ADMIN_EMAILS 白名单(同分销后台)。
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import "../../landing.css";
import "../../account/account.css";

interface ByomUser {
  email: string;
  modelId: string | null;
  keyMask: string | null;
  createdAt: string;
}

export default function AdminByomPage() {
  const [users, setUsers] = useState<ByomUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const r = await fetch("/api/admin/byom", { cache: "no-store" });
      if (r.status === 403 || r.status === 401) { setForbidden(true); return; }
      if (!r.ok) throw new Error(`(${r.status})`);
      const d = await r.json();
      setUsers(d.users ?? []);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const setTag = async (targetEmail: string, enabled: boolean) => {
    if (!targetEmail.trim()) return;
    if (!enabled && !window.confirm(`取消 ${targetEmail} 的自带模型标签?`)) return;
    setBusy(true); setErr(null);
    try {
      const r = await fetch("/api/admin/byom", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: targetEmail.trim(), enabled }),
      });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "操作失败");
      if (enabled) setEmail("");
      await load();
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };

  return (
    <div className="lp">
      <header className="lp-header">
        <div className="lp-container">
          <div className="lp-header-left"><Link href="/" className="lp-logo"><span>AI Ads Studio</span></Link></div>
          <nav className="lp-nav"><span style={{ color: "var(--muted)", fontSize: 13 }}>自带模型后台</span></nav>
        </div>
      </header>

      <main className="ac-main">
        <h1 className="ac-h1">自带模型(Bring Your Own Model)</h1>

        {loading && <div className="ac-empty">加载中…</div>}
        {forbidden && <div className="ac-error">无权限。请在 .env 的 ADMIN_EMAILS 里加入你的登录邮箱,并确保已登录。</div>}
        {err && <div className="ac-error">{err}</div>}

        {!forbidden && !loading && (
          <>
            {/* 打标签 */}
            <section className="ac-card">
              <h2 className="ac-card-title">给账号打标签</h2>
              <div className="pt-form">
                <label className="pt-f" style={{ flex: 1 }}>
                  <span>账号邮箱</span>
                  <input className="ac-input" value={email} placeholder="user@example.com"
                    onChange={(e) => setEmail(e.target.value)} />
                </label>
              </div>
              <div className="pt-save">
                <button className="ac-btn ac-btn-primary" disabled={busy || !email.trim()} onClick={() => setTag(email, true)}>
                  允许自带模型
                </button>
              </div>
              <div className="ac-empty-inline">打标签后,该账号即可在 Account &amp; Billing 填写自己的 Seedance Model ID / API Key,并购买 Video Service Offer 套餐。</div>
            </section>

            {/* 已打标签列表 */}
            <section className="ac-card">
              <h2 className="ac-card-title">已允许自带模型的账号({users.length})</h2>
              {users.length === 0 ? (
                <div className="ac-empty-inline">暂无。用上面的输入框给账号打标签。</div>
              ) : (
                <div className="ac-table-wrap">
                  <table className="ac-table">
                    <thead><tr>
                      <th>账号</th><th>Seedance Model ID</th><th>API Key</th><th>操作</th>
                    </tr></thead>
                    <tbody>
                      {users.map((u) => (
                        <tr key={u.email}>
                          <td>{u.email}</td>
                          <td style={{ fontFamily: "monospace", fontSize: 12 }}>{u.modelId || <span className="ac-dim">(未填)</span>}</td>
                          <td className="ac-dim">{u.keyMask || "(未填)"}</td>
                          <td><button className="ac-btn ac-btn-sm" disabled={busy} onClick={() => setTag(u.email, false)}>取消标签</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
