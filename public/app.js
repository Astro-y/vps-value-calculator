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
  initCustomSelects();
  hydrateDefaultDates();
  initDatePickers();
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
      syncCustomSelects();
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

const customSelectState = {
  select: null,
  dropdown: null
};

function initCustomSelects() {
  document.querySelectorAll("select").forEach((select) => {
    const label = select.closest("label");
    if (!label || label.querySelector(".custom-select")) return;

    select.classList.add("native-select");

    const control = document.createElement("button");
    control.type = "button";
    control.className = "custom-select";
    control.setAttribute("aria-haspopup", "listbox");
    control.setAttribute("aria-expanded", "false");
    control.innerHTML = `<span></span><i aria-hidden="true"></i>`;
    select.insertAdjacentElement("afterend", control);

    control.addEventListener("click", () => toggleCustomSelect(select));
    control.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        toggleCustomSelect(select);
      }

      if (event.key === "Escape") {
        closeCustomSelect();
      }
    });
  });

  document.addEventListener("pointerdown", (event) => {
    if (!customSelectState.dropdown || !customSelectState.select) return;
    const control = getCustomSelectControl(customSelectState.select);
    if (customSelectState.dropdown.contains(event.target) || control?.contains(event.target)) return;
    closeCustomSelect();
  });

  window.addEventListener("resize", positionCustomSelect);
  window.addEventListener("scroll", positionCustomSelect, true);
  syncCustomSelects();
}

function toggleCustomSelect(select) {
  if (customSelectState.select === select && customSelectState.dropdown) {
    closeCustomSelect();
    return;
  }

  openCustomSelect(select);
}

function openCustomSelect(select) {
  closeDatePicker();
  closeCustomSelect();

  const control = getCustomSelectControl(select);
  if (!control) return;

  customSelectState.select = select;
  control.classList.add("is-open");
  control.setAttribute("aria-expanded", "true");

  const dropdown = document.createElement("div");
  dropdown.className = "custom-select-dropdown";
  dropdown.setAttribute("role", "listbox");
  dropdown.addEventListener("click", handleCustomSelectClick);
  customSelectState.dropdown = dropdown;
  document.body.appendChild(dropdown);

  renderCustomSelectOptions();
  positionCustomSelect();
}

function closeCustomSelect() {
  if (customSelectState.select) {
    const control = getCustomSelectControl(customSelectState.select);
    control?.classList.remove("is-open");
    control?.setAttribute("aria-expanded", "false");
  }

  if (customSelectState.dropdown) {
    customSelectState.dropdown.remove();
  }

  customSelectState.select = null;
  customSelectState.dropdown = null;
}

function handleCustomSelectClick(event) {
  const option = event.target.closest("button[data-value]");
  if (!option || !customSelectState.select) return;

  customSelectState.select.value = option.dataset.value;
  customSelectState.select.dispatchEvent(new Event("change", { bubbles: true }));
  syncCustomSelects();
  closeCustomSelect();
}

function renderCustomSelectOptions() {
  const { select, dropdown } = customSelectState;
  if (!select || !dropdown) return;

  dropdown.innerHTML = Array.from(select.options)
    .map((option) => {
      const selected = option.value === select.value;
      return `
        <button type="button" class="custom-select-option${selected ? " is-selected" : ""}" data-value="${escapeHtml(option.value)}" role="option" aria-selected="${selected}">
          <span>${escapeHtml(option.textContent)}</span>
        </button>
      `;
    })
    .join("");
}

function syncCustomSelects() {
  document.querySelectorAll("select.native-select").forEach((select) => {
    const control = getCustomSelectControl(select);
    if (!control) return;

    const selected = select.selectedOptions[0] || select.options[0];
    const label = control.querySelector("span");
    if (label) {
      label.textContent = selected?.textContent || "";
    }
  });
}

