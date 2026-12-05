import React, { useEffect, useRef, useState } from "react";
import { Dialog } from "./parity";
import { PasswordInput } from "./password-input";
import { errorText, type TradeError } from "./trade-language";
import "./change-password.css";

type PasswordChange = { currentPassword: string; newPassword: string };

export function ChangePasswordDialog({
  username,
  en,
  change,
  onClose,
  onSuccess,
}: {
  username: string;
  en: boolean;
  change: (values: PasswordChange) => Promise<unknown>;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const T = (zh: string, english: string) => (en ? english : zh);
  const formRef = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<TradeError | null>(null);
  const feedbackId = "change-password-error";

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const field = formRef.current?.elements.namedItem("currentPassword");
      if (field instanceof HTMLInputElement) field.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  useEffect(() => {
    const field =
      error?.field && formRef.current?.elements.namedItem(error.field);
    if (field instanceof HTMLInputElement) field.focus();
  }, [error]);

  return (
    <Dialog
      title={T("修改密码", "Change password")}
      wide={false}
      onClose={() => {
        if (!busy) onClose();
      }}
      closeDisabled={busy}
      footer={
        <button
          type="submit"
          form="change-password-form"
          className="btn primary"
          disabled={busy}
        >
          {busy
            ? T("正在保存…", "Saving…")
            : T("保存新密码", "Save new password")}
        </button>
      }
    >
      <form
        ref={formRef}
        id="change-password-form"
        onChange={() => setError(null)}
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          const values = new FormData(event.currentTarget);
          setBusy(true);
          setError(null);
          try {
            await change({
              currentPassword: String(values.get("currentPassword")),
              newPassword: String(values.get("newPassword")),
            });
            onSuccess();
          } catch (cause) {
            setError(cause as TradeError);
          } finally {
            setBusy(false);
          }
        }}
      >
        <input
          type="text"
          name="username"
          autoComplete="username"
          value={username}
          readOnly
          hidden
        />
        <div className="password-dialog-field">
          <label htmlFor="account-current-password">
            {T("当前密码", "Current password")}
          </label>
          <PasswordInput
            en={en}
            id="account-current-password"
            name="currentPassword"
            visibilityLabel={T("当前密码", "current password")}
            autoComplete="current-password"
            required
            maxLength={200}
            disabled={busy}
            aria-invalid={error?.field === "currentPassword" || undefined}
            aria-describedby={
              error?.field === "currentPassword" ? feedbackId : undefined
            }
          />
        </div>
        <div className="password-dialog-field">
          <label htmlFor="account-new-password">
            {T("新密码", "New password")}
          </label>
          <PasswordInput
            en={en}
            id="account-new-password"
            name="newPassword"
            visibilityLabel={T("新密码", "new password")}
            autoComplete="new-password"
            required
            minLength={10}
            maxLength={128}
            disabled={busy}
            aria-invalid={error?.field === "newPassword" || undefined}
            aria-describedby={
              error?.field === "newPassword"
                ? "new-password-hint " + feedbackId
                : "new-password-hint"
            }
          />
          <small id="new-password-hint">
            {T("使用 10–128 个字符。", "Use 10–128 characters.")}
          </small>
        </div>
        {error && (
          <p className="alert error" id={feedbackId} role="alert">
            {errorText(error, T)}
          </p>
        )}
      </form>
    </Dialog>
  );
}
