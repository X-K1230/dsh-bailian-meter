# dsh-bailian-meter

把阿里云百炼 **Token Plan 月额度** 用克制的奶油纸色胶囊展示出来：在会话中，**仅当当前模型使用的是百炼供应商**时，胶囊出现在模型栏下方右侧，右边缘与输入框对齐；开启**桌面模式**后，桌面上还会常驻一枚透明置顶的悬浮胶囊，即使 DSH 最小化也一直在桌面显示。视觉上借鉴了 Claude 的设计语言。这是一个个人维护的独立第三方项目，与 Anthropic、阿里云没有关联。

> **使用前请先安装并登录百炼 CLI。** 本插件不包含 CLI，额度由本机 `bailian-cli` 读取。还没安装的话，请先完成下方「安装并登录百炼 CLI」，再安装本插件。

![百炼月额度组件外观预览：暖纸色卡片显示已使用22.2%、剩余77.8%，下方是陶土橙用量环的月额度胶囊](./docs/preview.png)

> 上图是用本仓库真实的 `src/client.ts`（编译为 `client.js`）与样式在独立暖色画布上渲染的**外观预览**，使用示例数据，不是 DSH 桌面截图。实际插件在 DSH 中的挂载、读取和刷新另有验证，见「开发与验证」。

## 一眼看懂的设计

| 部分 | 新表达 |
| --- | --- |
| 模型栏下方右侧的常态 | 一枚 24 px 高的暖纸色胶囊，放在模型选择栏下方并与输入框右边缘对齐，底部空间不足时自动收紧间距或移到输入框上方。左侧是陶土橙月用量环，右侧只保留百分比与「月额度」小字。 |
| 悬停 / 点击 / 键盘聚焦 | 展开一张暖象牙色的圆角卡片。大号衬线数字先回答「用了多少」，细进度条给出比例直觉，双栏信息保留重置时间与数据更新时间。 |
| 色彩 | 纸张米白 `#FBF8F3`、墨褐 `#382D26`、陶土橙 `#D16849`、赭金与淡桃色点缀。颜色负责引导视线，不把界面染成警报器。 |
| 字体 | 标题与大数字用衬线字体，说明与时间用清晰的无衬线字体，百分比使用等宽数字。Windows、macOS 均有回退字体。 |
| 交互 | 悬停或键盘聚焦打开详情，点击胶囊或卡片底部按钮刷新。`Esc` 或点击外部收起，外部链接仍可正常用键盘访问。 |
| 状态 | 首次读取是暖灰渐显骨架；错误会给原因与下一步；刷新失败时保留上次结果并标清「上次结果」，不会突然清空或伪装成新数据。 |

动效克制：卡片淡入轻微上移、进度环与进度条平滑更新；系统要求减少动态效果时会关闭动画与过渡。

## 功能

- **按百炼供应商显示**：只有当前会话选中的模型供应商是百炼（按 `config` 中供应商的 `baseURL` 匹配百炼/Token Plan 官方域名，配合常见 `bailian`/`dashscope`/`token-plan` 命名与配置里的 `providerIds` 兜底识别）时，模型栏下方右侧才显示胶囊。切换到 DeepSeek 官方账号或其他供应商时会自动收起，并暂停后台轮询；切回百炼供应商后立即恢复。
- **桌面模式（桌面常驻小窗）**：详情卡底部有「桌面模式」开关。开启后会在电脑桌面右下角拉起一枚**透明、无边框、始终置顶**的小胶囊（146×44 逻辑像素），一直显示在桌面，不随 DSH 窗口最小化、切换供应商或切到后台而消失。
  - **拖动与位置记忆**：按住桌面胶囊可拖到桌面任意位置，下次开启会记住上次的位置。
  - **右键菜单**：右键桌面胶囊可「刷新额度」或「关闭桌面模式」。
  - **开关持久化**：桌面模式开启状态会保存在 `$DSH_HOME/storages/dsh-bailian-meter-desktop.json`，重启或热重载插件后会自动恢复，直到你手动关闭。
  - **轻量本机通信**：桌面小窗由独立的 Electron 子进程渲染，只通过 `127.0.0.1` 随机端口与临时令牌跟 DSH Host 交换额度数据和右键指令，不监听外部地址；DSH 关闭后小窗会自动退出。
