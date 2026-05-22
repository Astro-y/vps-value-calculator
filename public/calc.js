export const currencies = ["CNY", "USD", "GBP", "EUR", "JPY", "KRW", "HKD", "TWD", "CAD", "SGD", "AUD"];

export const billingPeriods = {
  monthly: { label: "月付", months: 1 },
  quarterly: { label: "季付", months: 3 },
  semiannual: { label: "半年付", months: 6 },
  annual: { label: "年付", months: 12 },
  biennial: { label: "两年付", months: 24 },
  triennial: { label: "三年付", months: 36 },
  fiveYears: { label: "五年付", months: 60 }
};

export function calculateVpsValue(input, rates) {
  const renewAmount = Number(input.renewAmount);
  const salePrice = input.salePrice === "" || input.salePrice == null ? null : Number(input.salePrice);
  const currency = input.currency;
  const period = billingPeriods[input.billingPeriod];
  const expiryDate = parseLocalDate(input.expiryDate);
  const tradeDate = parseLocalDate(input.tradeDate);

  if (!Number.isFinite(renewAmount) || renewAmount <= 0) {
    throw new Error("请输入有效的续费金额。");
  }

  if (!period) {
    throw new Error("请选择付款周期。");
  }

  if (!expiryDate || !tradeDate) {
    throw new Error("请选择交易日期和到期日期。");
  }

  const manualRate = Number(input.manualRate);
  const hasManualRate = Number.isFinite(manualRate) && manualRate > 0;

  let cnyPerUnit;
  if (hasManualRate) {
    cnyPerUnit = manualRate;
  } else if (currency === "CNY") {
    cnyPerUnit = 1;
  } else {
    if (!rates?.CNY) {
      throw new Error("汇率数据缺少 CNY。");
    }
    const currencyRate = rates[currency];
    if (!currencyRate) {
      throw new Error(`汇率数据缺少 ${currency}。`);
    }
    cnyPerUnit = rates.CNY / currencyRate;
  }

  const cycleStartDate = addMonths(expiryDate, -period.months);
  const totalDays = Math.max(1, daysBetween(cycleStartDate, expiryDate));
  const rawRemainingDays = daysBetween(tradeDate, expiryDate);
  const remainingDays = clamp(rawRemainingDays, 0, totalDays);
  const cnyRenewAmount = renewAmount * cnyPerUnit;
  const remainingValue = cnyRenewAmount * (remainingDays / totalDays);
  const premium = salePrice == null || !Number.isFinite(salePrice) ? null : salePrice - remainingValue;
  const premiumRate = premium == null || remainingValue === 0 ? null : premium / remainingValue;

  return {
    renewAmount,
    currency,
    billingPeriod: input.billingPeriod,
    billingPeriodLabel: period.label,
    expiryDate: input.expiryDate,
    tradeDate: input.tradeDate,
    cycleStartDate: formatDateInput(cycleStartDate),
    totalDays,
    remainingDays,
    cnyPerUnit,
    rateSource: hasManualRate ? "manual" : currency === "CNY" ? "cny" : "reference",
    cnyRenewAmount,
    remainingValue,
    salePrice,
    premium,
    premiumRate
  };
}

export function addMonths(date, monthDelta) {
  const result = new Date(date.getFullYear(), date.getMonth(), 1);
  const originalDay = date.getDate();
  result.setMonth(result.getMonth() + monthDelta);
  const lastDay = new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate();
  result.setDate(Math.min(originalDay, lastDay));
  return result;
}

export function daysBetween(start, end) {
  const startUtc = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate());
  const endUtc = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate());
  return Math.round((endUtc - startUtc) / 86400000);
}

export function parseLocalDate(value) {
  if (!value) return null;
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day);
}

export function formatDateInput(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function formatMoney(value, currency = "CNY") {
  const symbol = currency === "CNY" ? "¥" : `${currency} `;
  return `${symbol}${Number(value || 0).toFixed(2)}`;
}

export function formatPercent(value) {
  if (value == null || !Number.isFinite(value)) return "-";
  return `${(value * 100).toFixed(2)}%`;
}

export function generateMarkdown(result, config = {}) {
  const rows = [
    ["交易日期", result.tradeDate],
    ["到期日期", result.expiryDate],
    ["付款周期", result.billingPeriodLabel],
    ["续费价格", `${result.currency} ${result.renewAmount.toFixed(2)}`],
    ["续费折合", formatMoney(result.cnyRenewAmount)],
    ["剩余天数", `${result.remainingDays} / ${result.totalDays} 天`],
    ["剩余价值", formatMoney(result.remainingValue)]
  ];

  if (result.salePrice != null && Number.isFinite(result.salePrice)) {
    rows.push(["售价", formatMoney(result.salePrice)]);
    rows.push(["溢价", `${formatMoney(result.premium)} (${formatPercent(result.premiumRate)})`]);
  }

  const configRows = [
    ["VPS 商家", config.vendor],
    ["产品名称", config.product],
    ["产品特色", config.feature],
    ["CPU", config.cpu],
    ["内存", config.memory],
    ["存储", config.storage],
    ["带宽", config.bandwidth],
    ["流量限制", config.traffic],
    ["机房位置", config.location]
  ].filter(([, value]) => value);

  const lines = ["## VPS 剩余价值", "", "| 项目 | 内容 |", "| --- | --- |"];
  rows.forEach(([label, value]) => lines.push(`| ${escapeMarkdown(label)} | ${escapeMarkdown(value)} |`));

  if (configRows.length) {
    lines.push("", "## 配置信息", "", "| 项目 | 内容 |", "| --- | --- |");
    configRows.forEach(([label, value]) => lines.push(`| ${escapeMarkdown(label)} | ${escapeMarkdown(value)} |`));
  }

  return lines.join("\n");
}

function escapeMarkdown(value) {
  return String(value ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}
