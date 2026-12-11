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
const requestButtons = [
  document.querySelector('#connect-button'),
  document.querySelector('#search'),
  document.querySelector('#current'),
];

let key = '';
let activeRequest = null;
let lastPage = null;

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
  results.setAttribute('aria-busy', String(busy));
}

function clearConnection() {
  activeRequest?.abort();
  activeRequest = null;
  key = '';
  lastPage = null;
  keyInput.value = '';
  keyInput.type = 'password';
  toggle.textContent = '顯示';
  invoices.replaceChildren();
  queryPanel.hidden = true;
  results.hidden = true;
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
  if (value === null || value === undefined || String(value).trim() === '') return '—';
  const amount = Number(String(value).replaceAll(',', ''));
  if (!Number.isFinite(amount)) return String(value);
  return new Intl.NumberFormat('zh-TW', {
    style: 'currency', currency: /^[A-Z]{3}$/.test(currency) ? currency : 'TWD',
  }).format(amount);
}

function invoiceCard(row) {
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
  keyInput.value = '';
  periodInput.value = result.period;
  const year = Number(result.period.slice(0, 3)) + 1911;
  const month = Number(result.period.slice(3));
  document.querySelector('#result-heading').textContent = `${year} 年 ${month - 1}–${month} 月發票`;
  document.querySelector('#result-count').textContent = `共 ${result.paging.count} 張`;
  invoices.replaceChildren(...result.invoices.map(invoiceCard));
  document.querySelector('#empty').hidden = result.invoices.length > 0;
  pagination.hidden = result.paging.pages <= 1;
  document.querySelector('#page-info').textContent = `第 ${result.paging.page} / ${result.paging.pages} 頁`;
}

async function load(period = null, page = 1) {
  if (activeRequest || !key) return;
  const controller = new AbortController();
  activeRequest = controller;
  setBusy(true);
  showStatus('查詢中…');

  try {
    const url = new URL(api, location.href);
    if (period !== null) url.searchParams.set('period', period);
    url.searchParams.set('page', page);
    const response = await fetch(url, {
      method: 'POST', headers: { Authorization: `Bearer ${key}` },
      credentials: 'omit', cache: 'no-store', signal: controller.signal,
    });
    const body = await response.json();
    if (controller.signal.aborted) return;
    if (!response.ok) {
      if (response.status === 401) clearConnection();
      showStatus(body.error || '查詢失敗，請稍後重試。', true);
      return;
    }
    render(body);
    showStatus();
  } catch (error) {
    if (error.name !== 'AbortError') showStatus('目前無法連到查詢服務，請稍後重試。', true);
  } finally {
    if (activeRequest === controller) {
      activeRequest = null;
      setBusy(false);
    }
  }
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
