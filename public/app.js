import {
  billingPeriods,
  calculateVpsValue,
  currencies,
  formatMoney,
  formatPercent,
  generateMarkdown
} from "./calc.js";

const form = document.querySelector("#calculator-form");
const currencySelect = document.querySelector("#currency-select");
const periodSelect = document.querySelector("#period-select");
const rateStatus = document.querySelector("#rate-status");
const calculationStatus = document.querySelector("#calculation-status");
const markdownOutput = document.querySelector("#markdown-output");
const manualRateInput = document.querySelector("#manual-rate");
const rateHint = document.querySelector("#rate-hint");

const elements = {
  card: document.querySelector("#result-card"),
  product: document.querySelector("#result-product"),
  feature: document.querySelector("#result-feature"),
  remainingValue: document.querySelector("#remaining-value"),
  renewCny: document.querySelector("#renew-cny"),
  remainingDays: document.querySelector("#remaining-days"),
  salePrice: document.querySelector("#sale-price"),
  premium: document.querySelector("#premium"),
  details: document.querySelector("#result-details")
};

let rates = null;
let latestResult = null;
let latestMarkdown = "";
let latestConfig = {};

init();

async function init() {
  hydrateOptions();
  hydrateDefaultDates();
  bindEvents();
  await loadRates();
}

function hydrateOptions() {
  currencySelect.innerHTML = currencies
    .map((currency) => `<option value="${currency}">${currency}</option>`)
    .join("");
  currencySelect.value = "USD";

  periodSelect.innerHTML = Object.entries(billingPeriods)
    .map(([value, period]) => `<option value="${value}">${period.label}</option>`)
    .join("");
  periodSelect.value = "annual";

  syncManualRateField();
}

function syncManualRateField() {
  const currency = currencySelect.value;
  manualRateInput.disabled = false;
  manualRateInput.placeholder = "";

  if (currency === "CNY") {
    rateHint.textContent = "1 CNY = 1.0000 CNY";
    return;
  }

  const referenceRate = getReferenceRate(currency);

  if (referenceRate) {
    const formattedRate = formatRateValue(referenceRate);
    rateHint.textContent = `1 ${currency} = ${formattedRate} CNY`;
  } else {
    rateHint.textContent = `1 ${currency} = 待加载 CNY`;
  }
}

function getReferenceRate(currency) {
  if (!rates?.CNY || !rates?.[currency]) return null;
  const computed = rates.CNY / rates[currency];
  return Number.isFinite(computed) && computed > 0 ? computed : null;
}

function formatRateValue(value) {
  return Number(value).toFixed(4);
}

function hydrateDefaultDates() {
  const today = new Date();
  const nextYear = new Date(today);
  nextYear.setFullYear(nextYear.getFullYear() + 1);
  form.tradeDate.value = toInputDate(today);
  form.expiryDate.value = toInputDate(nextYear);
}

function bindEvents() {
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    calculateAndRender();
  });

  form.addEventListener("reset", () => {
    window.setTimeout(() => {
      hydrateDefaultDates();
      markdownOutput.value = "";
      latestResult = null;
      latestMarkdown = "";
      calculationStatus.textContent = "等待输入";
      calculationStatus.className = "";
      syncManualRateField();
      renderEmptyResult();
    });
  });

  currencySelect.addEventListener("change", () => {
    manualRateInput.value = "";
    syncManualRateField();
  });

  document.querySelector("#copy-markdown").addEventListener("click", copyMarkdown);
  document.querySelector("#download-image").addEventListener("click", downloadImage);
}

