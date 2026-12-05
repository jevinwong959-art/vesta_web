let reference: string | null = null;
export const setReferenceDate = (value: string | null) => {
  reference = value;
};
export const businessNow = () =>
  reference ? new Date(reference + "T10:00:00+08:00") : new Date();
export const businessDay = () =>
  businessNow().toLocaleDateString("en-CA", { timeZone: "Asia/Shanghai" });

export function displayTime(value: string | Date | undefined, en: boolean) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(en ? "en-GB" : "zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZoneName: "shortOffset",
  }).format(date);
}
