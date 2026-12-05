import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { LoginBrand } from "./login-brand";
import { PasswordInput } from "./password-input";

const rememberKey = "vesta-remember-me";
const usernameKey = "vesta-last-username";

function rememberedUsername() {
  return localStorage.getItem(rememberKey) === "false"
    ? ""
    : localStorage.getItem(usernameKey) || "";
}

export function Login({
  onLogin,
  error,
}: {
  onLogin: (v: {
    username: string;
    password: string;
    rememberMe: boolean;
  }) => Promise<void>;
  error: string;
}) {
  const [en, setEnglish] = useState(
    localStorage.getItem("vesta-language") === "en",
  );
  const T = (zh: string, eng: string) => (en ? eng : zh);
  const [verify, setVerify] = useState(
    new URLSearchParams(location.search).get("verify"),
  );
  const invite = new URLSearchParams(location.search).get("invite");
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
  const [rememberMe, setRememberMe] = useState(
    () => localStorage.getItem(rememberKey) !== "false",
  );
  const [username, setUsername] = useState(() =>
    mode === "login" ? rememberedUsername() : "",
  );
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
    login: T("登录", "Sign in"),
    register: T("注册客户账号", "Register"),
    forgot: T("找回密码", "Recover account"),
    reset: T("设置新密码", "Set new password"),
  }[mode];
  function changeMode(next: typeof mode) {
    history.replaceState(
      null,
      "",
      location.pathname + (next === "login" ? "" : "?auth=" + next),
    );
    setMode(next);
    setUsername(next === "login" ? rememberedUsername() : "");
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
        {T("跳转到账号表单", "Skip to account form")}
      </a>
      <div className="auth-shell">
        <LoginBrand />
        <section className="login-panel">
          <div className="login-card" id="login-form" tabIndex={-1} key={mode}>
            <button
              type="button"
              className="link"
              onClick={() => {
                localStorage.setItem("vesta-language", en ? "zh" : "en");
                setEnglish(!en);
              }}
            >
              {en ? "中文" : "English"}
            </button>
            <h1>
              {mode === "login" ? T("登录 VESTA", "Sign in to VESTA") : title}
            </h1>
            {verify && (
              <button
                className="btn primary"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const r = await fetch("/api/v1/register/verify", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ token: verify }),
                    });
                    const data = await r.json();
                    if (!r.ok)
                      throw Error((en && data.english) || data.message);
                    setVerify(null);
                    history.replaceState(null, "", location.pathname);
                    setMessage(data.message);
                  } catch (e) {
                    setLocalError((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {T("确认验证邮箱", "Confirm email verification")}
              </button>
            )}
            {mode === "login" && (
              <p className="auth-intro">
                {T(
                  "使用您的账号进入工作空间。",
                  "Use your account to sign in.",
                )}
              </p>
            )}
            {mode === "register" && (
              <p className="auth-help">
                {T(
                  "创建账号，进入您的客户门户。内部员工请联系管理员开通。",
                  "Register for the customer portal. Employees receive accounts from management.",
                )}
              </p>
            )}
            {mode === "forgot" && (
              <p className="auth-help">
                {T(
                  "输入账号，申请有效期为 15 分钟的恢复邮件。",
                  "Enter your username to request a 15-minute recovery link.",
                )}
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
                    const loginName = username.trim();
                    await onLogin({
                      username: loginName,
                      password,
                      rememberMe,
                    });
                    localStorage.setItem(rememberKey, String(rememberMe));
                    if (rememberMe)
                      localStorage.setItem(usernameKey, loginName);
                    else localStorage.removeItem(usernameKey);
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
                            invite: invite || undefined,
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
                      throw new Error(
                        (en && data.english) ||
                          data.message ||
                          T(
                            "提交失败，请重试。",
                            "Submission failed. Try again.",
                          ),
                      );
                    if (mode === "forgot") setMessage(data.message);
                    else {
                      changeMode("login");
                      setMessage(
                        mode === "register"
                          ? data.message
                          : T(
                              "密码已更新，请用新密码登录。",
                              "Password updated. Sign in with your new password.",
                            ),
                      );
                    }
                  }
                } catch (e) {
                  setLocalError(
                    e instanceof TypeError
                      ? T(
                          "连接失败，请检查本机服务后重试。",
                          "Connection failed. Check the service and try again.",
                        )
                      : (e as Error).message,
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              {mode !== "reset" && (
                <label>
                  {T("账号", "Username")}
                  <input
                    autoComplete="username"
                    placeholder={T("请输入账号", "Username")}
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
                        ? T(
                            "3–40 位，以小写字母开头，仅小写字母、数字、下划线或短横线",
                            "Use 3–40 characters. Start with a lowercase letter. Digits, underscores and hyphens are allowed.",
                          )
                        : undefined
                    }
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                  />
                  {mode === "register" && (
                    <small className="auth-help">
                      {T(
                        "3–40 位，以小写字母开头，可含数字、下划线、短横线。",
                        "Use 3–40 characters. Start with a lowercase letter. Digits, underscores and hyphens are allowed.",
                      )}
                    </small>
                  )}
                </label>
              )}
              {mode === "register" && (
                <>
                  <label>
                    {T("联系人", "Contact name")}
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
                    {T("公司名称", "Company")}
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
                    {T("联系邮箱", "Email")}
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
                  <label htmlFor="auth-password">
                    {mode === "reset"
                      ? T("新密码", "New password")
                      : T("密码", "Password")}
                  </label>
                  <PasswordInput
                    en={en}
                    id="auth-password"
                    placeholder={
                      mode === "login"
                        ? T("请输入密码", "Enter password")
                        : T("请设置新密码", "Set a password")
                    }
                    autoFocus={mode === "reset"}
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
                  {mode === "login" ? (
                    <button
                      className="link auth-forgot"
                      type="button"
                      disabled={busy}
                      onClick={() => changeMode("forgot")}
                    >
                      {T("忘记密码？", "Forgot password?")}
                    </button>
                  ) : (
                    <small className="auth-help">
                      {T("请设置 10–128 位密码。", "Use 10–128 characters.")}
                    </small>
                  )}
                </div>
              )}
              {(mode === "register" || mode === "reset") && (
                <div className="auth-password-field">
                  <label htmlFor="auth-confirmation">
                    {T("确认密码", "Confirm password")}
                  </label>
                  <PasswordInput
                    en={en}
                    id="auth-confirmation"
                    visibilityLabel={T("确认密码", "password confirmation")}
                    autoComplete="new-password"
                    required
                    disabled={busy}
                    maxLength={128}
                    value={confirmation}
                    ref={(el) => {
                      el?.setCustomValidity(
                        confirmation !== password
                          ? T("两次密码不一致", "Passwords do not match")
                          : "",
                      );
                    }}
                    onChange={(e) => setConfirmation(e.target.value)}
                  />
                </div>
              )}
              {mode === "login" && (
                <label className="auth-remember">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    disabled={busy}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setRememberMe(checked);
                      localStorage.setItem(rememberKey, String(checked));
                      if (!checked) localStorage.removeItem(usernameKey);
                    }}
                  />
                  {T("记住我（30 天）", "Remember me (30 days)")}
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
                    ? T("正在登录…", "Signing in…")
                    : T("正在提交…", "Submitting…")
                  : mode === "forgot"
                    ? T("申请恢复链接", "Request recovery link")
                    : mode === "reset"
                      ? T("保存新密码", "Save password")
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
                  <span>{T("还没有账号？", "New to Vesta?")}</span>
                  <button
                    className="link"
                    disabled={busy}
                    onClick={() => changeMode("register")}
                  >
                    {T("创建客户账号", "Create customer account")}
                  </button>
                </>
              ) : (
                <button
                  className="link"
                  disabled={busy}
                  onClick={() => changeMode("login")}
                >
                  {T("返回登录", "Back to sign in")}
                </button>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
