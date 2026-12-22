# V3.3.5：3D 回放日夜光影

| 項目 | 內容 |
|---|---|
| 時段 | 清晨、白天、傍晚、晚上；依場次自動決定，同一份回放永遠是同一個時段 |
| 選單 | 3D 工作室多一個「時段」選單，可手動指定，也可切回原本攝影棚燈光 |
| 網址 | `?tod=morning`／`day`／`dusk`／`night`／`studio` |
| 不影響 | 引擎、回放資料、AI 看到的 2D 截圖都沒有改 |

新增 `studio3d/timeOfDay.js`；修改 `studio3d/studio3dApp.js`、`studio3d/index.html`。
