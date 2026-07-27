"use client";

// 登录弹窗:Google SSO + 邮箱。邮箱流程:
//   输入邮箱 → 已注册且已设密码 ⇒ 输入密码登录;否则 ⇒ 发 OTP → 验证 → (新用户)设置登录密码。
import { useState } from "react";
import { useT } from "@backend/i18n/provider.js";

type Step = "email" | "login" | "code" | "set-password" | "google-linked";

// Google 登录按钮(email 步骤与 google-linked 步骤复用)。
function GoogleButton() {
  const t = useT();
  return (
    <a className="vd-auth-google" href="/api/auth/google/start">
      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z"/>
        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z"/>
        <path fill="#FBBC05" d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84z"/>
        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z"/>
      </svg>
      {t("auth.google.continue")}
    </a>
  );
}

export default function AuthModal({
  open,
  onClose,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void | Promise<void>;
}) {
  const t = useT();
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);

  if (!open) return null;

  const reset = () => {
    setStep("email"); setCode(""); setPassword(""); setPassword2("");
    setErr(null); setHint(null);
  };
  const close = () => { reset(); onClose(); };
  const backToEmail = () => {
    setStep("email"); setCode(""); setPassword(""); setPassword2("");
    setErr(null); setHint(null);
  };

  // 第一步:输入邮箱 → 查询是否已注册,分流到「密码登录」或「OTP 注册」。
  const continueEmail = async () => {
    setErr(null); setHint(null);
    if (!email.trim()) return setErr(t("auth.error.emailRequired"));
    setBusy(true);
    try {
      const r = await fetch("/api/auth/email/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || t("auth.error.generic"));
      if (j.exists && j.hasPassword) {
        setStep("login");
      } else if (j.exists && j.hasGoogle) {
        // 已通过 Google 注册、还没设密码:提示用 Google 登录,或用验证码补设密码。
        setStep("google-linked");
      } else {
        await sendCode();
      }
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  // 发送/重发 OTP(由 continueEmail 调用,或「忘记密码/用验证码登录」触发)。
  const sendCode = async () => {
    setErr(null); setHint(null);
    const r = await fetch("/api/auth/email/request-otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email.trim() }),
    });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || t("auth.error.sendCodeFailed"));
    setStep("code");
    setHint(j.delivered ? t("auth.hint.codeSent") : t("auth.hint.codeDevMode"));
  };

  const useCodeInstead = async () => {
    setBusy(true);
    try { await sendCode(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  // 密码登录。
  const login = async () => {
    setErr(null);
    if (!password) return setErr(t("auth.error.passwordRequired"));
    setBusy(true);
    try {
      const r = await fetch("/api/auth/email/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || t("auth.error.signInFailed"));
      await onSuccess();
      reset();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  // 校验 OTP;新用户(未设密码)→ 进入设置密码,否则直接完成。
  const verify = async () => {
    setErr(null);
    if (!/^\d{6}$/.test(code)) return setErr(t("auth.error.codeFormat"));
    setBusy(true);
    try {
      const r = await fetch("/api/auth/email/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), code }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || t("auth.error.verificationFailed"));
      if (j.needsPassword) {
        setHint(t("auth.hint.emailVerified"));
        setStep("set-password");
      } else {
        await onSuccess();
        reset();
      }
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  // 设置登录密码(此时已持有会话 cookie)。
  const savePassword = async () => {
    setErr(null);
    if (password.length < 8) return setErr(t("auth.error.passwordTooShort"));
    if (password !== password2) return setErr(t("auth.error.passwordMismatch"));
    setBusy(true);
    try {
      const r = await fetch("/api/auth/password/set", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || t("auth.error.setPasswordFailed"));
      await onSuccess();
      reset();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="vd-auth-backdrop" onClick={close}>
      <div className="vd-auth-modal" onClick={(e) => e.stopPropagation()}>
        <button className="vd-auth-x" type="button" aria-label={t("auth.close")} onClick={close}>×</button>
        <h3 className="vd-auth-title">{t("auth.title")}</h3>
        <p className="vd-auth-sub">{t("auth.subtitle")}</p>

        {step === "email" && (
          <>
            <GoogleButton />
            <div className="vd-auth-or"><span>{t("auth.or")}</span></div>
            <input
              className="vd-auth-input" type="email" placeholder={t("auth.placeholder.email")}
              value={email} onChange={(e) => setEmail(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && continueEmail()}
            />
            <button className="vd-auth-primary" type="button" onClick={continueEmail} disabled={busy}>
              {busy ? t("auth.button.pleaseWait") : t("auth.button.continue")}
            </button>
          </>
        )}

        {step === "login" && (
          <>
            <div className="vd-auth-asemail">{email}</div>
            <input
              className="vd-auth-input" type="password" placeholder={t("auth.placeholder.password")} autoFocus
              value={password} onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && login()}
            />
            <button className="vd-auth-primary" type="button" onClick={login} disabled={busy}>
              {busy ? t("auth.button.signingIn") : t("auth.button.signIn")}
            </button>
            <button className="vd-auth-link" type="button" onClick={useCodeInstead} disabled={busy}>
              {t("auth.link.forgotPassword")}
            </button>
            <button className="vd-auth-link" type="button" onClick={backToEmail}>{t("auth.link.differentEmail")}</button>
          </>
        )}

        {step === "google-linked" && (
          <>
            <div className="vd-auth-asemail">{email}</div>
            <p className="vd-auth-sub" style={{ textAlign: "center", marginBottom: 16 }}>
              {t("auth.googleLinked.note")}
            </p>
            <GoogleButton />
            <div className="vd-auth-or"><span>{t("auth.or")}</span></div>
            <button className="vd-auth-primary" type="button" onClick={useCodeInstead} disabled={busy}>
              {busy ? t("auth.button.sending") : t("auth.button.signInWithCode")}
            </button>
            <button className="vd-auth-link" type="button" onClick={backToEmail}>{t("auth.link.differentEmail")}</button>
          </>
        )}

        {step === "code" && (
          <>
            <input
              className="vd-auth-input" inputMode="numeric" maxLength={6} placeholder={t("auth.placeholder.code")} autoFocus
              value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              onKeyDown={(e) => e.key === "Enter" && verify()}
            />
            <button className="vd-auth-primary" type="button" onClick={verify} disabled={busy}>
              {busy ? t("auth.button.verifying") : t("auth.button.verify")}
            </button>
            <button className="vd-auth-link" type="button" onClick={backToEmail}>{t("auth.link.differentEmail")}</button>
          </>
        )}

        {step === "set-password" && (
          <>
            <input
              className="vd-auth-input" type="password" placeholder={t("auth.placeholder.newPassword")} autoFocus
              value={password} onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && savePassword()}
            />
            <input
              className="vd-auth-input" type="password" placeholder={t("auth.placeholder.confirmPassword")}
              value={password2} onChange={(e) => setPassword2(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && savePassword()}
            />
            <button className="vd-auth-primary" type="button" onClick={savePassword} disabled={busy}>
              {busy ? t("auth.button.saving") : t("auth.button.setPassword")}
            </button>
          </>
        )}

        {hint && <div className="vd-auth-hint">{hint}</div>}
        {err && <div className="vd-auth-err">{err}</div>}
      </div>
    </div>
  );
}
