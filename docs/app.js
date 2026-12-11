import { annualCurrencies, collectYear, InvoicePageError, numericAmount, periodsForYear, summarizeYear, yearOptions } from './annual.js';

const api = document.querySelector('meta[name="invoice-api"]').content;
const connectForm = document.querySelector('#connect');
const keyInput = document.querySelector('#key');
const toggle = document.querySelector('#toggle');
const queryPanel = document.querySelector('#query');
const periodInput = document.querySelector('#period');
const results = document.querySelector('#results');
const invoices = document.querySelector('#invoices');
const status = document.querySelector('#status');
const pagination = document.querySelector('#pagination');
const previous = document.querySelector('#previous');
const next = document.querySelector('#next');
const yearSelect = document.querySelector('#year');
const currencySelect = document.querySelector('#annual-currency');
const annualSort = document.querySelector('#annual-sort');
const annualResults = document.querySelector('#annual-results');
const annualCategories = document.querySelector('#annual-categories');
const annualTop = document.querySelector('#annual-top');
const cancelYear = document.querySelector('#cancel-year');
const requestButtons = [
  document.querySelector('#connect-button'),
  document.querySelector('#search'),
  document.querySelector('#current'),
  document.querySelector('#search-year'),
];

let key = '';
let activeRequest = null;
let lastPage = null;
let annualData = null;

const percentage = new Intl.NumberFormat('zh-TW', { style: 'percent', maximumFractionDigits: 1 });

for (const year of yearOptions()) yearSelect.add(new Option(`民國 ${year} 年（${year + 1911}）`, year));

class QueryError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

function showStatus(message = '', error = false) {
  status.hidden = !message;
  status.toggleAttribute('data-error', error);
  status.textContent = message;
}

function setBusy(busy) {
  for (const button of requestButtons) button.disabled = busy;
  previous.disabled = busy || !lastPage || lastPage.paging.page <= 1;
  next.disabled = busy || !lastPage || lastPage.paging.page >= lastPage.paging.pages;
  keyInput.readOnly = busy;
  yearSelect.disabled = busy;
  results.setAttribute('aria-busy', String(busy));
  annualResults.setAttribute('aria-busy', String(busy));
}