async function loadRates() {
  setStatus(rateStatus, "汇率加载中...", "warn");
  try {
    const response = await fetch(`/api/rates?symbols=${currencies.join(",")}`, { cache: "no-store" });
    const contentType = response.headers.get("content-type") || "";

    if (!contentType.includes("application/json")) {
      throw new Error("汇率接口返回了页面内容，请确认使用 Wrangler Worker 服务访问。");
    }

    const payload = await response.json();

    if (!response.ok || payload.success === false) {
      throw new Error(payload.error || "汇率加载失败。");
    }

    rates = payload.rates;
    setStatus(rateStatus, formatRateStatus(payload), "ok");
    syncManualRateField();
    calculateAndRender({ silent: true });
  } catch (error) {
    rates = null;
    setStatus(rateStatus, error.message, "error");
  }
}

function formatRateDate(isoDate) {
  const parts = String(isoDate).split("-");
  if (parts.length !== 3) return String(isoDate);
  const [y, m, d] = parts;
  return `${y}/${parseInt(m, 10)}/${parseInt(d, 10)}`;
}

function formatRateStatus(payload) {
  const rateDate = payload.date ? formatRateDate(payload.date) : "";
  const chinaDate = payload.chinaDate ? formatRateDate(payload.chinaDate) : "";

  if (rateDate && chinaDate && payload.date !== payload.chinaDate) {
    return `参考汇率 · 数据 ${rateDate} · 今日刷新`;
  }

  if (rateDate) {
    return `参考汇率 · 数据 ${rateDate}`;
  }

  if (chinaDate) {
    return `参考汇率 · 今日刷新 ${chinaDate}`;
  }

  return "参考汇率";
}

function calculateAndRender(options = {}) {
  if (!rates) {
    if (!options.silent) setStatus(calculationStatus, "汇率不可用", "error");
    return;
  }

  try {
    const formData = new FormData(form);
    const input = Object.fromEntries(formData.entries());
    const config = getConfig(input);
    const result = calculateVpsValue(input, rates);
    const markdown = generateMarkdown(result, config);

    latestResult = result;
    latestConfig = config;
    latestMarkdown = markdown;
    markdownOutput.value = markdown;
    renderResult(result, config);
    elements.card.classList.add("is-calculated");
    setStatus(calculationStatus, "已计算", "ok");
  } catch (error) {
    elements.card.classList.remove("is-calculated");
    if (!options.silent) setStatus(calculationStatus, error.message, "error");
  }
}

function renderResult(result, config) {
  elements.product.textContent = config.product || config.vendor || "未填写产品";
  elements.feature.textContent = config.feature || "剩余价值";
  elements.remainingValue.textContent = formatMoney(result.remainingValue);
  elements.renewCny.textContent = formatMoney(result.cnyRenewAmount);
  elements.remainingDays.textContent = `${result.remainingDays} / ${result.totalDays} 天`;
  elements.salePrice.textContent = result.salePrice == null ? "-" : formatMoney(result.salePrice);
  elements.premium.textContent = result.premium == null
    ? "-"
    : `${formatMoney(result.premium)} / ${formatPercent(result.premiumRate)}`;

  const detailRows = [
    ["交易日期", result.tradeDate],
    ["到期日期", result.expiryDate],
    ["周期开始", result.cycleStartDate],
    ["续费价格", `${result.currency} ${result.renewAmount.toFixed(2)}`],
    ["机房位置", config.location],
    ["CPU", config.cpu],
    ["内存", config.memory],
    ["存储", config.storage],
    ["带宽", config.bandwidth],
    ["流量", config.traffic]
  ].filter(([, value]) => value);

  elements.details.innerHTML = detailRows
    .map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`)
    .join("");
}

function renderEmptyResult() {
  elements.card.classList.remove("is-calculated");
  elements.product.textContent = "未填写产品";
  elements.feature.textContent = "剩余价值";
  elements.remainingValue.textContent = "¥0.00";
  elements.renewCny.textContent = "¥0.00";
  elements.remainingDays.textContent = "0 / 0 天";
  elements.salePrice.textContent = "-";
  elements.premium.textContent = "-";
  elements.details.innerHTML = "";
}

async function copyMarkdown() {
  if (!latestMarkdown) {
    setStatus(calculationStatus, "请先计算", "warn");
    return;
  }

  await navigator.clipboard.writeText(latestMarkdown);
  setStatus(calculationStatus, "Markdown 已复制", "ok");
}

function downloadImage() {
  if (!latestResult) {
    setStatus(calculationStatus, "请先计算", "warn");
    return;
  }

  const canvas = renderResultCanvas(latestResult, latestConfig);
  const link = document.createElement("a");
  link.download = `vps-value-${latestResult.tradeDate}.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
}

