import { useState, type ComponentPropsWithRef } from "react";
import { Eye, EyeOff } from "lucide-react";
import "./password-input.css";

type PasswordInputProps = Omit<ComponentPropsWithRef<"input">, "type"> & {
  en: boolean;
  id: string;
  visibilityLabel?: string;
};

export function PasswordInput({
  en,
  visibilityLabel = en ? "password" : "密码",
  ...input
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  const action = en
    ? (visible ? "Hide " : "Show ") + visibilityLabel
    : (visible ? "隐藏" : "显示") + visibilityLabel;
  const Icon = visible ? EyeOff : Eye;
  return (
    <span className="password-input">
      <input {...input} type={visible ? "text" : "password"} />
      <button
        type="button"
        className="password-visibility"
        aria-label={action}
        title={action}
        aria-controls={input.id}
        disabled={input.disabled}
        onClick={() => setVisible(!visible)}
      >
        <Icon size={18} aria-hidden="true" />
      </button>
    </span>
  );
}