function clearConnection() {
  activeRequest?.abort();
  activeRequest = null;
  key = '';
  lastPage = null;
  annualData = null;
  keyInput.value = '';
  keyInput.type = 'password';
  toggle.textContent = '顯示';
  invoices.replaceChildren();
  annualCategories.replaceChildren();
  annualTop.replaceChildren();
  currencySelect.replaceChildren();
  queryPanel.hidden = true;
  results.hidden = true;
  annualResults.hidden = true;
  cancelYear.hidden = true;
  connectForm.hidden = false;
  showStatus();
  setBusy(false);
  keyInput.focus();
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function money(value, currency) {
  const amount = numericAmount(value);
  if (amount === null) return String(value ?? '').trim() || '—';
  return new Intl.NumberFormat('zh-TW', {
    style: 'currency', currency: /^[A-Z]{3}$/.test(currency) ? currency : 'TWD',
  }).format(amount);
}

function invoiceCard(row, categoryTotal = null) {
  const card = element('li', 'invoice');
  const hasItems = row.items.length > 0;
  const summary = element(hasItems ? 'summary' : 'div', 'invoice-summary');
  const identity = element('div', 'invoice-identity');
  identity.append(
    element('span', 'seller', row.seller || '店家未提供名稱'),
    element('span', 'invoice-meta', [row.date?.slice(0, 10), row.number].filter(Boolean).join(' · ')),
  );
  if (Number(row.prize) > 0) identity.append(element('span', 'prize', `中獎 ${money(row.prize, 'TWD')}`));
  const totals = element('div', 'invoice-totals');
  totals.append(element('span', 'invoice-amount', money(row.price, row.currency)));
  const amount = numericAmount(row.price);
  if (categoryTotal > 0 && amount !== null) {
    totals.append(element('span', 'invoice-meta invoice-share', `占分類 ${percentage.format(amount / categoryTotal)}`));
  }
  summary.append(identity, totals);
  if (!hasItems) {
    card.append(summary);
    return card;
  }

  const details = document.createElement('details');
  const action = element('span', 'invoice-action', '看品項');
  totals.append(action);
  details.addEventListener('toggle', () => { action.textContent = details.open ? '收合品項' : '看品項'; });
  const items = element('ul', 'items');
  for (const item of row.items) {
    const line = element('li', 'item');
    const name = element('span', 'item-name', item.name || '未命名品項');
    const price = item.quantity && item.unitPrice
      ? `${item.quantity} × ${money(item.unitPrice, row.currency)}`
      : money(item.total || item.unitPrice, row.currency);
    line.append(name, element('small', 'item-total', price));
    items.append(line);
  }
  details.append(summary, items);
  card.append(details);
  return card;
}

function render(result) {
  lastPage = result;
  connectForm.hidden = true;
  queryPanel.hidden = false;
  results.hidden = false;
  annualResults.hidden = true;
  keyInput.value = '';
  periodInput.value = result.period;
  const year = Number(result.period.slice(0, 3)) + 1911;
  const month = Number(result.period.slice(3));
  document.querySelector('#result-heading').textContent = `${year} 年 ${month - 1}–${month} 月發票`;
  document.querySelector('#result-count').textContent = `共 ${result.paging.count} 張`;
  invoices.replaceChildren(...result.invoices.map(row => invoiceCard(row)));
  document.querySelector('#empty').hidden = result.invoices.length > 0;
  pagination.hidden = result.paging.pages <= 1;
  document.querySelector('#page-info').textContent = `第 ${result.paging.page} / ${result.paging.pages} 頁`;
}

function categoryCard(group, currency, expanded) {
  const details = element('details', 'category');
  details.dataset.category = group.label;
  const summary = element('summary', 'category-summary');
  const label = element('div', 'category-label');
  label.append(element('span', 'category-name', group.label),
    element('span', 'category-meta', `${group.invoices.length} 張發票`));
  const totals = element('div', 'invoice-totals');
  const share = group.share === null ? '—' : percentage.format(group.share);
  totals.append(element('span', 'invoice-amount', money(group.total, currency)),
    element('span', 'invoice-meta invoice-share', `占全年 ${share}`));
  const action = element('span', 'invoice-action');
  totals.append(action);
  summary.append(label, totals);
  if (group.share !== null && group.share >= 0 && group.share <= 1) {
    const bar = element('progress', 'category-bar');
    bar.max = 1;
    bar.value = group.share;
    bar.setAttribute('aria-hidden', 'true');
    summary.append(bar);
  }
  const list = element('ul', 'invoices');
  function update() {
    action.textContent = details.open ? '收合發票' : '展開發票';
    if (details.open && !list.childElementCount) {
      const fragment = document.createDocumentFragment();
      for (const row of group.invoices) fragment.append(invoiceCard(row, group.total));
      list.append(fragment);
    }
  }
  details.append(summary, list);
  details.open = expanded;
  update();
  details.addEventListener('toggle', update);
  return details;
}

function renderAnnualSummary() {
  const currency = currencySelect.value;
  const summary = summarizeYear(annualData.invoices, currency, annualSort.value);
  const expanded = new Set(Array.from(annualCategories.querySelectorAll('details[open]'), node => node.dataset.category));
  document.querySelector('#annual-heading').textContent = `${annualData.year + 1911} 年消費`;
  document.querySelector('#annual-count').textContent = `共 ${summary.count} 張發票`;
  document.querySelector('#annual-total').textContent = money(summary.total, currency);
  document.querySelector('#annual-overview').hidden = summary.count === 0;
  document.querySelector('#annual-breakdown').hidden = summary.count === 0;
  document.querySelector('#annual-empty').hidden = summary.count > 0;
  const missing = document.querySelector('#annual-missing');
  missing.hidden = summary.missingAmounts === 0;
  missing.textContent = `${summary.missingAmounts} 張發票的金額缺漏，未計入總額。`;
  annualCategories.replaceChildren(...summary.groups.map(group => categoryCard(group, currency, expanded.has(group.label))));
  annualTop.replaceChildren(...summary.top.map(item => {
    const line = document.createElement('li');
    line.append(element('span', 'ranking-name', item.name),
      element('span', 'ranking-count', `${item.count} 張發票`));
    return line;
  }));
  document.querySelector('#annual-top-empty').hidden = summary.top.length > 0;
}

function renderAnnual(year, rows) {
  annualData = { year, invoices: rows };
  const currencies = annualCurrencies(rows);
  currencySelect.replaceChildren(...currencies.map(currency => new Option(currency, currency)));
  document.querySelector('#currency-control').hidden = currencies.length <= 1;
  annualSort.value = 'desc';
  annualCategories.replaceChildren();
  lastPage = null;
  results.hidden = true;
  annualResults.hidden = false;
  renderAnnualSummary();
}

async function requestPage(period, page, signal) {
  const url = new URL(api, location.href);
  if (period !== null) url.searchParams.set('period', period);
  url.searchParams.set('page', page);
  const response = await fetch(url, {
    method: 'POST', headers: { Authorization: `Bearer ${key}` },
    credentials: 'omit', cache: 'no-store', signal,
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new QueryError(body.error || '查詢失敗，請稍後重試。', response.status);
  signal.throwIfAborted();
  return body;
}

function waitToRetry(signal) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, 3000);
    signal.addEventListener('abort', abort, { once: true });
  });
}