const CANVAS_PALETTE = {
  bgTop: "#a8e0c6",
  bgBottom: "#82d2a7",
  leaf: "#4c9c78",
  card: "#fff8ec",
  cardEdge: "rgba(121, 79, 39, 0.18)",
  cardInner: "rgba(121, 79, 39, 0.08)",
  text: "#794f27",
  textMuted: "#9f927d",
  textSoft: "#a89776",
  primary: "#19c8b9",
  primaryDark: "#008077",
  primarySoft: "#e6f9f6",
  accent: "#f1e26f",
  accentWarm: "#e59266",
  divider: "#d8d0c3",
  cream: "#fdfdf5",
  border: "#e8dcc8",
  shadow: "rgba(189, 174, 160, 0.6)"
};

const CANVAS_FONT = "'Nunito', 'Noto Sans SC', 'Microsoft YaHei', 'Segoe UI', sans-serif";

function renderResultCanvas(result, config) {
  const scale = window.devicePixelRatio || 1;
  const width = 1000;
  const cardPad = 32;
  const contentPad = 44;
  const contentX = cardPad + contentPad;
  const contentMaxWidth = width - cardPad * 2 - contentPad * 2;

  const details = [
    ["交易日期", result.tradeDate],
    ["到期日期", result.expiryDate],
    ["付款周期", result.billingPeriodLabel],
    ["续费价格", `${result.currency} ${result.renewAmount.toFixed(2)}`],
    ["商家", config.vendor],
    ["机房", config.location],
    ["CPU", config.cpu],
    ["内存", config.memory],
    ["存储", config.storage],
    ["带宽", config.bandwidth],
    ["流量", config.traffic]
  ].filter(([, value]) => value);

  const hasSalePrice = result.salePrice != null && Number.isFinite(result.salePrice);
  const hasDetails = details.length > 0;
  const detailLayout = hasDetails ? layoutDetails(details, contentMaxWidth - 140) : { rows: [], height: 0 };
  const headerHeight = 56;
  const headerGap = 28;
  const headlineHeight = hasSalePrice ? 200 : 170;
  const metricsHeight = 180;
  const detailsSection = hasDetails ? 36 + 16 + 28 + 16 + detailLayout.height : 0;
  const cardBottomPad = 48;
  const cardInnerHeight = 28 + headerHeight + headerGap + headlineHeight + metricsHeight + detailsSection + cardBottomPad;
  const height = Math.max(680, cardInnerHeight + cardPad * 2);

  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;

  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);

  drawCanvasBackground(ctx, width, height);

  const cardX = cardPad;
  const cardY = cardPad;
  const cardW = width - cardPad * 2;
  const cardH = height - cardPad * 2;
  drawHardShadowCard(ctx, cardX, cardY, cardW, cardH, 36);

  const topY = cardY + 28;
  const statusPillW = 144;
  drawCanvasMascotPill(ctx, cardX + cardW - contentPad - statusPillW, topY + 4, "已计算");

  const productLabel = config.product || config.vendor || "VPS 剩余价值";
  const productMaxWidth = contentMaxWidth - statusPillW - 16;
  ctx.fillStyle = CANVAS_PALETTE.text;
  ctx.font = `900 26px ${CANVAS_FONT}`;
  ctx.fillText(truncateText(ctx, productLabel, productMaxWidth), contentX, topY + 34);

  const headlineTop = topY + headerHeight + headerGap;
  const valueY = headlineTop + (hasSalePrice ? 72 : 64);
  let metricsY;
  if (hasSalePrice) {
    drawDualHeadline(ctx, contentX, valueY, contentMaxWidth, result, config);
    metricsY = valueY + 130;
  } else {
    const valueText = formatMoney(result.remainingValue);
    ctx.font = `900 64px ${CANVAS_FONT}`;
    ctx.fillStyle = CANVAS_PALETTE.primaryDark;
    ctx.fillText(valueText, contentX, valueY);
    const valueWidth = ctx.measureText(valueText).width;
    drawWavyUnderline(ctx, contentX, valueY + 14, Math.min(valueWidth + 36, contentMaxWidth - 40));
    drawFeatureTag(ctx, contentX, valueY + 36, config.feature || "剩余价值");
    metricsY = valueY + 116;
  }
  const metricRows = [
    ["续费折合", formatMoney(result.cnyRenewAmount)],
    ["剩余天数", `${result.remainingDays} / ${result.totalDays} 天`],
    ["售价", result.salePrice == null ? "-" : formatMoney(result.salePrice)],
    ["溢价", result.premium == null ? "-" : `${formatMoney(result.premium)} / ${formatPercent(result.premiumRate)}`]
  ];
  drawMetrics(ctx, metricRows, contentX, metricsY, contentMaxWidth);

  if (hasDetails) {
    const dividerY = metricsY + 178;
    drawTriangleDivider(ctx, contentX, dividerY, contentMaxWidth);
    drawSectionTitle(ctx, contentX, dividerY + 38, "配置明细");
    drawDetails(ctx, detailLayout.rows, contentX, dividerY + 78, contentMaxWidth);
  }
  return canvas;
}