- 悬停 / 点击详情卡：本月已使用、剩余、进度条、多少天后重置、具体重置日期、上次更新时间，以及「桌面模式」开关。
- 点击刷新：绕过缓存重新调用 `bl`，成功后同步更新界面与桌面小窗；失败保留旧值并显示温和的提示。
- 自动读取：界面与桌面模式每 10 分钟各同步一次；手动刷新会立即更新缓存。
- 只读月额度。没有独立的登录窗口，也不保存 API Key、访问令牌或 Cookie；登录、续期和凭据存储全部交给本机 `bailian-cli`。
- 离线错误区分登录过期、找不到 CLI、超时、没有月用量数据等情况。读取的是额度；**组件不消耗模型 Token 额度**，但查询需要本机 CLI 已登录且网络可用。

## 环境要求

| 项 | 要求 |
| --- | --- |
| DeepSeek Harness | `^0.4.0-rc.1`（`package.json` 的 `engines.dsh`；在 `0.4.0-rc.1` 上开发与验证）。 |
| Node.js | `>=18`。 |
| 百炼 CLI | **必须安装并登录。** 本机 `PATH` 中可运行 `bl`，账号已开通 Token Plan。当前实现按 `bailian-cli` 2.24.0 的 `bl usage token-plan --output json --quiet` 输出解析，安装方法见下。 |
| 账号 | 本机 `bl` 已登录的百炼账号已开通 Token Plan。 |
| Electron（仅桌面模式需要） | 优先使用 `electronPath` 配置、`DSH_METER_ELECTRON_PATH` 环境变量，或 `$DSH_HOME/electron/electron.exe`（若安装过 dsh-pet 桌宠，该路径下已有现成的 Electron，开箱即用）。 |

## 安装

### 1. 安装并登录百炼 CLI

本插件只负责展示，**不会替你安装 `bailian-cli`**。首次使用请先在普通终端安装 CLI，下面两种方式任选一种。

Windows PowerShell 可运行百炼官方安装脚本：

```powershell
irm https://bailian.aliyun.com/cli/install.ps1 | iex
```

也可以使用已安装的 Node.js / npm 全局安装：

```powershell
npm install -g bailian-cli
```

安装完成后重新打开终端，登录百炼账号并确认查询可用：

```powershell
bl auth login --oauth
bl --version
bl usage token-plan --output json --quiet
```