async function runQuery(query, { annual = false } = {}) {
  if (activeRequest || !key) return;
  const controller = new AbortController();
  activeRequest = controller;
  setBusy(true);
  cancelYear.hidden = !annual;

  try {
    await query(controller.signal);
    showStatus();
  } catch (error) {
    if (activeRequest !== controller) return;
    if (controller.signal.aborted) {
      showStatus('已取消年度查詢。');
      return;
    }
    if (error.status === 401) clearConnection();
    const message = error instanceof QueryError || error instanceof InvoicePageError
      ? error.message : '目前無法連到查詢服務，請稍後重試。';
    showStatus(message, true);
  } finally {
    if (activeRequest === controller) {
      activeRequest = null;
      cancelYear.hidden = true;
      setBusy(false);
    }
  }
}

function load(period = null, page = 1) {
  return runQuery(async signal => {
    showStatus('查詢中…');
    render(await requestPage(period, page, signal));
  });
}

toggle.addEventListener('click', () => {
  const show = keyInput.type === 'password';
  keyInput.type = show ? 'text' : 'password';
  toggle.textContent = show ? '隱藏' : '顯示';
});

connectForm.addEventListener('submit', event => {
  event.preventDefault();
  const candidate = keyInput.value.trim();
  if (!/^inv_[A-Za-z0-9._~+/-]+=*$/.test(candidate)) {
    showStatus('請貼上完整的 inv_ 金鑰。', true);
    keyInput.focus();
    return;
  }
  key = candidate;
  load();
});

document.querySelector('#period-form').addEventListener('submit', event => {
  event.preventDefault();
  const period = periodInput.value.trim();
  if (!/^\d{3}(02|04|06|08|10|12)$/.test(period)) {
    showStatus('請輸入五碼期別，月份必須是偶數，例如 11512。', true);
    periodInput.focus();
    return;
  }
  load(period);
});

document.querySelector('#current').addEventListener('click', () => load());
document.querySelector('#disconnect').addEventListener('click', clearConnection);
previous.addEventListener('click', () => load(lastPage.period, lastPage.paging.page - 1));
next.addEventListener('click', () => load(lastPage.period, lastPage.paging.page + 1));

document.querySelector('#year-form').addEventListener('submit', event => {
  event.preventDefault();
  const year = Number(yearSelect.value);
  const periods = periodsForYear(year);
  if (!periods.length) return;

  runQuery(async signal => {
    const rows = await collectYear(periods, async (period, page) => {
      const stage = `${periods.indexOf(period) + 1} / ${periods.length} 期 · ${period} 第 ${page} 頁`;
      showStatus(`查詢中 ${stage}`);
      try {
        return await requestPage(period, page, signal);
      } catch (error) {
        if (error.status !== 429) throw error;
        showStatus(`查詢稍候重試 · ${stage}`);
        await waitToRetry(signal);
        return requestPage(period, page, signal);
      }
    });
    signal.throwIfAborted();
    renderAnnual(year, rows);
  }, { annual: true });
});

cancelYear.addEventListener('click', () => activeRequest?.abort());
currencySelect.addEventListener('change', renderAnnualSummary);
annualSort.addEventListener('change', renderAnnualSummary);
