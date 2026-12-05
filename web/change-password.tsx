import React, { useEffect, useRef, useState } from "react";
import { Dialog } from "./parity";
import { PasswordInput } from "./password-input";
import { errorText, type TradeError } from "./trade-language";
import "./change-password.css";

type PasswordChange = {
  currentPassword?: string;
  newPassword: string;
  confirmPassword: string;
};

export function ChangePasswordDialog({
  mode = "self",
  username,
  en,
  change,
  onClose,
  onSuccess,
}: {
  mode?: "self" | "admin";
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
  const adminReset = mode === "admin";
  const title = adminReset
    ? T("重置密码", "Reset password")
    : T("修改密码", "Change password");

  useEffect(() => {
    const form = formRef.current;
    if (form?.closest("[role=dialog]") !== document.activeElement) return;
    const field = form.elements.namedItem(
      adminReset ? "newPassword" : "currentPassword",
    );
    if (field instanceof HTMLInputElement) field.focus();
  }, [adminReset]);
  useEffect(() => {
    const field =
      error?.field && formRef.current?.elements.namedItem(error.field);
    if (field instanceof HTMLInputElement) field.focus();
  }, [error]);

  return (
    <Dialog
      title={title}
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
            : adminReset
              ? title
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
          const newPassword = String(values.get("newPassword"));
          const confirmPassword = String(values.get("confirmPassword"));
          if (newPassword !== confirmPassword) {
            setError(
              Object.assign(new Error("两次输入的新密码不一致。"), {
                field: "confirmPassword",
                english: "The new passwords do not match.",
              }),
            );
            return;
          }
          setBusy(true);
          setError(null);
          try {
            await change({
              ...(!adminReset && {
                currentPassword: String(values.get("currentPassword")),
              }),
              newPassword,
              confirmPassword,
            });
            onSuccess();
          } catch (cause) {
            setError(cause as TradeError);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="password-account">
          <span>
            {adminReset
              ? T("重置账号", "Account to reset")
              : T("当前账号", "Current account")}
          </span>
          <strong>{username}</strong>
          <input
            type="text"
            name="username"
            autoComplete="username"
            value={username}
            readOnly
            hidden
          />
        </div>
        {!adminReset && (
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
        )}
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
        <div className="password-dialog-field">
          <label htmlFor="account-confirm-password">
            {T("确认新密码", "Confirm new password")}
          </label>
          <PasswordInput
            en={en}
            id="account-confirm-password"
            name="confirmPassword"
            visibilityLabel={T("确认新密码", "password confirmation")}
            autoComplete="new-password"
            required
            maxLength={128}
            disabled={busy}
            aria-invalid={error?.field === "confirmPassword" || undefined}
            aria-describedby={
              error?.field === "confirmPassword" ? feedbackId : undefined
            }
          />
        </div>
        {adminReset && (
          <p className="password-reset-note">
            {T(
              "重置后，此账号需要用新密码重新登录。",
              "After the reset, this person must sign in again with the new password.",
            )}
          </p>
        )}
        {error && (
          <p className="alert error" id={feedbackId} role="alert">
            {errorText(error, T)}
          </p>
        )}
      </form>
    </Dialog>
  );
}
