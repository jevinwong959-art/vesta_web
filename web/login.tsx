import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { LoginBrand } from "./login-brand";

export function Login({
  onLogin,
  error,
}: {
  onLogin: (v: any) => Promise<void>;
  error: string;
}) {
  const [resetToken, setResetToken] = useState(
    new URLSearchParams(location.search).get("reset") || "",
  );
  const [mode, setMode] = useState<"login" | "register" | "forgot" | "reset">(
    resetToken
      ? "reset"
      : new URLSearchParams(location.search).get("auth") === "register"
        ? "register"
        : new URLSearchParams(location.search).get("auth") === "forgot"
          ? "forgot"
          : "login",
  );
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [localError, setLocalError] = useState("");
  const [submittedLogin, setSubmittedLogin] = useState(false);
  const [busy, setBusy] = useState(false);
  const title = {
    login: "登录",
    register: "注册客户账号",
    forgot: "找回密码",
    reset: "设置新密码",
  }[mode];
  function changeMode(next: typeof mode) {
    history.replaceState(
      null,
      "",
      location.pathname + (next === "login" ? "" : "?auth=" + next),
    );
    setMode(next);
    setPassword("");
    setConfirmation("");
    setMessage("");
    setLocalError("");
    setSubmittedLogin(false);
    if (resetToken) {
      setResetToken("");
      history.replaceState(null, "", location.pathname);
    }
  }
  return (
    <div className="login login-brand-page" data-auth-mode={mode}>
      <a className="skip-link" href="#login-form">
        跳转到账号表单
      </a>
      <div className="auth-shell">
        <LoginBrand />
        <section className="login-panel">
          <div className="login-card" id="login-form" tabIndex={-1} key={mode}>
            <h1>{mode === "login" ? "登录 VESTA" : title}</h1>
            {mode === "login" && (
              <p className="auth-intro">使用您的账号进入工作空间。</p>
            )}
            {mode === "register" && (
              <p className="auth-help">
                创建账号，进入您的客户门户。内部员工请联系管理员开通。
              </p>
            )}
            {mode === "forgot" && (
              <p className="auth-help">
                输入账号，申请有效期为 15
                分钟的恢复链接。当前通过管理员的本地邮件捕获箱领取。
              </p>
            )}
            <form
              key={mode}
              aria-label={title}
              aria-busy={busy}
              onSubmit={async (e) => {
                e.preventDefault();
                if (busy) return;
                setBusy(true);
                setLocalError("");
                setMessage("");
                try {
                  if (mode === "login") {
                    setSubmittedLogin(true);
                    await onLogin({ username: username.trim(), password });
                  } else {
                    const path =
                      mode === "register"
                        ? "register"
                        : mode === "forgot"
                          ? "password/request"
                          : "password/reset";
                    const body =
                      mode === "register"
                        ? {
                            username: username.trim(),
                            password,
                            name: name.trim(),
                            company: company.trim(),
                            email: email.trim(),
                          }
                        : mode === "forgot"
                          ? { username: username.trim() }
                          : { token: resetToken, password };
                    const r = await fetch("/api/v1/" + path, {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify(body),
                    });
                    const data = await r.json();
                    if (!r.ok)
                      throw new Error(data.message || "提交失败，请重试。");
                    if (mode === "forgot") setMessage(data.message);
                    else {
                      changeMode("login");
                      setMessage(
                        mode === "register"
                          ? data.message
                          : "密码已更新，请用新密码登录。",
                      );
                    }
                  }
                } catch (e) {
                  setLocalError(
                    e instanceof TypeError
                      ? "连接失败，请检查本机服务后重试。"
                      : (e as Error).message,
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              {mode !== "reset" && (
                <label>
                  账号
                  <input
                    autoComplete="username"
                    placeholder="请输入账号"
                    required
                    disabled={busy}
                    maxLength={mode === "register" ? 40 : 80}
                    pattern={
                      mode === "register"
                        ? "[a-z][a-z0-9_\\-]{2,39}"
                        : undefined
                    }
                    title={
                      mode === "register"
                        ? "3–40 位，以小写字母开头，仅小写字母、数字、下划线或短横线"
                        : undefined
                    }
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                  />
                  {mode === "register" && (
                    <small className="auth-help">
                      3–40 位，以小写字母开头，可含数字、下划线、短横线。
                    </small>
                  )}
                </label>
              )}
              {mode === "register" && (
                <>
                  <label>
                    联系人
                    <input
                      autoComplete="name"
                      required
                      disabled={busy}
                      maxLength={80}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </label>
                  <label>
                    公司名称
                    <input
                      autoComplete="organization"
                      required
                      disabled={busy}
                      maxLength={120}
                      value={company}
                      onChange={(e) => setCompany(e.target.value)}
                    />
                  </label>
                  <label>
                    联系邮箱
                    <input
                      type="email"
                      autoComplete="email"
                      required
                      disabled={busy}
                      maxLength={254}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </label>
                </>
              )}
              {mode !== "forgot" && (
                <div className="auth-password-field">
                  <div className="auth-label-row">
                    <label htmlFor="auth-password">
                      {mode === "reset" ? "新密码" : "密码"}
                    </label>
                    {mode === "login" && (
                      <button
                        className="link"
                        type="button"
                        disabled={busy}
                        onClick={() => changeMode("forgot")}
                      >
                        忘记密码？
                      </button>
                    )}
                  </div>
                  <input
                    id="auth-password"
                    placeholder={
                      mode === "login" ? "请输入密码" : "请设置新密码"
                    }
                    autoFocus={mode === "reset"}
                    type="password"
                    autoComplete={
                      mode === "login" ? "current-password" : "new-password"
                    }
                    required
                    disabled={busy}
                    minLength={mode === "login" ? undefined : 10}
                    maxLength={128}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  {mode !== "login" && (
                    <small className="auth-help">请设置 10–128 位密码。</small>
                  )}
                </div>
              )}
              {(mode === "register" || mode === "reset") && (
                <label>
                  确认密码
                  <input
                    type="password"
                    autoComplete="new-password"
                    required
                    disabled={busy}
                    maxLength={128}
                    value={confirmation}
                    ref={(el) => {
                      el?.setCustomValidity(
                        confirmation !== password ? "两次密码不一致" : "",
                      );
                    }}
                    onChange={(e) => setConfirmation(e.target.value)}
                  />
                </label>
              )}
              {(localError ||
                (mode === "login" && submittedLogin && error)) && (
                <div className="alert error" role="alert">
                  {localError || error}
                </div>
              )}
              <button className="btn primary login-submit" disabled={busy}>
                {busy
                  ? mode === "login"
                    ? "正在登录…"
                    : "正在提交…"
                  : mode === "forgot"
                    ? "申请恢复链接"
                    : mode === "reset"
                      ? "保存新密码"
                      : title}
                <ArrowRight size={18} />
              </button>
              <div role="status" aria-live="polite">
                {message && (
                  <div className="notice-box section-gap">{message}</div>
                )}
              </div>
            </form>
            <div className="auth-links">
              {mode === "login" ? (
                <>
                  <span>还没有账号？</span>
                  <button
                    className="link"
                    disabled={busy}
                    onClick={() => changeMode("register")}
                  >
                    创建客户账号
                  </button>
                </>
              ) : (
                <button
                  className="link"
                  disabled={busy}
                  onClick={() => changeMode("login")}
                >
                  返回登录
                </button>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