function positionCustomSelect() {
  const { select, dropdown } = customSelectState;
  if (!select || !dropdown) return;

  const control = getCustomSelectControl(select);
  if (!control) return;

  const rect = control.getBoundingClientRect();
  const gap = 10;
  const margin = 12;
  const width = Math.min(Math.max(rect.width, 220), window.innerWidth - margin * 2);
  let left = rect.left;
  let top = rect.bottom + gap;

  dropdown.style.width = `${width}px`;
  if (left + width > window.innerWidth - margin) {
    left = window.innerWidth - width - margin;
  }

  if (left < margin) {
    left = margin;
  }

  const dropdownHeight = dropdown.offsetHeight;
  if (top + dropdownHeight > window.innerHeight - margin && rect.top > dropdownHeight + gap + margin) {
    top = rect.top - dropdownHeight - gap;
  }

  dropdown.style.left = `${left}px`;
  dropdown.style.top = `${top}px`;
}

function getCustomSelectControl(select) {
  return select.nextElementSibling?.classList.contains("custom-select")
    ? select.nextElementSibling
    : null;
}

const datePickerState = {
  input: null,
  popover: null,
  viewDate: null
};

function initDatePickers() {
  document.querySelectorAll('input[type="date"]').forEach((input) => {
    input.autocomplete = "off";
    input.min = "1000-01-01";
    input.max = "9999-12-31";
    if (isFourDigitDateValue(input.value)) {
      input.dataset.lastValidDate = input.value;
    }
    input.setAttribute("aria-haspopup", "dialog");

    input.addEventListener("input", () => enforceFourDigitDate(input));
    input.addEventListener("change", () => enforceFourDigitDate(input));
    input.addEventListener("pointerdown", (event) => {
      if (!isDateIconPointerEvent(input, event)) return;
      event.preventDefault();
      input.focus();
      openDatePicker(input);
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        openDatePicker(input);
      }

      if (event.key === "Escape") {
        closeDatePicker();
      }
    });
  });

  document.addEventListener("pointerdown", (event) => {
    if (!datePickerState.popover || !datePickerState.input) return;
    if (datePickerState.popover.contains(event.target) || datePickerState.input.contains(event.target)) return;
    closeDatePicker();
  });

  window.addEventListener("resize", positionDatePicker);
  window.addEventListener("scroll", positionDatePicker, true);
}

function isDateIconPointerEvent(input, event) {
  const label = input.closest("label");
  const rect = (label || input).getBoundingClientRect();
  return event.clientX >= rect.right - 58 && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
}

function openDatePicker(input) {
  if (datePickerState.input === input && datePickerState.popover) {
    positionDatePicker();
    return;
  }

  closeCustomSelect();
  closeDatePicker();

  const selectedDate = parseInputDate(input.value) || new Date();
  datePickerState.input = input;
  datePickerState.viewDate = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1);
  input.classList.add("is-date-picker-open");

  const popover = document.createElement("div");
  popover.className = "date-picker-popover";
  popover.setAttribute("role", "dialog");
  popover.setAttribute("aria-modal", "false");
  popover.addEventListener("click", handleDatePickerClick);
  datePickerState.popover = popover;
  document.body.appendChild(popover);

  renderDatePicker();
  positionDatePicker();
}

function closeDatePicker() {
  if (datePickerState.input) {
    datePickerState.input.classList.remove("is-date-picker-open");
  }

  if (datePickerState.popover) {
    datePickerState.popover.remove();
  }

  datePickerState.input = null;
  datePickerState.popover = null;
  datePickerState.viewDate = null;
}

function handleDatePickerClick(event) {
  const button = event.target.closest("button");
  if (!button) return;

  const action = button.dataset.action;
  if (action === "prev") {
    datePickerState.viewDate.setMonth(datePickerState.viewDate.getMonth() - 1);
    renderDatePicker();
    positionDatePicker();
    return;
  }

  if (action === "next") {
    datePickerState.viewDate.setMonth(datePickerState.viewDate.getMonth() + 1);
    renderDatePicker();
    positionDatePicker();
    return;
  }

  if (action === "today") {
    selectDateValue(toInputDate(new Date()));
    return;
  }

  if (button.dataset.date) {
    selectDateValue(button.dataset.date);
  }
}

