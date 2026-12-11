import { SdkHttpError, UnauthorizedError } from '@modelcontextprotocol/client';
import { connectInvoiceMcp, isInvoicePeriod } from './invoice-client.js';

const pagesOrigin = 'https://bear88130.github.io';
const queryPath = '/api/invoices';

function invoiceRow(invoice) {
  return {
    number: invoice.invoice_number,
    date: invoice.invoice_datetime,
    seller: invoice.seller?.name || invoice.seller?.parent_name || '',
    category: typeof invoice.seller?.category === 'string' ? invoice.seller.category.trim() : '',
    price: invoice.price,
    currency: invoice.currency || 'TWD',
    prize: invoice.winning_amount,
    items: (invoice.items ?? []).map(item => ({
      name: item.name,
      quantity: item.quantity,
      unitPrice: item.unit_price,
      total: item.total_price,
    })),
  };
}

export function createInvoiceApi({ origin = pagesOrigin, connect = connectInvoiceMcp } = {}) {
  return {
    async fetch(request) {
      const url = new URL(request.url);
      const headers = new Headers({
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Vary': 'Origin',
      });
      const reply = (status, body) => Response.json(body, { status, headers });
      const reject = (status, error) => reply(status, { error });

      if (url.pathname === '/' && request.method === 'GET') {
        return reply(200, { service: 'invos-invoice-read', status: 'ok' });
      }
      if (url.pathname !== queryPath) return reject(404, '找不到這個查詢端點。');

      if (request.headers.get('Origin') !== origin) {
        return reject(403, '請從發票查詢網站使用此服務。');
      }
      headers.set('Access-Control-Allow-Origin', origin);
      if (request.method === 'OPTIONS') {
        headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
        headers.set('Access-Control-Allow-Headers', 'Authorization');
        headers.set('Access-Control-Max-Age', '300');
        return new Response(null, { status: 204, headers });
      }
      if (request.method !== 'POST') return reject(405, '此端點只接受查詢請求。');

      const auth = request.headers.get('Authorization') ?? '';
      const token = auth.length <= 1024 ? /^Bearer (inv_[A-Za-z0-9._~+/-]+=*)$/i.exec(auth)?.[1] : undefined;
      if (!token?.startsWith('inv_')) return reject(400, '請貼上完整的 inv_ 金鑰。');

      const period = url.searchParams.get('period');
      const page = Number(url.searchParams.get('page') ?? '1');
      if ((period !== null && !isInvoicePeriod(period)) || !Number.isSafeInteger(page) || page < 1) {
        return reject(400, '請輸入有效的發票期別和頁碼。');
      }

      let invoice;
      try {
        invoice = await connect(token);
        const selectedPeriod = period ?? await invoice.currentPeriod();
        const result = await invoice.listInvoices(selectedPeriod, page);
        if (!Array.isArray(result.invoices) || !result.paging) {
          return reject(502, 'INVOS 回傳的發票格式無法讀取。');
        }
        return reply(200, {
          period: selectedPeriod,
          invoices: result.invoices.map(invoiceRow),
          paging: {
            page: result.paging.current_page,
            pages: result.paging.total_pages,
            count: result.paging.total_count,
          },
        });
      } catch (error) {
        if (error instanceof UnauthorizedError || (error instanceof SdkHttpError && error.status === 401)) {
          return reject(401, 'INVOS 拒絕這把金鑰。請確認已完整複製且金鑰仍有效。');
        }
        if (error instanceof SdkHttpError && error.status === 429) {
          return reject(429, '查詢過於頻繁，請稍後再試。');
        }
        return reject(502, 'INVOS 暫時無法完成查詢，請稍後重試。');
      } finally {
        if (invoice) await invoice.close().catch(() => {});
      }
    },
  };
}

export default createInvoiceApi();