其它平台、最新安装方式和登录选项见[百炼 CLI 官方安装文档](https://bailian.aliyun.com/cli/install.md)。确认 `bl` 可运行后再继续安装插件。

若登录过期，CLI 可能用退出码 `3` 提示先续期，下一次调用会自动续期；插件最多重试一次。若仍失败，请在终端重新登录百炼 CLI 后再点刷新。登录、续期和凭据存储均由 CLI 自己处理，不会把凭据交给插件。

### 2. 安装本插件

在 DSH 的插件管理中通过 Git URL 安装本仓库，例如：

```text
github:X-K1230/dsh-bailian-meter#v0.3.5
```

或直接使用仓库的 HTTPS 地址。仅发布到 GitHub，没有发布到 npm；包名带个人 scope 是为了让来源清楚，不是要求从 npm 注册表安装。

### 3. 确认组件出现

安装并启用后，重启 DSH 或刷新页面（`Ctrl + R`），让客户端 bundle 生效。当当前会话模型来自百炼供应商时，模型栏下方右侧会出现奶油纸色胶囊；切到非百炼供应商时胶囊会自动隐藏。若没有显示，先确认当前会话的模型供应商属于百炼，再在普通终端运行 `bl usage token-plan --output json --quiet` 确认能返回额度，最后查看 DSH 插件状态或日志。

组件按插件生命周期注入样式与 dock 项，停用或热重载后会移除自己的 `<style>` 与挂载点，不会留下全局 CSS 污染。

## 配置

bundle 默认配置已经对应大多数用户；通常只需确认 CLI 能查询。

| 键 | 默认值 | 作用 |
| --- | --- | --- |
| `timeoutMs` | `180000` | 单次 `bl` 子进程最长等待毫秒数。过期后续期可能需要几十秒，因此默认给足时间。 |
| `cacheMs` | `60000` | 自动读取的缓存时长（毫秒）；手动刷新会跳过缓存。 |
| `providerIds` | `[]` | 额外显式指定哪些供应商 id 视为百炼供应商（例如自定义名称如 `my-plan` 不在默认规则里时使用）。 |
| `electronPath` | `""` | 桌面模式使用的 `electron.exe` 绝对路径；留空按上文顺序自动查找。 |

## 数据从哪里来

```text
React（模型栏下方胶囊，仅当前供应商为百炼时挂载显示）
   ↓ bailianMeter.read / refresh / providerIds
DSH Host：BailianMeterGateway（缓存与去重）
   ├─→ 桌面模式 DesktopManager → Electron 透明置顶小窗（仅开启桌面模式时运行，不受当前会话供应商影响）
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

实现语言是 TypeScript。`npm run check` 先对 Host、浏览器端和测试三套配置做严格类型检查，再编译测试并运行 Node 内置测试；`npm run build` 将源码编译到包根目录。这里必须保留 `index.js`、`typert.host.js` 与 `client.js` 的根目录布局：DSH 会直接解析根入口，不遵循 `dist/` 重定向。仓库保留编译产物，这样 DSH 直接从 GitHub 安装时不需要在用户机器上安装 TypeScript 或执行构建。运行时依赖仍由 DSH 和本机环境提供。

本仓库不捆绑 React 或运行时依赖；客户端由 DSH 的 browser module loader 提供 `react` 与 `react-dom`。详情卡通过 portal 挂到页面顶层，按徽标位置在视口中定位，高于桌宠和输入区工具条；上方空间不足时自动改到下方，两侧都放不下时在卡片内部滚动。Host 与客户端通过 `bailianMeter` 的 direct 调用交互，`typert.host.js` 与 `client.js` 的 strict `typeSymbol` 必须逐字一致。

| 文件 | 职责 |
| --- | --- |
| `src/client.ts` | 手写 lazy-CJS 浏览器端的 TypeScript 源码；单独编译为 `client.js`，保留 React 运行时注入方式，负责额度环、胶囊、卡片、可访问交互、样式与状态展示。 |
| `src/index.ts` / `src/typert.host.ts` / `src/protocol.ts` | Host 缓存、去重、供应商识别、桌面模式 HTTP 开关路由、远程调用契约，以及两端共享的传输数据类型。 |
| `src/desktop.ts` / `src/desktop-helper/` | 桌面模式管理器（持久化开关、Electron 进程生命周期、`127.0.0.1` 临时桥）与 Electron 透明置顶小窗。 |
| `src/cli.ts` / `src/normalize.ts` / `src/config.ts` | 本机 CLI 适配、输出归一化、常量与供应商识别。 |
| 根目录 `*.js` / `*.d.ts` | `tsc` 生成的运行时脚本与 Host 类型声明；保留 DSH 直接加载的根入口，随仓库发布，不手工编辑。 |
| `cordis.patch.yml` / `package.json` | bundle 注册、DSH client 与引擎声明。 |
| `locale/*.json` / `icon.svg` | 插件目录中的中英文描述与原创环星图标。 |

验证范围（`v0.3.5`：临时诊断版，顶部黑色小字显示客户端状态并写入 localStorage `dsh-bailian-meter:strip` / `dsh-bailian-meter:diag`；Host 把客户端模块图加载行写入 `$DSH_HOME/storages/dsh-bailian-meter-client-diag.log`。定位后会移除诊断。此前 v0.3.4：补全 uiSession/modelDirectories 依赖注入与 Remote 参数描述符；若胶囊仍隐藏，会把客户端状态写入 `$DSH_HOME/storages/dsh-bailian-meter-client-diag.log`。此前 v0.3.3：修复百炼供应商判定与胶囊锚点误用仅键盘聚焦才出现的 `data-selection-focus`，改为用模型按钮内的 `[data-provider-id]`）：`npm run check` 通过四套严格类型检查与 21 项 Node 测试（覆盖桌面模式开关持久化、无 Electron 降级、HTTP 桥鉴权与命令、进程退出恢复、百炼供应商 baseURL 与命名识别等）。桌面小窗已在本机用真实 Electron 45.5 验证：窗口正常常驻、`TOPMOST=True` 置顶、尺寸 146×44、渲染「57% 月额度」、背景透明，并由 Host 停止后正常退出。README 顶部使用的是真实组件与样式的独立外观预览，示例数据不是桌面截图。

## 鸣谢与许可

- 感谢原作者 [skyrocks](https://github.com/skyrocks) 的开源工作与灵感。
- 本项目由 [X-K1230](https://github.com/X-K1230) 维护，使用 [MIT License](./LICENSE)，并保留许可证中的原版权声明。
- Claude 是 Anthropic 的产品名。本项目只是受其公开界面气质启发的非官方同人设计，不使用 Anthropic 的商标、Logo、字体文件或私有代码；实际使用的是系统回退字体。
