import test from "node:test";
import assert from "node:assert/strict";
import { calculateVpsValue, generateMarkdown } from "../public/calc.js";
import { getChinaDateKey, getRateCacheTtl, normalizeSymbols, secondsUntilChinaMidnight } from "../src/worker.js";

const rates = {
  EUR: 1,
  CNY: 8,
  USD: 2,
  JPY: 160
};

test("calculates half of an annual renewal when half the natural cycle remains", () => {
  const result = calculateVpsValue({
    renewAmount: "100",
    currency: "USD",
    billingPeriod: "annual",
    expiryDate: "2027-01-01",
    tradeDate: "2026-07-02",
    salePrice: ""
  }, rates);

  assert.equal(result.totalDays, 365);
  assert.equal(result.remainingDays, 183);
  assert.equal(Number(result.cnyRenewAmount.toFixed(2)), 400);
  assert.equal(Number(result.remainingValue.toFixed(2)), 200.55);
});

test("manual rate overrides the reference rate when provided", () => {
  const result = calculateVpsValue({
    renewAmount: "100",
    currency: "USD",
    billingPeriod: "annual",
    expiryDate: "2027-01-01",
    tradeDate: "2026-07-02",
    salePrice: "",
    manualRate: "7.10"
  }, rates);

  assert.equal(result.rateSource, "manual");
  assert.equal(Number(result.cnyPerUnit.toFixed(2)), 7.10);
  assert.equal(Number(result.cnyRenewAmount.toFixed(2)), 710);
});

test("manual rate can override CNY", () => {
  const result = calculateVpsValue({
    renewAmount: "120",
    currency: "CNY",
    billingPeriod: "monthly",
    expiryDate: "2027-01-01",
    tradeDate: "2026-12-01",
    salePrice: "",
    manualRate: "99"
  }, rates);

  assert.equal(result.rateSource, "manual");
  assert.equal(result.cnyPerUnit, 99);
  assert.equal(result.cnyRenewAmount, 11880);
});

test("clamps expired services to zero remaining value", () => {
  const result = calculateVpsValue({
    renewAmount: "120",
    currency: "CNY",
    billingPeriod: "monthly",
    expiryDate: "2026-05-01",
    tradeDate: "2026-05-02",
    salePrice: "30"
  }, rates);

  assert.equal(result.remainingDays, 0);
  assert.equal(result.remainingValue, 0);
  assert.equal(result.premium, 30);
  assert.equal(result.premiumRate, null);
});

test("clamps early trade dates to at most the full renewal value", () => {
  const result = calculateVpsValue({
    renewAmount: "99",
    currency: "CNY",
    billingPeriod: "annual",
    expiryDate: "2026-12-31",
    tradeDate: "2025-01-01",
    salePrice: ""
  }, rates);

  assert.equal(result.remainingDays, result.totalDays);
  assert.equal(result.remainingValue, 99);
});

test("calculates premium and premium rate", () => {
  const result = calculateVpsValue({
    renewAmount: "365",
    currency: "CNY",
    billingPeriod: "annual",
    expiryDate: "2027-01-01",
    tradeDate: "2026-07-02",
    salePrice: "250"
  }, rates);

  assert.equal(Number(result.premium.toFixed(2)), 67);
  assert.equal(Number(result.premiumRate.toFixed(4)), 0.3661);
});

test("generates markdown with result and config information", () => {
  const result = calculateVpsValue({
    renewAmount: "100",
    currency: "USD",
    billingPeriod: "annual",
    expiryDate: "2027-01-01",
    tradeDate: "2026-07-02",
    salePrice: "260"
  }, rates);
  const markdown = generateMarkdown(result, {
    vendor: "ExampleHost",
    product: "KVM VPS",
    location: "Tokyo"
  });

  assert.match(markdown, /VPS 剩余价值/);
  assert.match(markdown, /ExampleHost/);
  assert.match(markdown, /Tokyo/);
  assert.match(markdown, /溢价/);
});

test("normalizes fixer symbols and always includes CNY and EUR", () => {
  assert.deepEqual(normalizeSymbols("usd, cny, bad!,jpy"), ["CNY", "EUR", "JPY", "USD"]);
});

test("computes China date key and cache ttl by Asia Shanghai day", () => {
  const date = new Date("2026-05-22T15:59:58.000Z");

  assert.equal(getChinaDateKey(date), "2026-05-22");
  assert.equal(secondsUntilChinaMidnight(date), 2);
});

test("computes a full-day China cache ttl at local midnight", () => {
  const date = new Date("2026-05-21T16:00:00.000Z");

  assert.equal(getChinaDateKey(date), "2026-05-22");
  assert.equal(secondsUntilChinaMidnight(date), 86400);
});

test("shortens cache ttl when the provider rate date is stale for China day", () => {
  const date = new Date("2026-05-22T02:00:00.000Z");

  assert.equal(getChinaDateKey(date), "2026-05-22");
  assert.equal(getRateCacheTtl(date, "2026-05-21"), 1800);
});

test("caches until China midnight when the provider rate date is current", () => {
  const date = new Date("2026-05-22T02:00:00.000Z");

  assert.equal(getRateCacheTtl(date, "2026-05-22"), secondsUntilChinaMidnight(date));
});
