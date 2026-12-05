import { createContext, useContext } from "react";
export type Translate = (zh: string, en: string) => string;
export const TradeLanguage = createContext<Translate>((zh) => zh);
export const useTradeLanguage = () => useContext(TradeLanguage);

export type TradeError = Error & {
  field?: string;
  english?: string;
  code?: string;
  status?: number;
};
export function errorText(error: TradeError, T: Translate): string {
  if (error.english) return T(error.message, error.english);
  if (error.code === "invalid_field")
    return T(
      "请检查输入值的格式和范围。",
      "Check the format and range of the entered value.",
    );
  if (error.status === 403)
    return T(
      "当前账号没有此操作权限。",
      "Your account does not have permission for this action.",
    );
  if (error.status === 401)
    return T("请重新登录。", "Sign in again to continue.");
  if (error.status === 404)
    return T(
      "记录已不存在，请刷新。",
      "This record is unavailable. Refresh and try again.",
    );
  if (error instanceof TypeError)
    return T(
      "连接失败，请检查网络后重试。",
      "Connection failed. Check your network and retry.",
    );
  if (error.message.includes(" / "))
    return T(error.message.split(" / ")[0], error.message.split(" / ").at(-1)!);
  return T(
    error.message,
    /[\u3400-\u9fff]/.test(error.message)
      ? "Unable to save. Check the details and try again."
      : error.message,
  );
}