function drawSectionTitle(ctx, x, y, label) {
  ctx.save();
  ctx.fillStyle = CANVAS_PALETTE.primary;
  ctx.beginPath();
  ctx.arc(x + 5, y - 6, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = CANVAS_PALETTE.text;
  ctx.font = `900 18px ${CANVAS_FONT}`;
  ctx.fillText(label, x + 18, y);
  ctx.restore();
}

function drawCanvasBackground(ctx, width, height) {
  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, CANVAS_PALETTE.bgTop);
  gradient.addColorStop(1, CANVAS_PALETTE.bgBottom);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
  drawLeafPattern(ctx, width, height);
}

function drawHardShadowCard(ctx, x, y, w, h, radius) {
  ctx.save();
  ctx.fillStyle = CANVAS_PALETTE.shadow;
  drawRoundedPath(ctx, x, y + 6, w, h, radius);
  ctx.fill();
  ctx.restore();

  drawRoundedPath(ctx, x, y, w, h, radius);
  ctx.fillStyle = CANVAS_PALETTE.card;
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = CANVAS_PALETTE.cardEdge;
  ctx.stroke();

  drawRoundedPath(ctx, x + 10, y + 10, w - 20, h - 20, radius - 8);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = CANVAS_PALETTE.cardInner;
  ctx.setLineDash([6, 7]);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawRoundedPath(ctx, x, y, w, h, radius) {
  const r = Math.min(radius, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawDualHeadline(ctx, x, y, maxWidth, result, config) {
  const gap = 28;
  const colWidth = (maxWidth - gap) / 2;
  const rightX = x + colWidth + gap;

  ctx.fillStyle = CANVAS_PALETTE.textSoft;
  ctx.font = `700 14px ${CANVAS_FONT}`;
  ctx.fillText("剩余价值", x, y - 56);
  ctx.fillText("售价", rightX, y - 56);

  const remainText = formatMoney(result.remainingValue);
  ctx.fillStyle = CANVAS_PALETTE.primaryDark;
  ctx.font = `900 54px ${CANVAS_FONT}`;
  ctx.fillText(remainText, x, y);
  const remainWidth = ctx.measureText(remainText).width;
  drawWavyUnderline(ctx, x, y + 12, Math.min(remainWidth + 28, colWidth - 12), CANVAS_PALETTE.accent);

  const saleText = formatMoney(result.salePrice);
  ctx.fillStyle = CANVAS_PALETTE.accentWarm;
  ctx.font = `900 54px ${CANVAS_FONT}`;
  ctx.fillText(saleText, rightX, y);
  const saleWidth = ctx.measureText(saleText).width;
  drawWavyUnderline(ctx, rightX, y + 12, Math.min(saleWidth + 28, colWidth - 12), "#f4a779");

  drawFeatureTag(ctx, x, y + 42, config.feature || "剩余价值");
  if (result.premium != null && result.premiumRate != null) {
    drawPremiumPill(ctx, rightX, y + 42, result.premium, result.premiumRate);
  }
}

function drawPremiumPill(ctx, x, y, premium, rate) {
  const positive = premium > 0;
  const stroke = positive ? "#e05a5a" : "#6fba2c";
  const bg = positive ? "#fdecec" : "#eef7df";
  const sign = positive ? "+" : "";
  const text = `溢价 ${sign}${formatMoney(premium)} / ${formatPercent(rate)}`;
  ctx.save();
  ctx.font = `800 14px ${CANVAS_FONT}`;
  const w = ctx.measureText(text).width + 28;
  const h = 32;
  drawRoundedPath(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.fillStyle = stroke;
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + 14, y + h / 2 + 1);
  ctx.textBaseline = "alphabetic";
  ctx.restore();
}

function drawWavyUnderline(ctx, x, y, width, color = CANVAS_PALETTE.accent) {
  const amp = 5;
  const period = 22;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x, y);
  for (let cx = 0; cx < width; cx += period) {
    ctx.quadraticCurveTo(x + cx + period / 4, y - amp, x + cx + period / 2, y);
    ctx.quadraticCurveTo(x + cx + (period * 3) / 4, y + amp, x + cx + period, y);
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  ctx.stroke();
  ctx.restore();
}

function drawFeatureTag(ctx, x, y, label) {
  ctx.save();
  ctx.font = `800 14px ${CANVAS_FONT}`;
  const text = truncateText(ctx, label, 360);
  const w = ctx.measureText(text).width + 28;
  const h = 32;
  drawRoundedPath(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = CANVAS_PALETTE.cream;
  ctx.fill();
  ctx.strokeStyle = CANVAS_PALETTE.accentWarm;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.fillStyle = CANVAS_PALETTE.accentWarm;
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + 14, y + h / 2 + 1);
  ctx.textBaseline = "alphabetic";
  ctx.restore();
}

function drawTriangleDivider(ctx, x, y, width) {
  ctx.save();
  ctx.strokeStyle = "rgba(121, 79, 39, 0.18)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + width, y);
  ctx.stroke();

  ctx.fillStyle = CANVAS_PALETTE.divider;
  const triCount = 6;
  const span = width / (triCount + 1);
  for (let i = 1; i <= triCount; i++) {
    const cx = x + i * span;
    const flip = i % 2 === 0;
    const ty = flip ? y + 4 : y - 4;
    const ty2 = flip ? y + 14 : y - 14;
    ctx.beginPath();
    ctx.moveTo(cx - 6, ty);
    ctx.lineTo(cx + 6, ty);
    ctx.lineTo(cx, ty2);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawMetrics(ctx, rows, x, y, totalWidth) {
  const gap = 18;
  const colWidth = (totalWidth - gap) / 2;
  rows.forEach(([label, value], index) => {
    const col = index % 2;
    const row = Math.floor(index / 2);
    const boxX = x + col * (colWidth + gap);
    const boxY = y + row * 90;
    drawMetricCard(ctx, boxX, boxY, colWidth, 78, label, value);
  });
}

function drawMetricCard(ctx, x, y, w, h, label, value) {
  ctx.save();
  drawRoundedPath(ctx, x, y, w, h, 20);
  ctx.fillStyle = "#faf8f2";
  ctx.fill();
  ctx.strokeStyle = "#e0d5bf";
  ctx.lineWidth = 1.8;
  ctx.setLineDash([7, 6]);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = CANVAS_PALETTE.primary;
  ctx.beginPath();
  ctx.arc(x + 16, y + 24, 4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = CANVAS_PALETTE.textSoft;
  ctx.font = `700 15px ${CANVAS_FONT}`;
  ctx.fillText(label, x + 30, y + 29);
  ctx.fillStyle = CANVAS_PALETTE.text;
  ctx.font = `900 24px ${CANVAS_FONT}`;
  ctx.fillText(truncateText(ctx, value, w - 36), x + 16, y + 60);
  ctx.restore();
}

function drawDetails(ctx, rows, x, y, totalWidth) {
  ctx.save();
  ctx.font = `600 18px ${CANVAS_FONT}`;
  const labelColumnWidth = 130;
  rows.forEach((row) => {
    const rowY = y + row.y;

    ctx.strokeStyle = "rgba(121, 79, 39, 0.1)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x, rowY - 24);
    ctx.lineTo(x + totalWidth, rowY - 24);
    ctx.stroke();

    ctx.fillStyle = CANVAS_PALETTE.primary;
    ctx.beginPath();
    ctx.arc(x + 5, rowY - 6, 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = CANVAS_PALETTE.textSoft;
    ctx.font = `600 16px ${CANVAS_FONT}`;
    ctx.fillText(row.label, x + 18, rowY);

    ctx.fillStyle = CANVAS_PALETTE.text;
    ctx.font = `800 18px ${CANVAS_FONT}`;
    row.lines.forEach((line, lineIndex) => {
      ctx.fillText(line, x + labelColumnWidth, rowY + lineIndex * 26);
    });
  });
  ctx.restore();
}

function layoutDetails(rows, maxWidth) {
  const scratch = document.createElement("canvas").getContext("2d");
  scratch.font = `800 18px ${CANVAS_FONT}`;
  let y = 0;
  const laidOutRows = rows.map(([label, value]) => {
    const lines = measureWrappedLines(scratch, String(value), maxWidth, 2);
    const row = { label, lines, y };
    y += Math.max(40, lines.length * 26 + 14);
    return row;
  });

  return { rows: laidOutRows, height: y };
}

function measureWrappedLines(ctx, value, maxWidth, maxLines = Infinity) {
  const text = String(value || "");
  const lines = [];
  let current = "";

  for (const char of text) {
    const next = `${current}${char}`;
    if (current && ctx.measureText(next).width > maxWidth) {
      lines.push(current);
      current = char;
      if (lines.length === maxLines) break;
    } else {
      current = next;
    }
  }

  if (lines.length < maxLines && current) {
    lines.push(current);
  }

  if (lines.length === maxLines && ctx.measureText(lines[lines.length - 1]).width > maxWidth) {
    lines[lines.length - 1] = truncateText(ctx, lines[lines.length - 1], maxWidth);
  }

  if (lines.length === maxLines && text.length > lines.join("").replace(/\.\.\.$/, "").length) {
    lines[lines.length - 1] = truncateText(ctx, `${lines[lines.length - 1]}...`, maxWidth);
  }

  return lines.length ? lines : ["-"];
}

function drawLeafPattern(ctx, width, height) {
  ctx.save();
  ctx.globalAlpha = 0.14;
  ctx.strokeStyle = CANVAS_PALETTE.leaf;
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  const stepX = 220;
  const stepY = 200;
  for (let y = -30; y < height + 30; y += stepY) {
    const offset = (Math.floor(y / stepY) % 2) * (stepX / 2);
    for (let x = -30 + offset; x < width + 30; x += stepX) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate((x + y) % 2 ? -0.18 : 0.22);
      ctx.beginPath();
      ctx.moveTo(0, 12);
      ctx.bezierCurveTo(36, 12, 70, 38, 64, 84);
      ctx.bezierCurveTo(28, 78, 4, 56, 0, 12);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(8, 24);
      ctx.bezierCurveTo(22, 44, 36, 64, 48, 80);
      ctx.stroke();
      ctx.restore();
    }
  }
  ctx.restore();
}

function drawCanvasMascotPill(ctx, x, y, label) {
  ctx.save();
  const w = 138;
  const h = 46;
  drawRoundedPath(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = CANVAS_PALETTE.cream;
  ctx.fill();
  ctx.strokeStyle = "rgba(121, 79, 39, 0.14)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  drawBearFace(ctx, x + 26, y + h / 2, 14);

  ctx.fillStyle = CANVAS_PALETTE.text;
  ctx.font = `900 15px ${CANVAS_FONT}`;
  ctx.textBaseline = "middle";
  ctx.fillText(label, x + 56, y + h / 2 + 1);
  ctx.textBaseline = "alphabetic";
  ctx.restore();
}

function drawBearFace(ctx, cx, cy, r) {
  ctx.save();
  const earOuter = "#8b5a3c";
  const earInner = "#f4a8b8";
  const faceColor = "#a06a3c";
  const snoutColor = "#f4e0c2";
  const eyeIris = "#1a3d6e";
  const inkColor = "#1a1a1a";

  ctx.fillStyle = earOuter;
  ctx.beginPath();
  ctx.arc(cx - r * 0.62, cy - r * 0.62, r * 0.42, 0, Math.PI * 2);
  ctx.arc(cx + r * 0.62, cy - r * 0.62, r * 0.42, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = earInner;
  ctx.beginPath();
  ctx.arc(cx - r * 0.62, cy - r * 0.55, r * 0.22, 0, Math.PI * 2);
  ctx.arc(cx + r * 0.62, cy - r * 0.55, r * 0.22, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = faceColor;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.92, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = snoutColor;
  ctx.beginPath();
  ctx.ellipse(cx, cy + r * 0.22, r * 0.52, r * 0.38, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(cx - r * 0.32, cy - r * 0.12, r * 0.2, 0, Math.PI * 2);
  ctx.arc(cx + r * 0.32, cy - r * 0.12, r * 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = eyeIris;
  ctx.beginPath();
  ctx.arc(cx - r * 0.3, cy - r * 0.08, r * 0.1, 0, Math.PI * 2);
  ctx.arc(cx + r * 0.34, cy - r * 0.08, r * 0.1, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = inkColor;
  ctx.beginPath();
  ctx.ellipse(cx, cy + r * 0.12, r * 0.16, r * 0.13, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = inkColor;
  ctx.lineWidth = Math.max(0.8, r * 0.06);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.16, cy + r * 0.38);
  ctx.quadraticCurveTo(cx, cy + r * 0.5, cx + r * 0.16, cy + r * 0.38);
  ctx.stroke();

  ctx.restore();
}

function truncateText(ctx, value, maxWidth) {
  if (ctx.measureText(value).width <= maxWidth) return value;
  let output = value;
  while (output.length > 1 && ctx.measureText(`${output}...`).width > maxWidth) {
    output = output.slice(0, -1);
  }
  return `${output}...`;
}

function getConfig(input) {
  return {
    vendor: input.vendor?.trim(),
    product: input.product?.trim(),
    feature: input.feature?.trim(),
    cpu: input.cpu?.trim(),
    memory: input.memory?.trim(),
    storage: input.storage?.trim(),
    bandwidth: input.bandwidth?.trim(),
    traffic: input.traffic?.trim(),
    location: input.location?.trim()
  };
}

function setStatus(element, message, type) {
  element.textContent = message;
  element.className = type ? `status-${type}` : "";
}

function toInputDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
