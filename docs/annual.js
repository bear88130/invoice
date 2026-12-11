export const earliestYear = 113;
export class InvoicePageError extends Error {}

const taipeiCalendar = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Taipei', year: 'numeric', month: 'numeric',
});
const categoryLabels = new Map([
  ['restaurant', '餐飲'],
  ['grocery', '食品雜貨'],
  ['entertainment', '娛樂'],
  ['home', '居家'],
  ['transport', '交通'],
  ['transportation', '交通'],
  ['shopping', '購物'],
  ['other', '其他'],
  ['unknown', '未分類'],
]);

function taipeiDate(now) {
  const fields = Object.fromEntries(taipeiCalendar.formatToParts(now).map(part => [part.type, part.value]));
  return { year: Number(fields.year) - 1911, month: Number(fields.month) };
}

export function yearOptions(now = new Date()) {
  const { year } = taipeiDate(now);
  return Array.from({ length: Math.max(0, year - earliestYear + 1) }, (_, offset) => year - offset);
}

export function periodsForYear(year, now = new Date()) {
  const today = taipeiDate(now);
  if (!Number.isInteger(year) || year < earliestYear || year > today.year) return [];
  const count = year === today.year ? Math.ceil(today.month / 2) : 6;
  return Array.from({ length: count }, (_, index) => `${year}${String((index + 1) * 2).padStart(2, '0')}`);
}

export async function collectYear(periods, requestPage) {
  const invoices = [];
  for (const period of periods) {
    let pages = 1;
    const seen = new Set();
    for (let page = 1; page <= pages; page++) {
      const result = await requestPage(period, page);
      const paging = result.paging;
      if (result.period !== period || !Array.isArray(result.invoices) ||
          !Number.isSafeInteger(paging?.pages) || paging.pages < 0 ||
          (paging.pages > 0 && (paging.page !== page || paging.pages < page)) ||
          (paging.pages === 0 && (result.invoices.length > 0 || page > 1))) {
        throw new InvoicePageError(`${period} 第 ${page} 頁的資料不完整，請重新查詢。`);
      }

      for (const invoice of result.invoices) {
        if (invoice.number) {
          const identity = JSON.stringify([invoice.number, invoice.date]);
          if (seen.has(identity)) continue;
          seen.add(identity);
        }
        invoices.push(invoice);
      }
      pages = paging.pages;
    }
  }
  return invoices;
}

export function numericAmount(value) {
  const text = String(value ?? '').trim().replaceAll(',', '');
  const amount = Number(text);
  return text && Number.isFinite(amount) ? amount : null;
}

export function annualCurrencies(invoices) {
  return Array.from(new Set(invoices.map(invoice => invoice.currency)))
    .sort((a, b) => Number(b === 'TWD') - Number(a === 'TWD') || a.localeCompare(b));
}

function amountOrder(left, right, direction) {
  if (left === null) return right === null ? 0 : 1;
  if (right === null) return -1;
  return direction * (left - right);
}

export function summarizeYear(invoices, currency, sort) {
  const direction = sort === 'asc' ? 1 : -1;
  const categories = new Map();
  const purchases = new Map();
  let total = 0;
  let missingAmounts = 0;
  let count = 0;

  for (const invoice of invoices) {
    if (invoice.currency !== currency) continue;
    count++;
    const rawCategory = invoice.category?.trim() || 'unknown';
    const category = categoryLabels.get(rawCategory.toLowerCase()) ?? rawCategory;
    if (!categories.has(category)) categories.set(category, { label: category, total: 0, invoices: [] });
    const group = categories.get(category);
    const amount = numericAmount(invoice.price);
    if (amount === null) missingAmounts++;
    group.total += amount ?? 0;
    total += amount ?? 0;
    group.invoices.push(invoice);

    const itemsOnInvoice = new Map();
    for (const item of invoice.items) {
      const name = item.name?.trim().replace(/\s+/gu, ' ');
      if (name) itemsOnInvoice.set(name.normalize('NFKC').toLocaleLowerCase('zh-TW'), name);
    }
    for (const [key, name] of itemsOnInvoice) {
      if (!purchases.has(key)) purchases.set(key, { name, count: 0 });
      purchases.get(key).count++;
    }
  }

  const groups = Array.from(categories.values()).sort((a, b) =>
    amountOrder(a.total, b.total, direction) || a.label.localeCompare(b.label, 'zh-TW'));
  for (const group of groups) {
    group.share = total > 0 ? group.total / total : null;
    group.invoices.sort((a, b) => amountOrder(numericAmount(a.price), numericAmount(b.price), direction));
  }

  const top = Array.from(purchases.values())
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-TW'))
    .slice(0, 3);
  return { groups, top, total, count, missingAmounts };
}
