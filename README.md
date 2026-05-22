# VPS 剩余价值计算器

一个轻量级、易部署的 VPS 剩余价值计算工具，支持多币种续费金额折算、剩余天数计算、溢价计算、Markdown 复制和结果图片导出。

## 功能特性

### 核心功能

- 🧮 剩余价值计算 - 根据续费金额、付款周期、到期时间和交易日期计算 VPS 剩余价值
- 🌍 多币种支持 - 支持 CNY、USD、GBP、EUR、JPY、KRW、HKD、TWD、CAD、SGD、AUD
- 💱 汇率换算 - 自动获取参考汇率，也支持手动填写汇率覆盖
- ¥ CNY 覆盖 - 人民币场景也可以手动填写汇率，方便按特殊折算规则计算
- 📈 溢价计算 - 填写售价后自动计算溢价金额和溢价比例
- 📝 Markdown 导出 - 一键复制适合发布到论坛、群组或工单的 Markdown 内容
- 🖼️ 图片导出 - 生成带产品信息和计算结果的分享图片

### 汇率缓存

- 🔌 汇率数据来自 Fixer.io
- 🗓️ 接口按中国自然日缓存
- 🔄 如果数据源日期落后于当天，会短缓存后自动重试
- 👀 页面会显示汇率数据日期，避免误解成本地刷新日期

## 安装部署

### 本地运行

安装依赖：

```bash
npm install
```

复制环境变量示例文件：

```bash
cp .dev.vars.example .dev.vars
```

Windows PowerShell 可使用：

```powershell
Copy-Item .dev.vars.example .dev.vars
```

填写 `.dev.vars`：

```ini
FIXER_API_KEY=your_fixer_api_key_here
```

启动开发服务：

```bash
npm run dev
```

访问：

```text
http://127.0.0.1:8787
```

### Cloudflare Workers 部署

先在 Cloudflare Workers 中配置环境变量：

```text
FIXER_API_KEY
```

然后执行部署：

```bash
npm run deploy
```

部署配置见 `wrangler.toml`。

## 测试

```bash
npm test
```

## 项目结构

```text
public/
  index.html      页面结构
  styles.css      页面样式
  app.js          页面交互、汇率加载、结果渲染
  calc.js         核心计算逻辑

src/
  worker.js       Cloudflare Worker 和汇率 API

tests/
  calc.test.js    计算逻辑与缓存逻辑测试
```

## 技术特点

- ☁️ 基于 Cloudflare Workers 部署，无需自建后端服务器
- 📦 静态页面与 Worker API 一体化管理
- ✅ 计算逻辑独立封装，便于测试和维护
- ⚡ 无前端框架依赖，部署体积小

## 注意事项

- `.dev.vars` 内包含 API Key，请勿提交到公开仓库
- Fixer.io 返回的 `date` 是汇率数据日期，不一定等同于当前本地日期
- 计算结果仅供转让估价参考，实际成交价格请结合机器配置、商家口碑和市场行情判断

## 许可证

MIT License

## 贡献

欢迎提交 Issue 和 Pull Request。