function selectDateValue(value) {
  if (!datePickerState.input) return;
  datePickerState.input.value = value;
  datePickerState.input.dataset.lastValidDate = value;
  datePickerState.input.dispatchEvent(new Event("input", { bubbles: true }));
  datePickerState.input.dispatchEvent(new Event("change", { bubbles: true }));
  closeDatePicker();
}

function enforceFourDigitDate(input) {
  if (!input.value) return;

  if (isFourDigitDateValue(input.value)) {
    input.dataset.lastValidDate = input.value;
    return;
  }

  input.value = input.dataset.lastValidDate || "";
}

function isFourDigitDateValue(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || ""));
}

function renderDatePicker() {
  const { input, popover, viewDate } = datePickerState;
  if (!input || !popover || !viewDate) return;

  const selectedValue = input.value;
  const todayValue = toInputDate(new Date());
  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const previousMonthDays = new Date(year, month, 0).getDate();
  const weekdayLabels = ["S", "M", "T", "W", "T", "F", "S"];

  const dayButtons = [];
  for (let cell = 0; cell < 42; cell += 1) {
    const offset = cell - firstDay + 1;
    const date = new Date(year, month, offset);
    const dateValue = toInputDate(date);
    const isOutside = offset < 1 || offset > daysInMonth;
    const displayDay = isOutside
      ? offset < 1
        ? previousMonthDays + offset
        : offset - daysInMonth
      : offset;
    const classes = [
      "date-picker-day",
      isOutside ? "is-outside" : "",
      dateValue === selectedValue ? "is-selected" : "",
      dateValue === todayValue ? "is-today" : ""
    ].filter(Boolean).join(" ");

    dayButtons.push(`<button type="button" class="${classes}" data-date="${dateValue}" aria-label="${dateValue}">${displayDay}</button>`);
  }

  popover.innerHTML = `
    <div class="date-picker-header">
      <button type="button" class="date-picker-nav" data-action="prev" aria-label="Previous month">&lt;</button>
      <strong>${year}.${String(month + 1).padStart(2, "0")}</strong>
      <button type="button" class="date-picker-nav" data-action="next" aria-label="Next month">&gt;</button>
    </div>
    <div class="date-picker-weekdays">
      ${weekdayLabels.map((label) => `<span>${label}</span>`).join("")}
    </div>
    <div class="date-picker-grid">
      ${dayButtons.join("")}
    </div>
    <div class="date-picker-footer">
      <button type="button" data-action="today">Today</button>
    </div>
  `;
}

