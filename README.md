# 發票查詢

在 Android 或桌面瀏覽器打開 [發票查詢](https://bear88130.github.io/invoice/)，輸入發票存摺 App 建立的唯讀 `inv_` 金鑰。可以查看當期或指定期別的發票、品項與中獎金額。

「查整年」從民國 113 年起提供年度選擇，依序讀取所選年度各期的所有頁面。分類總額和明細預設由金額高到低排序。分類占比依同幣別全年總額計算，單張發票占比以其分類總額計算。最常購買品項依出現的發票張數取前三名，同張發票的相同品項計一次。

## 前端與後端

- `docs/` 是 `main` 分支的 GitHub Pages 發布目錄。所有頁面與資產使用專案相對路徑，因此可在 `/invoice/` 下執行。
- `backend/worker.js` 提供 `POST /api/invoices`，只呼叫 INVOS 的 `get_current_invoice_period` 和 `list_invoices`。預設使用當期第 1 頁，可以傳入 `period` 和 `page` 查其他頁。
- 後端目前部署在 Sites Worker。若更新部署網址，同步修改 `docs/index.html` 的 API 位址與 `connect-src`，並在後端維持正式 Pages 網域的 CORS 設定。

瀏覽器只在目前分頁的記憶體持有金鑰。後端每次查詢直接轉交 INVOS，不記錄金鑰或發票明細。GitHub Pages 發布目錄只包含前端程式碼。

```sh
npm ci
npm run build:backend
```

建置輸出為 `dist/server/index.js`，是一個可部署的 Worker ES module。 [INVOS 工具文件](https://github.com/mdata-group/invoice-mcp/blob/main/docs/tools.md)
