import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';

const endpoint = new URL('https://mdata-mcp.invos.com.tw/invoice/mcp');
const timeout = 15_000;

export class InvoiceMcpError extends Error {}

export function isInvoicePeriod(period) {
  return typeof period === 'string' && /^\d{3}(02|04|06|08|10|12)$/.test(period);
}

export async function connectInvoiceMcp(token, { url = endpoint } = {}) {
  if (!token || !/^inv_\S+$/.test(token)) {
    throw new InvoiceMcpError('請在 .env 填入發票存摺 App 建立的 inv_ 開頭金鑰。');
  }

  const client = new Client({ name: 'invos-invoice-mcp-demo', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(url, {
    authProvider: { token: async () => token },
    redirectPolicy: 'same-origin',
    requestInit: { redirect: 'manual' },
  });

  try {
    await client.connect(transport, { timeout });
  } catch (error) {
    await client.close().catch(() => {});
    throw error;
  }

  async function callJsonTool(name, args) {
    const result = await client.callTool({ name, arguments: args }, { timeout });
    if (result.isError) {
      throw new InvoiceMcpError(`INVOS 回報 ${name} 執行失敗。`);
    }

    if (result.structuredContent) return result.structuredContent;

    const [content] = result.content ?? [];
    if (result.content?.length === 1 && content.type === 'text') {
      try {
        return JSON.parse(content.text);
      } catch {
        throw new InvoiceMcpError(`INVOS 的 ${name} 回傳了無法解析的 JSON。`);
      }
    }

    throw new InvoiceMcpError(`INVOS 的 ${name} 回應缺少 JSON 資料。`);
  }

  return {
    async currentPeriod() {
      const result = await callJsonTool('get_current_invoice_period', {});
      if (!isInvoicePeriod(result?.period)) {
        throw new InvoiceMcpError('INVOS 回傳的發票期別格式有誤。');
      }
      return result.period;
    },

    async listInvoices(period, page = 1) {
      if (!isInvoicePeriod(period) || !Number.isSafeInteger(page) || page < 1) {
        throw new InvoiceMcpError('請提供有效的發票期別和正整數頁碼。');
      }

      const result = await callJsonTool('list_invoices', { period, page });
      if (!result || typeof result !== 'object' || Array.isArray(result)) {
        throw new InvoiceMcpError('INVOS 回傳的發票清單格式有誤。');
      }
      return result;
    },

    close: () => client.close(),
  };
}
