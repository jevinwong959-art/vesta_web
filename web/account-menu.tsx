import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, KeyRound, LogOut } from "lucide-react";

export function AccountMenu({
  name,
  role,
  en,
  onChangePassword,
  onSignOut,
}: {
  name: string;
  role: string;
  en: boolean;
  onChangePassword: () => void;
  onSignOut: () => void;
}) {
  const [open, setOpen] = useState(false);
  const group = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const label = en ? "Account menu" : "账号菜单";

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: Event) => {
      if (!group.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    window.addEventListener("keydown", closeOnEscape, true);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
      window.removeEventListener("keydown", closeOnEscape, true);
    };
  }, [open]);

  function choose(action: () => void) {
    trigger.current?.focus();
    setOpen(false);
    action();
  }

  return (
    <div className="profile account-menu" ref={group}>
      <button
        type="button"
        className="account-trigger"
        ref={trigger}
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen(!open)}
      >
        <span className="avatar" aria-hidden="true">
          {name.slice(0, 1)}
        </span>
        <span className="account-identity">
          <strong>{name}</strong>
          <small>{role}</small>
        </span>
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      {open && (
        <section className="account-actions" id={panelId} aria-label={label}>
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => choose(onChangePassword)}
          >
            <KeyRound size={16} aria-hidden="true" />
            {en ? "Change password" : "修改密码"}
          </button>
          <button type="button" onClick={() => choose(onSignOut)}>
            <LogOut size={16} aria-hidden="true" />
            {en ? "Sign out" : "退出登录"}
          </button>
        </section>
      )}
    </div>
  );
}
