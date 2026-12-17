# dsh-bailian-meter

把阿里云百炼 **Token Plan 月额度** 放进 DeepSeek Harness 的输入框下方。本插件用一枚克制的奶油纸色胶囊和一张暖调月额度卡展示额度：视觉上借鉴了 Claude 的设计语言，软件上则受 [`skyrocks/dsh-bailian-quota`](https://github.com/skyrocks/dsh-bailian-quota) 启发。这是一个个人维护的独立第三方项目，与 Anthropic、阿里云没有关联。

![百炼月额度组件外观预览：暖纸色卡片显示已使用22.2%、剩余77.8%，下方是陶土橙用量环的月额度胶囊](./docs/preview.png)

> 上图是用本仓库真实的 `src/client.ts`（编译为 `client.js`）与样式在独立暖色画布上渲染的**外观预览**，使用示例数据，不是 DSH 桌面截图。实际插件在 DSH 中的挂载、读取和刷新另有验证，见「开发与验证」。

> **来源说明：** [`@skyrocks/dsh-bailian-quota`](https://github.com/skyrocks/dsh-bailian-quota) 是 [skyrocks](https://github.com/skyrocks) 的原项目，也是本插件的灵感来源。我用着本机 `bailian-cli` 查询觉得更方便，不用每天重新登录，就沿着这个想法做成了自己的独立版本 `@x-k1230/dsh-bailian-meter`。两者使用不同的包名、插件 id 与样式作用域，**不要同时启用**。

## 一眼看懂的设计

| 部分 | 新表达 |
| --- | --- |
| 输入框下的常态 | 一枚 32 px 高的暖纸色胶囊。左侧是陶土橙月用量环，右侧只保留百分比与「月额度」小字。 |
| 悬停 / 点击 / 键盘聚焦 | 展开一张暖象牙色的圆角卡片。大号衬线数字先回答「用了多少」，细进度条给出比例直觉，双栏信息保留重置时间与数据更新时间。 |
| 色彩 | 纸张米白 `#FBF8F3`、墨褐 `#382D26`、陶土橙 `#D16849`、赭金与淡桃色点缀。颜色负责引导视线，不把界面染成警报器。 |
| 字体 | 标题与大数字用衬线字体，说明与时间用清晰的无衬线字体，百分比使用等宽数字。Windows、macOS 均有回退字体。 |
| 交互 | 悬停或键盘聚焦打开详情，点击胶囊或卡片底部按钮刷新。`Esc` 或点击外部收起，外部链接仍可正常用键盘访问。 |
| 状态 | 首次读取是暖灰渐显骨架；错误会给原因与下一步；刷新失败时保留上次结果并标清「上次结果」，不会突然清空或伪装成新数据。 |

动效克制：卡片淡入轻微上移、进度环与进度条平滑更新；系统要求减少动态效果时会关闭动画与过渡。

## 功能

- 输入框下方常驻：月已用百分比环和紧凑数值。
- 悬停 / 点击详情卡：本月已使用、剩余、进度条、多少天后重置、具体重置日期、上次更新时间。
- 点击刷新：绕过缓存重新调用 `bl`，成功后更新；失败保留旧值并显示温和的提示。
- 后续自动读取：每 10 分钟一次；手动刷新会把缓存重新填好。
- 自动识别供应商：按供应商 `baseURL` 是否属于 `token-plan.*.maas.aliyuncs.com` 判断，不要求供应商叫某个固定名字。也可在配置里显式追加 `providerIds`。
- 只读月额度。没有独立的登录窗口，也不保存 API Key、访问令牌或 Cookie；登录、续期和凭据存储全部交给本机 `bailian-cli`。
- 离线错误区分登录过期、找不到 CLI、超时、没有月用量数据等情况。读取的是额度；**组件不消耗模型 Token 额度**，但查询需要本机 CLI 已登录且网络可用。

## 环境要求

| 项 | 要求 |
| --- | --- |
| DeepSeek Harness | `^0.3.0-rc.3`（`package.json` 的 `engines.dsh`；在当前 `0.3.0-rc.3` 上开发与验证）。 |
| Node.js | `>=18`。 |
| 百炼 CLI | 本机 `PATH` 中可运行 `bl`，已登录并开通 Token Plan。当前实现按 `bailian-cli` 2.24.0 的 `bl usage token-plan --output json --quiet` 输出解析。 |
| 账号与端点 | 当前 DSH 会话连接的是百炼 Token Plan 商业套餐端点。其它供应商或不带套餐的账号不会显示该组件。 |

先在普通终端验证查询可用（这一步不会把任何凭据交给插件）：

```powershell
bl --version
bl usage token-plan --output json --quiet
```

若过期，CLI 可能用退出码 `3` 提示先续期，下一次调用会自动续期；插件最多重试一次。若仍失败，请在终端重新登录百炼 CLI 后再点刷新。

## 安装

在 DSH 的插件管理中通过 Git URL 安装本仓库，例如：

```text
github:X-K1230/dsh-bailian-meter#v0.2.1
```

或直接使用仓库的 HTTPS 地址。仅发布到 GitHub，没有发布到 npm；包名带个人 scope 是为了让来源清楚，不是要求从 npm 注册表安装。

### 从旧插件迁移

1. 如果你原来安装了 `@skyrocks/dsh-bailian-quota`，请**先卸载或停用这份原插件**，不要让它与独立改写版同时启用。它的 dock id 是 `bailian-quota`，会与新组件争抢同一位置。
2. 安装并启用 `@x-k1230/dsh-bailian-meter`。它的 bundle 配置 id 是 `bailian-meter`。
3. 重启 DSH 或重新打开会话，让新的客户端 bundle 生效。旧插件保存在 DSH 里的直接查询令牌不再被读取，也不需为迁移重新填写。
4. 输入框下方应出现奶油纸色胶囊；若没有，先确认当前供应商是 Token Plan 端点，再查看 DSH 插件状态或日志。

组件按插件生命周期注入样式与 dock 项，停用或热重载后会移除自己的 `<style>` 与挂载点，不会留下全局 CSS 污染。

## 配置

bundle 默认配置已经对应大多数用户；通常只需确认 CLI 能查询。

| 键 | 默认值 | 作用 |
| --- | --- | --- |
| `timeoutMs` | `180000` | 单次 `bl` 子进程最长等待毫秒数。过期后续期可能需要几十秒，因此默认给足时间。 |
| `cacheMs` | `60000` | 自动读取的缓存时长（毫秒）；手动刷新会跳过缓存。 |
| `providerIds` | `[]` | 显式指定哪些供应商 id 被视作百炼套餐。留空时自动按 `baseURL` 识别，名称由你自己决定。 |

## 数据从哪里来

```text
React dock（仅展示）
   ↓ bailianMeter.read / refresh / providerIds
DSH Host：BailianMeterGateway（缓存与去重）
   ↓ queryTokenPlanUsage
本机 bailian-cli：bl usage token-plan --output json --quiet
   ↓ stdout 的 per1MonthPercentage / per1MonthResetTime
src/normalize.ts（编译为 normalize.js）：原始 0..1 比例 × 100 → usedPercent（0..100）
```

- 插件不直接访问百炼控制台、不读取 OAuth 文件。它只启动本机 CLI、读取 `stdout` 与退出码。
- CLI 返回 `per1MonthPercentage` 是 `0..1` 的原始比例。例如 `0.2102370284` 在界面上是已用 `21.02370284%`，卡片保留一位小数显示 `21%`，胶囊显示整数 `21%`；不会把小数误当成已经是百分比。
- 重置时间来自 `per1MonthResetTime`，卡片按本地时区给出相对天数与精确到分钟的日期；最权威的信息仍以百炼控制台为准。
- Windows 下 CLI 需要 Windows PowerShell 5.1 读取 OAuth 文件的 ACL。插件给子进程设置系统自带的 `WindowsPowerShell\v1.0\Modules`，避免继承 PowerShell 7 的模块路径导致认证检查失败；子进程调用命令固定，不含用户输入。

## 设计令牌与样式边界

所有规则挂在 `.bm-*` 下，不覆盖 DSH 全局按钮、字体或主题变量。卡片刻意保留暖浅色纸面，即使宿主是别的主题也不会变成一块背景透明、文字不可读的浮层；胶囊自身有独立背景与边框。

| 令牌 | 色值 | 用途 |
| --- | --- | --- |
| paper | `#FBF8F3` / `#F7F1E9` | 卡片主体与底部纸面渐变 |
| ink | `#382D26` / `#716257` / `#8A796C` | 主文字、次级文字、弱化说明 |
| accent | `#D16849` / `#A94F36` / `#A64D35` | 环与进度填充、主按钮、链接文字 |
| track | `#EADFD4` | 用量环与进度轨道 |
| soft clay | `#F9E1D4` / `#F2D2C0` | 标识底与淡桃色高光 |
| sage status | `#687956` on `#EDF1E6` | 「已同步」状态点 |
| amber status | `#8D633C` on `#FBF0DD` | 读取中 / 上次结果提示 |

使用 22 px 主卡片圆角、11–15 px 小图标圆角与 999 px 胶囊；纸色边界配很淡的内高光与暖褐投影，而不用冷灰重描边。这些细节共同指向 Claude 那种「纸张、墨、少量陶土色」的安静感，同时保留 DSH composer dock 所需的紧凑尺寸。

## 开发与验证

```powershell
npm ci
npm run check
```

实现语言是 TypeScript。`npm run check` 先对 Host、浏览器端和测试三套配置做严格类型检查，再编译测试并运行 Node 内置测试；`npm run build` 将源码编译到包根目录。这里必须保留 `index.js`、`typert.host.js` 与 `client.js` 的根目录布局：DSH 会直接解析根入口，不遵循迁移期间试验过的 `dist/` 重定向。仓库保留编译产物，这样 DSH 直接从 GitHub 安装时不需要在用户机器上安装 TypeScript 或执行构建。运行时依赖仍由 DSH 和本机环境提供。

本仓库不捆绑 React 或运行时依赖；客户端由 DSH 的 browser module loader 提供 `react` 与 `react-dom`。详情卡通过 portal 挂到页面顶层，按徽标位置在视口中定位，高于桌宠和输入区工具条；上方空间不足时自动改到下方，两侧都放不下时在卡片内部滚动。Host 与客户端通过 `bailianMeter` 的 direct 调用交互，`typert.host.js` 与 `client.js` 的 strict `typeSymbol` 必须逐字一致。

| 文件 | 职责 |
| --- | --- |
| `src/client.ts` | 手写 lazy-CJS 浏览器端的 TypeScript 源码；单独编译为 `client.js`，保留 React 运行时注入方式，负责额度环、胶囊、卡片、可访问交互、样式与状态展示。 |
| `src/index.ts` / `src/typert.host.ts` / `src/protocol.ts` | Host 缓存、去重、供应商识别、远程调用契约，以及两端共享的传输数据类型。 |
| `src/cli.ts` / `src/normalize.ts` / `src/config.ts` | 本机 CLI 适配、输出归一化、常量与供应商识别。 |
| 根目录 `*.js` / `*.d.ts` | `tsc` 生成的运行时脚本与 Host 类型声明；保留 DSH 直接加载的根入口，随仓库发布，不手工编辑。 |
| `cordis.patch.yml` / `package.json` | bundle 注册、DSH client 与引擎声明。 |
| `locale/*.json` / `icon.svg` | 插件目录中的中英文描述与原创环星图标。 |

验证范围（`v0.2.1`）：`npm run check` 通过三套严格类型检查和 11 项 Node 测试，覆盖数值归一化、Typert 契约、浏览器产物不生成 ESM 标记，以及根目录包入口全部存在。另在 Chromium 中加载编译后的 `client.js` 与 React 18：模块注册和 `conversation.composer.dock` 挂载正常；示例额度从 `22.2%` 渲染为胶囊和详情卡，点击刷新只发起一次远程调用并更新到 `22.4%`，详情卡保持打开，卸载后样式已清理，页面没有未捕获异常。`v0.2.1` 也以 Git 标签安装到运行中的 DSH `0.3.0-rc.3`，确认 `bailian-meter` 为 enabled / active，真实徽标读出「本月已使用 24.1%」；展开后能读取重置时间、数据更新时间和刷新按钮，点击刷新从「正在刷新」回到「已同步」，卡片保持打开，且安装目录的根入口与本地编译产物逐字节一致。此前 `v0.1.x` 已在同一版本 DSH 上验证胶囊读取、键盘展开、刷新及失败状态；`v0.1.1` 修复桌宠和输入区工具条遮挡，`v0.1.2` 补充刷新禁用时的失焦保护。README 顶部使用的是真实组件与样式的独立外观预览，示例数据不是桌面截图。

## 设计来源与许可

- 感谢 [skyrocks](https://github.com/skyrocks) 的 [`dsh-bailian-quota`](https://github.com/skyrocks/dsh-bailian-quota) 带来的灵感与既有实现基础，也感谢其上游贡献者。本仓库是个人维护的独立改写，查询方式改为本机 CLI 是因为日常使用更方便，不用每天重新登录。新的包名、Host 服务名、typert 类型、客户端展示层、CSS、图标、文档与设计重构由 [X-K1230](https://github.com/X-K1230) 完成。
- 本项目使用 [MIT License](./LICENSE)，并保留原贡献者版权声明。
- Claude 是 Anthropic 的产品名。本项目只是受其公开界面气质启发的非官方同人设计，不使用 Anthropic 的商标、Logo、字体文件或私有代码；实际使用的是系统回退字体。