function positionDatePicker() {
  const { input, popover } = datePickerState;
  if (!input || !popover) return;

  const rect = input.getBoundingClientRect();
  const gap = 10;
  const margin = 12;
  const popoverWidth = Math.min(326, window.innerWidth - margin * 2);
  let left = rect.left;
  let top = rect.bottom + gap;

  popover.style.width = `${popoverWidth}px`;
  if (left + popoverWidth > window.innerWidth - margin) {
    left = window.innerWidth - popoverWidth - margin;
  }

  if (left < margin) {
    left = margin;
  }

  const popoverHeight = popover.offsetHeight;
  if (top + popoverHeight > window.innerHeight - margin && rect.top > popoverHeight + gap + margin) {
    top = rect.top - popoverHeight - gap;
  }

  popover.style.left = `${left}px`;
  popover.style.top = `${top}px`;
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

  const baseDetails = [
    ["交易日期", result.tradeDate],
    ["到期日期", result.expiryDate],
    ["付款周期", result.billingPeriodLabel],
    ["续费价格", `${result.currency} ${result.renewAmount.toFixed(2)}`]
  ];

  const configDetails = [
    ["商家", config.vendor],
    ["机房", config.location],
    ["CPU", config.cpu],
    ["内存", config.memory],
    ["存储", config.storage],
    ["带宽", config.bandwidth],
    ["流量", config.traffic]
  ].filter(([, value]) => value);

  const hasSalePrice = result.salePrice != null && Number.isFinite(result.salePrice);
  const hasConfigDetails = configDetails.length > 0;
  const baseLayout = layoutInfoGrid(baseDetails, contentMaxWidth);
  const configLayout = hasConfigDetails ? layoutInfoGrid(configDetails, contentMaxWidth) : { items: [], height: 0 };
  const headerHeight = 56;
  const headerGap = 28;
  const headlineHeight = hasSalePrice ? 200 : 170;
  const metricsHeight = 180;
  const detailsSection = 30 + 54 + baseLayout.height + (hasConfigDetails ? 34 + 54 + configLayout.height : 0);
  const cardBottomPad = hasConfigDetails ? 50 : 44;
  const cardInnerHeight = 28 + headerHeight + headerGap + headlineHeight + metricsHeight + detailsSection + cardBottomPad;
  const height = Math.max(hasConfigDetails ? 760 : 680, cardInnerHeight + cardPad * 2);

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

  const dividerY = metricsY + 178;
  drawTriangleDivider(ctx, contentX, dividerY, contentMaxWidth);
  drawSectionTitle(ctx, contentX, dividerY + 38, "基本信息");
  drawInfoGrid(ctx, baseLayout.items, contentX, dividerY + 62, contentMaxWidth);

  if (hasConfigDetails) {
    const configY = dividerY + 62 + baseLayout.height + 34;
    drawTriangleDivider(ctx, contentX, configY, contentMaxWidth);
    drawSectionTitle(ctx, contentX, configY + 38, "配置信息");
    drawInfoGrid(ctx, configLayout.items, contentX, configY + 62, contentMaxWidth);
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

function drawInfoGrid(ctx, items, x, y, totalWidth) {
  ctx.save();
  items.forEach((item) => {
    drawInfoTile(ctx, x + item.x, y + item.y, item.width, item.height, item.label, item.lines);
  });
  ctx.restore();
}

function drawInfoTile(ctx, x, y, w, h, label, lines) {
  ctx.save();
  drawRoundedPath(ctx, x, y, w, h, 18);
  ctx.fillStyle = "#fffaf0";
  ctx.fill();
  ctx.strokeStyle = "rgba(121, 79, 39, 0.12)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = CANVAS_PALETTE.accent;
  ctx.beginPath();
  ctx.arc(x + 18, y + 22, 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = CANVAS_PALETTE.textSoft;
  ctx.font = `800 14px ${CANVAS_FONT}`;
  ctx.fillText(label, x + 32, y + 27);

  ctx.fillStyle = CANVAS_PALETTE.text;
  ctx.font = `900 20px ${CANVAS_FONT}`;
  lines.forEach((line, index) => {
    ctx.fillText(line, x + 18, y + 58 + index * 24);
  });
  ctx.restore();
}

function layoutInfoGrid(rows, totalWidth) {
  const scratch = document.createElement("canvas").getContext("2d");
  scratch.font = `900 20px ${CANVAS_FONT}`;
  const gap = 14;
  const columns = 2;
  const colWidth = (totalWidth - gap) / columns;
  const rowGap = 14;
  const items = rows.map(([label, value], index) => {
    const lines = measureWrappedLines(scratch, String(value || "-"), colWidth - 36, 2);
    const height = Math.max(78, 54 + lines.length * 24);
    return {
      label,
      lines,
      width: colWidth,
      height,
      col: index % columns,
      row: Math.floor(index / columns)
    };
  });

  const rowHeights = [];
  items.forEach((item) => {
    rowHeights[item.row] = Math.max(rowHeights[item.row] || 0, item.height);
  });

  const rowOffsets = [];
  rowHeights.reduce((offset, height, index) => {
    rowOffsets[index] = offset;
    return offset + height + rowGap;
  }, 0);

  items.forEach((item) => {
    item.x = item.col * (colWidth + gap);
    item.y = rowOffsets[item.row];
    item.height = rowHeights[item.row];
  });

  const height = rowHeights.reduce((sum, rowHeight) => sum + rowHeight, 0) + Math.max(0, rowHeights.length - 1) * rowGap;
  return { items, height };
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

  drawBearFace(ctx, x + 26, y + h / 2 + 1, 15);

  ctx.fillStyle = CANVAS_PALETTE.text;
  ctx.font = `900 15px ${CANVAS_FONT}`;
  ctx.textBaseline = "middle";
  ctx.fillText(label, x + 56, y + h / 2 + 1);
  ctx.textBaseline = "alphabetic";
  ctx.restore();
}

function drawBearFace(ctx, cx, cy, r) {
  ctx.save();
  const earOuter = "#7b5237";
  const earInner = "#f3a9a3";
  const faceTop = "#b8794c";
  const faceBottom = "#925f3d";
  const snoutColor = "#f6dfbf";
  const cheekColor = "#ee9f9a";
  const eyeIris = "#194f7c";
  const inkColor = "#2f2119";
  const outline = "#6c452d";

  ctx.shadowColor = "rgba(121, 79, 39, 0.16)";
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 1.5;

  ctx.fillStyle = outline;
  ctx.beginPath();
  ctx.arc(cx - r * 0.64, cy - r * 0.63, r * 0.47, 0, Math.PI * 2);
  ctx.arc(cx + r * 0.64, cy - r * 0.63, r * 0.47, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = earOuter;
  ctx.beginPath();
  ctx.arc(cx - r * 0.64, cy - r * 0.63, r * 0.39, 0, Math.PI * 2);
  ctx.arc(cx + r * 0.64, cy - r * 0.63, r * 0.39, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = earInner;
  ctx.beginPath();
  ctx.arc(cx - r * 0.64, cy - r * 0.61, r * 0.18, 0, Math.PI * 2);
  ctx.arc(cx + r * 0.64, cy - r * 0.61, r * 0.18, 0, Math.PI * 2);
  ctx.fill();

  const faceGradient = ctx.createLinearGradient(cx, cy - r, cx, cy + r);
  faceGradient.addColorStop(0, faceTop);
  faceGradient.addColorStop(1, faceBottom);
  ctx.fillStyle = outline;
  ctx.beginPath();
  ctx.ellipse(cx, cy, r * 0.98, r * 0.94, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = faceGradient;
  ctx.beginPath();
  ctx.ellipse(cx, cy, r * 0.86, r * 0.82, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = snoutColor;
  ctx.beginPath();
  ctx.ellipse(cx, cy + r * 0.26, r * 0.5, r * 0.34, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalAlpha = 0.72;
  ctx.fillStyle = cheekColor;
  ctx.beginPath();
  ctx.ellipse(cx - r * 0.55, cy + r * 0.2, r * 0.18, r * 0.12, -0.18, 0, Math.PI * 2);
  ctx.ellipse(cx + r * 0.55, cy + r * 0.2, r * 0.18, r * 0.12, 0.18, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(cx - r * 0.31, cy - r * 0.14, r * 0.2, 0, Math.PI * 2);
  ctx.arc(cx + r * 0.31, cy - r * 0.14, r * 0.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = eyeIris;
  ctx.beginPath();
  ctx.arc(cx - r * 0.29, cy - r * 0.1, r * 0.105, 0, Math.PI * 2);
  ctx.arc(cx + r * 0.33, cy - r * 0.1, r * 0.105, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(cx - r * 0.33, cy - r * 0.15, r * 0.035, 0, Math.PI * 2);
  ctx.arc(cx + r * 0.29, cy - r * 0.15, r * 0.035, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = inkColor;
  ctx.beginPath();
  ctx.ellipse(cx, cy + r * 0.12, r * 0.15, r * 0.11, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = inkColor;
  ctx.lineWidth = Math.max(0.9, r * 0.065);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx, cy + r * 0.23);
  ctx.lineTo(cx, cy + r * 0.31);
  ctx.moveTo(cx - r * 0.18, cy + r * 0.36);
  ctx.quadraticCurveTo(cx, cy + r * 0.49, cx + r * 0.18, cy + r * 0.36);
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

function parseInputDate(value) {
  const [year, month, day] = String(value || "").split("-").map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
