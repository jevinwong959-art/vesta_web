// Interpret dates and money only when the original entry identifies a single value.
export function parseQuickEntry(raw: string, today: string) {
  const dates = new Set<string>();
  const base = new Date(today + "T00:00:00Z");
  const addDays = (offset: number) => {
    const stamp = new Date(base);
    stamp.setUTCDate(stamp.getUTCDate() + offset);
    dates.add(stamp.toISOString().slice(0, 10));
  };
  let invalidDate = false;
  for (const match of raw.matchAll(
    /(?<!\d)(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})(?!\d)日?/g,
  )) {
    const value = [
      match[1],
      match[2].padStart(2, "0"),
      match[3].padStart(2, "0"),
    ].join("-");
    const stamp = new Date(value + "T00:00:00Z");
    if (!Number.isNaN(stamp.getTime()) && stamp.toISOString().startsWith(value))
      dates.add(value);
    else invalidDate = true;
  }
  for (const match of raw.matchAll(
    /day after tomorrow|后天|明天|今天|今日|昨日|昨天|\btomorrow\b|\btoday\b|\byesterday\b/gi,
  )) {
    const word = match[0].toLowerCase();
    const offset = /后天|day after/.test(word)
      ? 2
      : /明天|tomorrow/.test(word)
        ? 1
        : /昨日|昨天|yesterday/.test(word)
          ? -1
          : 0;
    addDays(offset);
  }
  const chineseDigits = "零一二三四五六七八九";
  for (const m of raw.matchAll(
    /(?<![\d.,负\-])(\d{1,3}|[零一二两三四五六七八九十]+)\s*天(?:之)?后|\bin\s+(\d{1,3})\s+days?\b|\b(\d{1,3})\s+days?\s+(?:later|from now)\b/gi,
  )) {
    const text = (m[1] || m[2] || m[3]).replace("两", "二");
    if (/^\d+$/.test(text)) addDays(Number(text));
    else if (text.length === 1 && chineseDigits.includes(text))
      addDays(chineseDigits.indexOf(text));
    else if (/^[一二三四五六七八九]?十[一二三四五六七八九]?$/.test(text)) {
      const [tens, ones] = text.split("十");
      addDays(
        (tens ? chineseDigits.indexOf(tens) : 1) * 10 +
          (ones ? chineseDigits.indexOf(ones) : 0),
      );
    } else invalidDate = true;
  }
  const weekDay = (base.getUTCDay() + 6) % 7;
  const weekdays = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
  for (const m of raw.matchAll(
    /(下下|下|本|这|上)?(?:周|星期|礼拜)([一二三四五六日天])|\b(?:(next|this|last)\s+)?(mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\b/gi,
  )) {
    const target = m[2]
      ? "一二三四五六日".indexOf(m[2].replace("天", "日"))
      : weekdays.indexOf(m[4].slice(0, 3).toLowerCase());
    const modifier = (m[1] || m[3] || "").toLowerCase();
    let delta = target - weekDay;
    if (modifier === "下下") delta += 14;
    else if (modifier === "下" || modifier === "next") delta += 7;
    else if (modifier === "上" || modifier === "last") delta -= 7;
    else if (!modifier && delta < 0) delta += 7;
    addDays(delta);
  }
  const amounts = new Set<string>(),
    currencies = new Set<string>();
  let invalidMoney = false;
  const addAmount = (number: string) => {
    if (/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(number))
      amounts.add(number.replaceAll(",", ""));
    else invalidMoney = true;
  };
  for (const match of raw.matchAll(
    /(?:USD|CNY|RMB|美元|人民币|金额|收款|定金|尾款|[$¥￥])\s*[:：]?\s*([-+]?\d+(?:[.,，\u00a0 ]+\d+)*(?:[eE][+-]?\d+|[万千]|[kKmM]\b)?)/gi,
  ))
    addAmount(match[1]);
  for (const match of raw.matchAll(
    /(?<![\w.,+-])([-+]?\d+(?:[.,，\u00a0 ]+\d+)*(?:[eE][+-]?\d+|[万千]|[kKmM]\b)?)\s*(?:USD|CNY|RMB|美元|人民币)/gi,
  ))
    addAmount(match[1]);
  for (const match of raw.matchAll(
    /(?<![A-Za-z])(?:USD|CNY|RMB)(?![A-Za-z])|人民币|美元/gi,
  ))
    currencies.add(/USD|美元/i.test(match[0]) ? "USD" : "CNY");
  return {
    date: !invalidDate && dates.size === 1 ? [...dates][0] : "",
    amount:
      !invalidMoney && currencies.size <= 1 && amounts.size === 1
        ? [...amounts][0]
        : "",
    currency: currencies.size === 1 ? [...currencies][0] : "",
  };
}
