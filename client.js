// 不声明顶层变量：DSH 0.4 会把客户端 bundle 当普通脚本执行，页面已有全局 const moduleLoader，
// 重复声明会让整个 bundle 抛 SyntaxError 而完全不执行。
window.__ModuleLoader__.load({
    id: '@x-k1230/dsh-bailian-meter',
    factory(require) {
        const React = require('react');
        const { createPortal } = require('react-dom');
        const h = React.createElement;
        const { useState, useEffect, useLayoutEffect, useRef, useCallback } = React;
        const PACKAGE = '@x-k1230/dsh-bailian-meter';
        const DESKTOP_ROUTE = '/dsh-bailian-meter-4b7d/desktop-mode';
        const DIAG_ROUTE = '/dsh-bailian-meter-4b7d/diag';
        const POLL_MS = 600000;
        const RING_RADIUS = 8.4;
        const RING_LENGTH = 2 * Math.PI * RING_RADIUS;
        // 客户端只声明调用形状；严格校验由 Host 的 typert.host.ts 编译产物完成，这里直通结果。
        const passThrough = () => ({ parse: (value) => value });
        const strict = (typeSymbol) => ({
            mode: 'strict',
            typeSymbol,
            create: passThrough,
            encode: (value) => value,
            decode: (value) => value,
        });
        const parameterSchema = (name, typeSymbol, parse, jsonSchema) => {
            const schema = () => ({
                ...strict(typeSymbol),
                create: () => ({ parse }),
                jsonSchema,
            });
            return { name, wire: name, source: 'json', codec: schema(), strictCodec: schema() };
        };
        const booleanParameter = (name) => parameterSchema(name, `${PACKAGE}#BailianMeter${name}Param`, (value) => { if (typeof value !== 'boolean')
            throw new Error(`${name}: 需要布尔值`); return value; }, { type: 'boolean' });
        const stringParameter = (name, maxLength) => parameterSchema(name, `${PACKAGE}#BailianMeter${name[0].toUpperCase()}${name.slice(1)}Param`, (value) => {
            if (typeof value !== 'string')
                throw new Error(`${name}: 需要字符串`);
            if (value.length > maxLength)
                throw new Error(`${name}: 长度不超过 ${maxLength}`);
            return value;
        }, { type: 'string', maxLength });
        const descriptor = (method, typeSymbol, parameters = []) => ({
            id: `${PACKAGE}#bailianMeter/${method}`,
            service: 'bailianMeter',
            namespace: 'bailianMeter',
            method,
            invocation: { kind: 'direct' },
            parameters,
            result: strict(typeSymbol),
        });
        const REMOTE = {
            package: PACKAGE,
            descriptors: [
                descriptor('read', `${PACKAGE}#BailianMeterReadResult`),
                descriptor('refresh', `${PACKAGE}#BailianMeterReadResult`),
                descriptor('providerIds', `${PACKAGE}#BailianMeterProvidersResult`),
                descriptor('desktopState', `${PACKAGE}#BailianMeterDesktopStateResult`),
                descriptor('setDesktopMode', `${PACKAGE}#BailianMeterDesktopModeStateResult`, [booleanParameter('enabled')]),
                descriptor('reportClientDiag', `${PACKAGE}#BailianMeterDiagResult`, [stringParameter('payload', 24000)]),
            ],
        };
        let ctxRef = null;
        let mountReady = null;
        let mountStatus = 'pending';
        let instanceSeed = 0;
        function reportDiag(kind, data = {}) {
            var _a;
            try {
                const text = JSON.stringify({ kind, at: Date.now(), ...data });
                try {
                    if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
                        const previous = (_a = window.localStorage.getItem('dsh-bailian-meter:diag')) !== null && _a !== void 0 ? _a : '';
                        window.localStorage.setItem('dsh-bailian-meter:diag', `${previous.slice(-6000)}${previous ? '\n' : ''}${text}`);
                    }
                }
                catch { /* 忽略 */ }
                try {
                    if (typeof fetch === 'function') {
                        void fetch(DIAG_ROUTE, {
                            method: 'POST', cache: 'no-store', credentials: 'same-origin',
                            headers: { 'content-type': 'application/json' },
                            body: text,
                        }).catch(() => undefined);
                    }
                }
                catch { /* 忽略 */ }
                try {
                    if (mountReady !== null && ctxRef !== null) {
                        void Promise.resolve(mountReady)
                            .then(() => ctxRef === null ? false : invokeRemote('reportClientDiag', text))
                            .catch(() => undefined);
                    }
                }
                catch { /* 忽略 */ }
            }
            catch { /* 诊断永远不能影响插件主流程 */ }
        }
        function clampPercent(value) {
            return Math.max(0, Math.min(100, value));
        }
        function readablePercent(value) {
            if (typeof value !== 'number' || !Number.isFinite(value))
                return null;
            return clampPercent(value);
        }
        // 卡片保留一位小数；装饰性的紧凑胶囊用整数，避免额度很小时被四舍五入成满额。
        function formatPercent(value) {
            if (value === null)
                return '—';
            return String(Math.round(value * 10) / 10);
        }
        function formatBadgePercent(value) {
            if (value === null)
                return '—';
            const rounded = Math.round(value);
            if (value > 0 && rounded === 0)
                return '<1%';
            if (value < 100 && rounded === 100)
                return '>99%';
            return `${rounded}%`;
        }
        function pad2(value) {
            return String(value).padStart(2, '0');
        }
        function looksLikeBailianProvider(id) {
            const value = id.trim().toLowerCase();
            if (!value)
                return false;
            return /(^|[-_.])(bailian|dashscope|aliyun|aliyuncs|token-plan|tokenplan)([-_.]|$)/.test(value)
                || value.startsWith('qwen-token-plan');
        }
        function isBailianProvider(provider, configuredIds) {
            if (provider === null || provider === '')
                return false;
            return configuredIds.includes(provider) || looksLikeBailianProvider(provider);
        }
        function readDomProvider() {
            var _a;
            if (typeof document === 'undefined')
                return null;
            // dsh-claude-style 主题会隐藏官方模型按钮并换成自定义触发按钮，
            // 把当前供应商/模型写成 body[data-dsh-claude-model="<providerId>/<modelId>"]。
            const themed = document.body ? document.body.getAttribute('data-dsh-claude-model') : null;
            if (themed) {
                const slash = themed.indexOf('/');
                const provider = (slash > 0 ? themed.slice(0, slash) : themed).trim();
                if (provider)
                    return provider;
            }
            // 官方模型按钮的当前选项始终渲染 <span data-provider-id>（data-selection-focus 只在键盘聚焦时出现，不可用作选择器）。
            const el = (_a = document.querySelector('button[aria-haspopup="menu"] [data-provider-id]')) !== null && _a !== void 0 ? _a : document.querySelector('[data-provider-id]');
            const id = el && el.getAttribute('data-provider-id');
            return id && id.trim() ? id.trim() : null;
        }
        // 当前会话选中的模型供应商。优先读 uiSession 当前绑定的 modelSelection 投影或 modelDirectories 快照；
        // 读不到时退回模型选择按钮上的 data-provider-id。
        function useCurrentProvider() {
            const [provider, setProvider] = useState(() => readDomProvider());
            useEffect(() => {
                var _a;
                var _b;
                let unsubUi = null;
                let unsubSelected = null;
                let currentSelectedStore = null;
                const sync = () => {
                    var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m, _o, _p, _q, _r;
                    var _s, _t, _u, _v, _w;
                    let next = null;
                    try {
                        const scope = ctxRef;
                        const ui = ((_s = scope === null || scope === void 0 ? void 0 : scope.uiSession) !== null && _s !== void 0 ? _s : (_a = scope === null || scope === void 0 ? void 0 : scope.get) === null || _a === void 0 ? void 0 : _a.call(scope, 'uiSession'));
                        const value = (_b = ui === null || ui === void 0 ? void 0 : ui.current) === null || _b === void 0 ? void 0 : _b.value;
                        const sessionId = value === null || value === void 0 ? void 0 : value.key;
                        if (value !== undefined && typeof sessionId === 'string' && sessionId !== '') {
                            let face;
                            try {
                                face = (_t = (_d = (_c = value.keyedHooks) === null || _c === void 0 ? void 0 : _c.projection) === null || _d === void 0 ? void 0 : _d.call(_c, 'modelSelection')) !== null && _t !== void 0 ? _t : (_h = (_g = (_f = (_e = value.hooks) === null || _e === void 0 ? void 0 : _e.session) === null || _f === void 0 ? void 0 : _f.projections) === null || _g === void 0 ? void 0 : _g.faceOf) === null || _h === void 0 ? void 0 : _h.call(_g, 'modelSelection');
                            }
                            catch {
                                face = undefined;
                            }
                            if (face !== undefined) {
                                if (face !== currentSelectedStore) {
                                    unsubSelected === null || unsubSelected === void 0 ? void 0 : unsubSelected();
                                    currentSelectedStore = face;
                                    if (typeof face.subscribe === 'function')
                                        unsubSelected = face.subscribe(sync);
                                }
                                const projection = (_j = face.getSnapshot) === null || _j === void 0 ? void 0 : _j.call(face);
                                const chosen = (_v = (_u = (_k = projection === null || projection === void 0 ? void 0 : projection.pending) === null || _k === void 0 ? void 0 : _k.provider) !== null && _u !== void 0 ? _u : (_l = projection === null || projection === void 0 ? void 0 : projection.next) === null || _l === void 0 ? void 0 : _l.provider) !== null && _v !== void 0 ? _v : (_m = projection === null || projection === void 0 ? void 0 : projection.lastUsed) === null || _m === void 0 ? void 0 : _m.provider;
                                if (typeof chosen === 'string' && chosen !== '')
                                    next = chosen;
                            }
                        }
                        if (next === null) {
                            const directories = ((_w = scope === null || scope === void 0 ? void 0 : scope.modelDirectories) !== null && _w !== void 0 ? _w : (_o = scope === null || scope === void 0 ? void 0 : scope.get) === null || _o === void 0 ? void 0 : _o.call(scope, 'modelDirectories'));
                            if (typeof sessionId === 'string' && directories && typeof directories.directoryFor === 'function') {
                                const store = (_p = directories.directoryFor(sessionId)) === null || _p === void 0 ? void 0 : _p.store;
                                const current = (_q = store === null || store === void 0 ? void 0 : store.getSnapshot) === null || _q === void 0 ? void 0 : _q.call(store);
                                if (typeof ((_r = current === null || current === void 0 ? void 0 : current.current) === null || _r === void 0 ? void 0 : _r.provider) === 'string' && current.current.provider !== '')
                                    next = current.current.provider;
                            }
                        }
                    }
                    catch {
                        next = null;
                    }
                    if (next === null)
                        next = readDomProvider();
                    setProvider(previous => previous === next ? previous : next);
                };
                try {
                    const scope = ctxRef;
                    const ui = ((_b = scope === null || scope === void 0 ? void 0 : scope.uiSession) !== null && _b !== void 0 ? _b : (_a = scope === null || scope === void 0 ? void 0 : scope.get) === null || _a === void 0 ? void 0 : _a.call(scope, 'uiSession'));
                    if ((ui === null || ui === void 0 ? void 0 : ui.current) && typeof ui.current.subscribe === 'function') {
                        unsubUi = ui.current.subscribe(sync);
                    }
                }
                catch { /* 服务不可用时只靠 DOM 与定时轮询 */ }
                sync();
                const timer = window.setInterval(sync, 800);
                return () => {
                    unsubUi === null || unsubUi === void 0 ? void 0 : unsubUi();
                    unsubSelected === null || unsubSelected === void 0 ? void 0 : unsubSelected();
                    window.clearInterval(timer);
                };
            }, []);
            return provider;
        }
        function useBailianProviderIds() {
            const [ids, setIds] = useState([]);
            useEffect(() => {
                let live = true;
                void (async () => {
                    for (let attempt = 0; attempt < 4 && live; attempt += 1) {
                        try {
                            const list = await invokeRemote('providerIds');
                            if (live) {
                                setIds(Array.isArray(list === null || list === void 0 ? void 0 : list.ids) ? list.ids.filter((id) => typeof id === 'string' && id !== '') : []);
                            }
                            return;
                        }
                        catch {
                            if (attempt < 3)
                                await new Promise(resolve => setTimeout(resolve, 600 * (attempt + 1)));
                        }
                    }
                })();
                return () => { live = false; };
            }, []);
            return ids;
        }
        function useDesktopMode() {
            const [state, setState] = useState(null);
            const [busy, setBusy] = useState(false);
            const [error, setError] = useState(null);
            const load = useCallback(() => {
                // 优先走 DSH 已认证的 Remote 网关，避免浏览器/桌面协议下的 HTTP 401；失败再退回同源 HTTP。
                invokeRemote('desktopState')
                    .then((body) => { if (body && typeof body.enabled === 'boolean')
                    setState(body); })
                    .catch(() => {
                    if (typeof fetch !== 'function')
                        return;
                    fetch(DESKTOP_ROUTE, { cache: 'no-store', credentials: 'same-origin' })
                        .then(async (response) => {
                        const body = await response.json().catch(() => ({}));
                        if (response.ok)
                            setState(body);
                    })
                        .catch(() => { });
                });
            }, []);
            useEffect(() => {
                const timer = window.setTimeout(load, 1500);
                const interval = window.setInterval(load, 8000);
                return () => { window.clearTimeout(timer); window.clearInterval(interval); };
            }, [load]);
            const toggle = useCallback((enabled) => {
                setBusy(true);
                setError(null);
                const applyResult = (body) => {
                    if (!body || typeof body.enabled !== 'boolean')
                        throw new Error('桌面模式返回了无效状态');
                    setState(body);
                    if (body.ok === false) {
                        setError(typeof body.reason === 'string' && body.reason !== '' ? body.reason : '桌面模式开启失败');
                    }
                };
                invokeRemote('setDesktopMode', enabled)
                    .then(applyResult)
                    .catch(() => {
                    if (typeof fetch !== 'function') {
                        setError('桌面模式服务尚未连接');
                        return;
                    }
                    fetch(DESKTOP_ROUTE, {
                        method: 'POST', cache: 'no-store', credentials: 'same-origin',
                        headers: { 'content-type': 'application/json' },
                        body: JSON.stringify({ enabled }),
                    })
                        .then(async (response) => {
                        const body = await response.json().catch(() => ({}));
                        applyResult(body);
                        if (!response.ok && body.ok !== false)
                            setError(`桌面模式设置失败（HTTP ${response.status}）`);
                    })
                        .catch((err) => setError(err instanceof Error ? err.message : String(err)));
                })
                    .catch((err) => setError(err instanceof Error ? err.message : String(err)))
                    .finally(() => setBusy(false));
            }, []);
            return { state, busy, error, toggle };
        }
        function DesktopModeControl() {
            const desktop = useDesktopMode();
            const state = desktop.state;
            const enabled = state !== null && state.enabled === true && state.running !== false;
            const available = state === null || state.available !== false;
            const note = enabled
                ? '桌面悬浮胶囊已开启，会一直显示在桌面；可拖动，右键刷新或关闭'
                : available
                    ? '开启后在桌面常驻显示月额度胶囊，即使 DSH 最小化或隐藏也会一直显示'
                    : ((state === null || state === void 0 ? void 0 : state.reason) || '本机未找到 Electron 运行时');
            return h('div', { className: 'bm-desktop' }, h('div', { className: 'bm-desktop__copy' }, h('div', { className: 'bm-desktop__title' }, '桌面模式'), h('div', { className: 'bm-desktop__hint' }, note), desktop.error ? h('div', { className: 'bm-desktop__error', role: 'alert' }, desktop.error) : null), h('button', {
                type: 'button', role: 'switch', className: 'bm-switch' + (enabled ? ' bm-switch--on' : ''),
                'aria-checked': enabled ? 'true' : 'false', 'aria-label': '桌面模式',
                disabled: desktop.busy || state === null,
                onClick: () => { desktop.toggle(!enabled); },
            }, h('span', { className: 'bm-switch__thumb', 'aria-hidden': 'true' })));
        }
        // 卡片通过 portal 挂到 body，按视口坐标定位，不再受输入区 stacking context 限制。
        function popoverGeometry(triggerRect, viewport, naturalHeight) {
            const GAP = 12;
            const EDGE = 12;
            const SIDE_EDGE = 16;
            const width = Math.min(356, Math.max(0, viewport.width - SIDE_EDGE * 2));
            const left = Math.max(SIDE_EDGE, Math.min(triggerRect.left, Math.max(SIDE_EDGE, viewport.width - width - SIDE_EDGE)));
            const above = Math.max(0, triggerRect.top - GAP - EDGE);
            const below = Math.max(0, viewport.height - triggerRect.bottom - GAP - EDGE);
            const viewportHeight = Math.max(0, viewport.height - EDGE * 2);
            let placement = 'top';
            let top = Math.max(EDGE, triggerRect.top - GAP - naturalHeight);
            let maxHeight = viewportHeight;
            if (naturalHeight > above) {
                if (naturalHeight <= below) {
                    placement = 'bottom';
                    top = triggerRect.bottom + GAP;
                }
                else if (above >= below && above >= 120) {
                    maxHeight = above;
                    top = EDGE;
                }
                else if (below > above && below >= 120) {
                    placement = 'bottom';
                    maxHeight = below;
                    top = triggerRect.bottom + GAP;
                }
                else {
                    const visible = Math.min(naturalHeight, viewportHeight);
                    top = EDGE + Math.max(0, (viewportHeight - visible) / 2);
                }
            }
            const originX = Math.max(0, Math.min(width, triggerRect.left + triggerRect.width / 2 - left));
            return {
                left: Math.round(left), top: Math.round(top), maxHeight: Math.floor(maxHeight),
                originX: Math.round(originX), placement, width,
            };
        }
        function formatAbsoluteDate(timestamp) {
            if (typeof timestamp !== 'number' || !Number.isFinite(timestamp))
                return '时间未知';
            const date = new Date(timestamp);
            if (Number.isNaN(date.getTime()))
                return '时间未知';
            return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
        }
        function formatResetInfo(timestamp, now) {
            if (typeof timestamp !== 'number' || !Number.isFinite(timestamp)) {
                return { relative: '重置时间未知', absolute: '以百炼控制台为准' };
            }
            const remaining = timestamp - now;
            let relative;
            if (remaining <= 0) {
                relative = '即将重置';
            }
            else if (remaining >= 86400000) {
                relative = `${Math.floor(remaining / 86400000)} 天后重置`;
            }
            else if (remaining >= 3600000) {
                relative = `${Math.floor(remaining / 3600000)} 小时后重置`;
            }
            else if (remaining >= 60000) {
                relative = `${Math.max(1, Math.floor(remaining / 60000))} 分钟后重置`;
            }
            else {
                relative = '即将重置';
            }
            return { relative, absolute: formatAbsoluteDate(timestamp) };
        }
        function formatUpdatedInfo(timestamp, now) {
            if (typeof timestamp !== 'number' || !Number.isFinite(timestamp)) {
                return { relative: '更新时间未知', absolute: ' ' };
            }
            const elapsed = Math.max(0, now - timestamp);
            let relative;
            if (elapsed < 60000)
                relative = '刚刚更新';
            else if (elapsed < 3600000)
                relative = `${Math.floor(elapsed / 60000)} 分钟前更新`;
            else if (elapsed < 86400000)
                relative = `${Math.floor(elapsed / 3600000)} 小时前更新`;
            else
                relative = `${Math.floor(elapsed / 86400000)} 天前更新`;
            return { relative, absolute: formatAbsoluteDate(timestamp) };
        }
        function humanizeError(raw, detail) {
            const code = typeof raw === 'string' ? raw.trim() : '';
            const text = typeof detail === 'string' ? detail.replace(/\s+/g, ' ').trim() : '';
            if (code === 'login-required' || /not logged in|notlogined|login[ ._-]?required|session.{0,24}(expired|invalid)|unauthori[sz]ed|未登录|登录.{0,12}(过期|失效)/i.test(`${code} ${text}`)) {
                return { title: '需要连接百炼账号', message: '本机百炼 CLI 的登录已过期或尚未完成，请在终端重新登录后重试。' };
            }
            if (code === 'cli-not-found' || /enoent|not recognized|command not found|no such file|spawn .*enotfound|找不到.{0,12}(命令|程序)|不是内部或外部命令/i.test(`${code} ${text}`)) {
                return { title: '请先安装并登录百炼 CLI', message: '本机找不到 bl 命令。请先安装百炼 CLI（例如运行 npm install -g bailian-cli），再用 bl auth login --oauth 登录；确认 bl --version 正常后重新读取。' };
            }
            if (code === 'cli-timeout' || /timeout|timed out|etimedout|超时/i.test(`${code} ${text}`)) {
                return { title: '百炼响应有点慢', message: '本次查询超过了等待时间，可能已经自动续期登录。稍等片刻再试一次。' };
            }
            if (code === 'no-data' || code === 'bad-output') {
                return { title: '暂时没有月度用量', message: '百炼 CLI 已返回结果，但这次没有可展示的月额度。请确认当前账号已开通 Token Plan，或稍后再试。' };
            }
            if (/remote-unavailable|remote-failed|bailianMeter|尚未连接/i.test(`${code} ${text}`)) {
                return { title: '额度服务尚未就绪', message: 'DSH 还没有连接到额度组件，请稍等片刻后重新读取。' };
            }
            if (/econnreset|econnrefused|enotfound|fetch failed|network|socket|tls|网络|网关/i.test(`${code} ${text}`)) {
                return { title: '暂时连不上百炼', message: '本机到百炼服务的连接没有成功。请检查网络后再试。' };
            }
            if (text === '' && (code === '' || code === 'cli-failed')) {
                return { title: '暂时读不到额度', message: '百炼 CLI 没有返回可用的用量数据，可以稍后重试或检查账号登录状态。' };
            }
            const visible = text || code;
            return {
                title: '暂时读不到额度',
                message: visible.length > 160 ? `${visible.slice(0, 160).trimEnd()}…` : visible,
            };
        }
        function buildView(state, now) {
            const payload = state.payload || null;
            const usage = payload && payload.usage ? payload.usage : null;
            const percent = readablePercent(usage ? usage.usedPercent : null);
            const resetAt = usage && typeof usage.resetAt === 'number' && Number.isFinite(usage.resetAt) ? usage.resetAt : null;
            const payloadError = payload && typeof payload.error === 'string' && payload.error !== '' ? payload.error : null;
            const payloadDetail = payload && typeof payload.detail === 'string' ? payload.detail : null;
            const deliveryError = state.message || null;
            if (percent !== null && payload !== null && payloadError === null) {
                return {
                    mode: 'data',
                    percent,
                    remaining: clampPercent(100 - percent),
                    resetAt,
                    updatedAt: typeof payload.fetchedAt === 'number' ? payload.fetchedAt : null,
                    link: typeof payload.link === 'string' && /^https?:\/\//i.test(payload.link) ? payload.link : null,
                    pending: Boolean(state.pending),
                    stale: Boolean(deliveryError),
                    staleProblem: deliveryError ? humanizeError(deliveryError, null) : null,
                    resetInfo: formatResetInfo(resetAt, now),
                    updatedInfo: formatUpdatedInfo(payload.fetchedAt, now),
                    problem: null,
                };
            }
            if (state.phase === 'loading' && payload === null) {
                return { mode: 'loading', percent: null, pending: true };
            }
            return {
                mode: 'unavailable',
                percent: null,
                pending: Boolean(state.pending),
                problem: humanizeError(payloadError || deliveryError || null, payloadDetail),
            };
        }
        async function invokeRemote(method, ...args) {
            await mountReady;
            const remote = (ctxRef === null ? undefined : ctxRef.get('remote.bailianMeter'));
            if (!remote || typeof remote[method] !== 'function')
                throw new Error('remote-unavailable');
            const call = remote[method];
            const result = await call(...args);
            if (!result || typeof result !== 'object')
                throw new Error('remote-failed');
            const envelope = result;
            if (envelope.ok === false) {
                const reason = envelope.error ? (typeof envelope.error === 'string' ? envelope.error : envelope.error.message || 'remote-failed') : 'remote-failed';
                throw new Error(reason);
            }
            return ('value' in envelope ? envelope.value : result);
        }
        function useMeter(enabled) {
            const [state, setState] = useState({ phase: 'loading', pending: true, payload: null, message: null });
            const stateRef = useRef(state);
            stateRef.current = state;
            const sequence = useRef(0);
            const load = useCallback(async (method) => {
                const requestId = ++sequence.current;
                setState((previous) => ({ ...previous, phase: previous.payload ? previous.phase : 'loading', pending: true }));
                try {
                    if (mountReady !== null)
                        await mountReady;
                    let lastError = null;
                    for (let attempt = 0; attempt < 4; attempt += 1) {
                        try {
                            const payload = await invokeRemote(method);
                            if (requestId !== sequence.current)
                                return;
                            setState({ phase: 'ready', pending: false, payload, message: null });
                            return;
                        }
                        catch (error) {
                            lastError = error;
                            const text = error instanceof Error ? `${error.name} ${error.message}` : String(error);
                            if (attempt < 3 && /remote-unavailable|尚未连接|transport|network|ECONNRESET/i.test(text)) {
                                await new Promise(resolve => setTimeout(resolve, 600 * (attempt + 1)));
                                continue;
                            }
                            throw error;
                        }
                    }
                    throw lastError;
                }
                catch (error) {
                    if (requestId !== sequence.current)
                        return;
                    const message = error instanceof Error ? error.message : String(error);
                    setState((previous) => ({
                        phase: previous.payload ? 'ready' : 'error', pending: false, payload: previous.payload, message,
                    }));
                }
            }, []);
            useEffect(() => {
                if (!enabled)
                    return undefined;
                load('read');
                return () => { sequence.current += 1; };
            }, [enabled, load]);
            useEffect(() => {
                if (!enabled)
                    return undefined;
                const timer = setInterval(() => {
                    if (typeof document !== 'undefined' && document.hidden)
                        return;
                    if (stateRef.current.pending)
                        return;
                    load('read');
                }, POLL_MS);
                return () => clearInterval(timer);
            }, [enabled, load]);
            const refresh = useCallback(() => {
                if (!enabled || stateRef.current.pending)
                    return;
                load('refresh');
            }, [enabled, load]);
            return { state, refresh };
        }
        function Spark({ size = 16 }) {
            return h('svg', {
                viewBox: '0 0 20 20', width: size, height: size, fill: 'currentColor',
                'aria-hidden': true, focusable: 'false', style: { display: 'block' },
            }, h('path', {
                d: 'M10 1.5c.75 4.2 2.55 6 6.75 6.75-4.2.75-6 2.55-6.75 6.75-.75-4.2-2.55-6-6.75-6.75 4.2-.75 6-2.55 6.75-6.75Z',
            }));
        }
        function RefreshIcon({ size = 15 }) {
            return h('svg', {
                viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor',
                strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
                'aria-hidden': true, focusable: 'false', style: { display: 'block' },
            }, h('path', { d: 'M20 11a8 8 0 0 0-14.9-3M4 3.5V8h4.5M4 13a8 8 0 0 0 14.9 3M20 20.5V16h-4.5' }));
        }
        function UsageRing({ percent, mode }) {
            if (mode === 'unavailable') {
                return h('span', { className: 'bm-ring-fallback', 'aria-hidden': 'true' }, '!');
            }
            if (mode === 'loading') {
                return h('svg', { className: 'bm-ring', viewBox: '0 0 24 24', width: 24, height: 24, 'aria-hidden': 'true' }, h('circle', { cx: 12, cy: 12, r: RING_RADIUS, fill: 'none', stroke: 'var(--bm-track)', strokeWidth: 2.2 }), h('circle', {
                    className: 'bm-ring__spin', cx: 12, cy: 12, r: RING_RADIUS, fill: 'none',
                    stroke: 'var(--bm-accent)', strokeWidth: 2.2, strokeLinecap: 'round',
                    strokeDasharray: `${RING_LENGTH * 0.26} ${RING_LENGTH}`,
                }));
            }
            const used = percent === null ? 0 : percent;
            const offset = RING_LENGTH * (1 - used / 100);
            return h('svg', {
                className: 'bm-ring', viewBox: '0 0 24 24', width: 24, height: 24, 'aria-hidden': 'true',
                style: { '--bm-ring-target': used },
            }, h('circle', { cx: 12, cy: 12, r: RING_RADIUS, fill: 'none', stroke: 'var(--bm-track)', strokeWidth: 2.2 }), used > 0 ? h('circle', {
                className: 'bm-ring__fill', cx: 12, cy: 12, r: RING_RADIUS, fill: 'none',
                stroke: 'var(--bm-accent)', strokeWidth: 2.2, strokeLinecap: 'round',
                strokeDasharray: RING_LENGTH, strokeDashoffset: offset,
            }) : null);
        }
        function CardHeader({ badge, mode }) {
            return h('div', { className: 'bm-card__header' }, h('div', { className: 'bm-identity' }, h('span', { className: 'bm-identity__mark' }, h(Spark, { size: 15 })), h('div', null, h('div', { className: 'bm-identity__title' }, '百炼月额度'), h('div', { className: 'bm-identity__kicker' }, 'TOKEN PLAN', h('span', { 'aria-hidden': 'true' }, '·'), '月度用量'))), h('span', { className: `bm-status bm-status--${mode}` }, h('span', { className: 'bm-status__dot', 'aria-hidden': 'true' }), badge));
        }
        function LoadingCard({ uid }) {
            return h(React.Fragment, null, h(CardHeader, { badge: '读取中', mode: 'loading' }), h('div', { className: 'bm-skeleton', 'aria-hidden': 'true' }, h('div', { className: 'bm-skeleton__caption' }), h('div', { className: 'bm-skeleton__number' }), h('div', { className: 'bm-skeleton__bar' }), h('div', { className: 'bm-skeleton__details' }, h('div', null, h('span', null), h('span', null)), h('div', null, h('span', null), h('span', null)))), h('p', { className: 'bm-loading-copy', id: `bm-loading-${uid}` }, '正在向本机百炼 CLI 获取本月用量…'));
        }
        function UnavailableCard({ view, onRefresh }) {
            const problem = view.problem || humanizeError(null, null);
            return h(React.Fragment, null, h(CardHeader, { badge: '离线', mode: 'error' }), h('div', { className: 'bm-empty' }, h('div', { className: 'bm-empty__mark', 'aria-hidden': 'true' }, h(Spark, { size: 22 })), h('div', { className: 'bm-empty__title' }, problem.title), h('p', { className: 'bm-empty__copy' }, problem.message), h('p', { className: 'bm-empty__hint' }, '额度始终由你本机的百炼 CLI 读取，这个小组件不上传任何凭据。')), h('div', { className: 'bm-footer' }, h('button', { type: 'button', className: 'bm-button bm-button--primary', onClick: onRefresh, disabled: view.pending }, h('span', { className: view.pending ? 'bm-icon--spin' : undefined }, h(RefreshIcon)), view.pending ? '正在重试…' : '重新读取')));
        }
        function MeterCard({ view, onRefresh, uid, popoverRef, position, onMouseEnter, onMouseLeave }) {
            const headingId = `bm-title-${uid}`;
            let badge = '已同步';
            let statusMode = 'live';
            if (view.pending) {
                badge = '正在刷新';
                statusMode = 'loading';
            }
            else if (view.mode === 'data' && view.stale) {
                badge = '上次结果';
                statusMode = 'stale';
            }
            const style = position
                ? {
                    left: `${position.left}px`, top: `${position.top}px`, maxHeight: `${position.maxHeight}px`,
                    transformOrigin: `${position.originX}px ${position.placement === 'top' ? '100%' : '0%'}`,
                }
                : { left: '0px', top: '0px', visibility: 'hidden' };
            return h('div', {
                ref: popoverRef, style, onMouseEnter, onMouseLeave,
                className: 'bm-popover', id: `bm-card-${uid}`, role: 'dialog',
                'aria-modal': 'false', 'aria-labelledby': headingId, 'aria-busy': view.mode === 'loading' || view.pending ? 'true' : 'false',
            }, h('div', { className: 'bm-card' }, view.mode === 'loading'
                ? h(React.Fragment, null, h('span', { id: headingId, className: 'bm-sr' }, '百炼月额度'), h(LoadingCard, { uid }))
                : view.mode === 'unavailable'
                    ? h(React.Fragment, null, h('span', { id: headingId, className: 'bm-sr' }, '百炼月额度'), h(UnavailableCard, { view, onRefresh }))
                    : h(React.Fragment, null, h('div', { id: headingId }, h(CardHeader, { badge, mode: statusMode })), h('div', { className: 'bm-overview' }, h('div', { className: 'bm-usage' }, h('div', { className: 'bm-usage__label' }, '本月已使用'), h('div', { className: 'bm-usage__value' }, formatPercent(view.percent), h('span', { className: 'bm-usage__unit' }, '%'))), h('div', { className: 'bm-remaining' }, h('span', { className: 'bm-remaining__label' }, '还剩'), h('span', { className: 'bm-remaining__value' }, formatPercent(view.remaining), h('span', { className: 'bm-remaining__unit' }, '%')))), h('div', {
                        className: 'bm-progress', role: 'progressbar', 'aria-label': '百炼月额度已使用比例',
                        'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(view.percent * 10) / 10,
                        'aria-valuetext': `已使用 ${formatPercent(view.percent)}%，剩余 ${formatPercent(view.remaining)}%`,
                    }, h('span', { className: 'bm-progress__fill', style: { width: `${view.percent}%` } })), h('div', { className: 'bm-progress__scale', 'aria-hidden': 'true' }, h('span', null, '0%'), h('span', null, '100%')), h('div', { className: 'bm-facts' }, h('div', { className: 'bm-fact' }, h('span', { className: 'bm-fact__label' }, '重置时间'), h('strong', { className: 'bm-fact__value' }, view.resetInfo.relative), h('span', { className: 'bm-fact__meta' }, view.resetInfo.absolute)), h('div', { className: 'bm-fact bm-fact--second' }, h('span', { className: 'bm-fact__label' }, '数据更新'), h('strong', { className: 'bm-fact__value' }, view.updatedInfo.relative), h('span', { className: 'bm-fact__meta' }, view.updatedInfo.absolute))), view.stale && view.staleProblem ? h('div', { className: 'bm-inline-warning', role: 'status' }, h('span', { className: 'bm-inline-warning__mark', 'aria-hidden': 'true' }, 'i'), h('span', null, `${view.staleProblem.title}，当前显示最近一次成功读取的结果。`)) : null, h('div', { className: 'bm-footer' }, h('button', { type: 'button', className: 'bm-button bm-button--primary', onClick: onRefresh, disabled: view.pending }, h('span', { className: view.pending ? 'bm-icon--spin' : undefined }, h(RefreshIcon)), view.pending ? '正在刷新…' : '刷新额度'), view.link ? h('a', { className: 'bm-link', href: view.link, target: '_blank', rel: 'noreferrer noopener' }, '管理套餐', h('span', { 'aria-hidden': 'true' }, '↗')) : h('span', { className: 'bm-footer__note' }, '本机 CLI · 自动更新'))), h(DesktopModeControl)));
        }
        function Meter() {
            const currentProvider = useCurrentProvider();
            const bailianIds = useBailianProviderIds();
            const bailianActive = isBailianProvider(currentProvider, bailianIds);
            const { state, refresh } = useMeter(bailianActive);
            useEffect(() => {
                reportDiag('meter-state', {
                    providerDom: readDomProvider(),
                    provider: currentProvider,
                    bailianIds,
                    bailianActive,
                    phase: state.phase,
                });
            }, [currentProvider, bailianActive, bailianIds.join(','), state.phase]);
            useEffect(() => {
                const snapshot = () => {
                    try {
                        const labels = Array.from(document.querySelectorAll('[data-provider-id]')).map((el) => el.getAttribute('data-provider-id'));
                        const menuButtons = Array.from(document.querySelectorAll('button[aria-haspopup="menu"]')).map((el) => { var _a; var _b; return (_b = (_a = el.textContent) === null || _a === void 0 ? void 0 : _a.slice(0, 40)) !== null && _b !== void 0 ? _b : ''; });
                        const overlay = document.querySelector('[data-slot="shell.overlay"]');
                        reportDiag('dom-snapshot', {
                            labels, menuButtons,
                            selectionFocus: document.querySelectorAll('[data-selection-focus]').length,
                            composerCards: document.querySelectorAll('[data-composer-card]').length,
                            overlayChildren: overlay ? overlay.children.length : -1,
                            stylePresent: !!document.getElementById('dsh-bailian-meter-style'),
                            viewport: [window.innerWidth, window.innerHeight],
                        });
                    }
                    catch (error) {
                        reportDiag('dom-snapshot-error', { message: error instanceof Error ? error.message : String(error) });
                    }
                };
                snapshot();
                const t1 = window.setTimeout(snapshot, 1500);
                const t2 = window.setTimeout(snapshot, 5000);
                return () => { window.clearTimeout(t1); window.clearTimeout(t2); };
            }, []);
            const [open, setOpen] = useState(false);
            const [uid] = useState(() => ++instanceSeed);
            const [now, setNow] = useState(() => Date.now());
            const [position, setPosition] = useState(null);
            const wrapper = useRef(null);
            const trigger = useRef(null);
            const popoverRef = useRef(null);
            const skipFocusOpen = useRef(false);
            const openTimer = useRef(null);
            const closeTimer = useRef(null);
            const clearTimers = useCallback(() => {
                if (openTimer.current !== null) {
                    clearTimeout(openTimer.current);
                    openTimer.current = null;
                }
                if (closeTimer.current !== null) {
                    clearTimeout(closeTimer.current);
                    closeTimer.current = null;
                }
            }, []);
            useEffect(() => clearTimers, [clearTimers]);
            useEffect(() => {
                if (bailianActive)
                    return;
                clearTimers();
                setOpen(false);
            }, [bailianActive, clearTimers]);
            useLayoutEffect(() => {
                if (!open)
                    return undefined;
                function updatePosition() {
                    const triggerRect = trigger.current && trigger.current.getBoundingClientRect();
                    const popover = popoverRef.current;
                    if (!triggerRect || !popover)
                        return;
                    const next = popoverGeometry(triggerRect, { width: window.innerWidth, height: window.innerHeight }, popover.scrollHeight);
                    setPosition(previous => previous
                        && previous.left === next.left && previous.top === next.top && previous.maxHeight === next.maxHeight
                        && previous.originX === next.originX && previous.placement === next.placement && previous.width === next.width
                        ? previous : next);
                }
                updatePosition();
                window.addEventListener('resize', updatePosition);
                window.addEventListener('scroll', updatePosition, true);
                if (window.visualViewport)
                    window.visualViewport.addEventListener('resize', updatePosition);
                const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(updatePosition) : null;
                if (observer && popoverRef.current)
                    observer.observe(popoverRef.current);
                return () => {
                    window.removeEventListener('resize', updatePosition);
                    window.removeEventListener('scroll', updatePosition, true);
                    if (window.visualViewport)
                        window.visualViewport.removeEventListener('resize', updatePosition);
                    if (observer)
                        observer.disconnect();
                };
            }, [open]);
            useEffect(() => {
                if (!open)
                    return undefined;
                setNow(Date.now());
                function onPointerDown(event) {
                    const target = event.target;
                    const insideTrigger = wrapper.current && wrapper.current.contains(target);
                    const insidePopover = popoverRef.current && popoverRef.current.contains(target);
                    if (!insideTrigger && !insidePopover)
                        setOpen(false);
                }
                function onKeyDown(event) {
                    if (event.key !== 'Escape')
                        return;
                    clearTimers();
                    skipFocusOpen.current = true;
                    setOpen(false);
                    if (trigger.current)
                        trigger.current.focus();
                    skipFocusOpen.current = false;
                }
                document.addEventListener('pointerdown', onPointerDown, true);
                document.addEventListener('keydown', onKeyDown, true);
                return () => {
                    document.removeEventListener('pointerdown', onPointerDown, true);
                    document.removeEventListener('keydown', onKeyDown, true);
                };
            }, [open, clearTimers]);
            function scheduleOpen() {
                clearTimers();
                if (!open)
                    openTimer.current = setTimeout(() => { setNow(Date.now()); setOpen(true); }, 120);
            }
            function scheduleClose() {
                clearTimers();
                if (open)
                    closeTimer.current = setTimeout(() => setOpen(false), 180);
            }
            function cancelClose() {
                if (closeTimer.current !== null) {
                    clearTimeout(closeTimer.current);
                    closeTimer.current = null;
                }
            }
            function openNow() {
                clearTimers();
                setNow(Date.now());
                setOpen(true);
            }
            function onBlur(event) {
                const next = event.relatedTarget;
                if (!next && popoverRef.current && popoverRef.current.contains(event.target))
                    return;
                const insideTrigger = wrapper.current && next && wrapper.current.contains(next);
                const insidePopover = popoverRef.current && next && popoverRef.current.contains(next);
                if (!insideTrigger && !insidePopover) {
                    clearTimers();
                    setOpen(false);
                }
            }
            const view = buildView(state, now);
            let label;
            let variant;
            if (view.mode === 'data') {
                variant = view.stale ? 'stale' : 'data';
                label = view.pending ? '百炼月额度，正在刷新' : `百炼月额度，本月已使用 ${formatPercent(view.percent)}%，打开查看详情`;
            }
            else if (view.mode === 'loading') {
                variant = 'loading';
                label = '百炼月额度读取中';
            }
            else {
                variant = 'unavailable';
                label = '百炼月额度暂不可用，打开查看详情';
            }
            const card = open && typeof document !== 'undefined'
                ? createPortal(h(MeterCard, {
                    view, onRefresh: refresh, uid, popoverRef, position,
                    onMouseEnter: cancelClose, onMouseLeave: scheduleClose,
                }), document.body)
                : null;
            // 兜底样式：即使尚未测到锚点也始终可见（fixed 右下角），绝不让胶囊隐身。
            const [dockPos, setDockPos] = useState({ right: 18, top: null });
            useLayoutEffect(() => {
                if (typeof document === 'undefined')
                    return undefined;
                let raf = 0;
                function update() {
                    try {
                        // 模型栏在部分主题（如 dsh-claude-style）中是输入框卡片下方的独立行，
                        // 不在 [data-composer-card] 的矩形内部；因此锚点必须同时覆盖输入框卡片和模型工具栏整行。
                        // 用当前模型的 data-provider-id 反查所属按钮，而不是依赖仅键盘聚焦才出现的 data-selection-focus。
                        const modelButtons = [];
                        const addAnchor = (element) => {
                            if (!element)
                                return;
                            const rect = element.getBoundingClientRect();
                            if (rect.height > 0 && rect.width > 0 && rect.bottom > 0 && !modelButtons.includes(element))
                                modelButtons.push(element);
                        };
                        // 官方模型按钮。
                        for (const label of Array.from(document.querySelectorAll('[data-provider-id]'))) {
                            const button = label.closest('button');
                            if (button && button.getAttribute('aria-haspopup') === 'menu')
                                addAnchor(button);
                        }
                        // dsh-claude-style 主题的自定义模型触发按钮（它隐藏了官方模型按钮）。
                        for (const seat of Array.from(document.querySelectorAll('.dsh-claude-model-seat'))) {
                            addAnchor(seat);
                        }
                        const composerCards = Array.from(document.querySelectorAll('[data-composer-card]'))
                            .filter(c => c.getBoundingClientRect().height > 0);
                        // 兼容主题改写：找不到标准标记时，用可见输入编辑器（contenteditable）或底部工具栏反推卡片容器。
                        let card = composerCards[composerCards.length - 1];
                        if (!card) {
                            const editors = Array.from(document.querySelectorAll('[contenteditable="true"]'))
                                .filter(e => e.getBoundingClientRect().height > 0);
                            const editor = editors[editors.length - 1];
                            if (editor) {
                                let node = editor;
                                while (node && node !== document.body) {
                                    const r = node.getBoundingClientRect();
                                    if (r.width >= 240 && r.height >= 40 && r.height <= 360) {
                                        card = node;
                                        break;
                                    }
                                    node = node.parentElement;
                                }
                            }
                        }
                        if (!card) {
                            // 实在找不到锚点：退回右下角固定位，保持可见。
                            setDockPos(prev => prev.top === null && prev.right === 18 ? prev : { right: 18, top: null });
                            return;
                        }
                        const cardRect = card.getBoundingClientRect();
                        let anchorBottom = cardRect.bottom;
                        // 找到模型按钮所属的工具栏行容器（向上找包含它的横向 flex 行，且行宽足够大、高度接近工具栏）
                        for (const mb of modelButtons) {
                            const mr = mb.getBoundingClientRect();
                            if (mr.top < cardRect.top - 200)
                                continue;
                            let node = mb;
                            while (node && node !== card && node !== document.body) {
                                const cs = window.getComputedStyle(node);
                                const r = node.getBoundingClientRect();
                                if ((cs.display.includes('flex') || cs.display.includes('grid')) && r.height >= 20 && r.height <= 72 && r.width >= cardRect.width * 0.5) {
                                    anchorBottom = Math.max(anchorBottom, r.bottom);
                                    break;
                                }
                                node = node.parentElement;
                            }
                            // 即使未匹配到 flex 容器，按钮自身底边也作为最低约束，防止任何重叠
                            anchorBottom = Math.max(anchorBottom, mr.bottom);
                        }
                        const BADGE_H = 24;
                        const GAP = 4;
                        const EDGE = 3;
                        const preferredTop = anchorBottom + GAP;
                        let top;
                        if (anchorBottom + BADGE_H + EDGE <= window.innerHeight) {
                            // 优先放在模型行下方；若贴近窗口底则收紧间距，但绝不越过模型行上沿。
                            top = Math.min(preferredTop, window.innerHeight - BADGE_H - EDGE);
                        }
                        else if (anchorBottom + BADGE_H <= window.innerHeight) {
                            top = Math.max(anchorBottom, window.innerHeight - BADGE_H - EDGE);
                        }
                        else {
                            // 窗口极矮、模型行下方完全放不下时，改为输入框卡片右上方，避免遮挡任何按钮。
                            top = Math.max(EDGE, cardRect.top - BADGE_H - GAP);
                        }
                        const right = Math.max(8, window.innerWidth - cardRect.right);
                        setDockPos(prev => prev.top === top && prev.right === right ? prev : { right, top });
                    }
                    catch {
                        // 测量失败时保持当前（或兜底）定位，绝不影响胶囊本身渲染。
                    }
                }
                function schedule() {
                    if (raf)
                        cancelAnimationFrame(raf);
                    raf = requestAnimationFrame(update);
                }
                update();
                window.addEventListener('resize', schedule);
                window.addEventListener('scroll', schedule, true);
                const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
                if (observer)
                    observer.observe(document.body);
                const interval = window.setInterval(update, 1500);
                return () => {
                    if (raf)
                        cancelAnimationFrame(raf);
                    window.clearInterval(interval);
                    window.removeEventListener('resize', schedule);
                    window.removeEventListener('scroll', schedule, true);
                    if (observer)
                        observer.disconnect();
                };
            }, []);
            const badge = h('span', {
                className: 'bm-slot bm-slot--fixed', ref: wrapper, onMouseEnter: scheduleOpen, onMouseLeave: scheduleClose,
                onFocus: () => { if (skipFocusOpen.current)
                    return; openNow(); }, onBlur,
                onKeyDown: (event) => { if (event.key === 'ArrowUp' && !open) {
                    event.preventDefault();
                    openNow();
                } },
            }, h('button', {
                ref: trigger, type: 'button', className: `bm-badge bm-badge--${variant}` + (open ? ' bm-badge--open' : ''),
                'aria-label': label, 'aria-expanded': open ? 'true' : 'false', 'aria-controls': open ? `bm-card-${uid}` : undefined,
                title: '百炼月额度 · 查看详情', onClick: openNow,
            }, view.mode === 'data'
                ? h(React.Fragment, null, h(UsageRing, { percent: view.percent, mode: 'data' }), h('span', { className: 'bm-badge__value' }, formatBadgePercent(view.percent)), h('span', { className: 'bm-badge__divider', 'aria-hidden': 'true' }), h('span', { className: 'bm-badge__caption' }, '月额度'))
                : h(React.Fragment, null, h(UsageRing, { percent: null, mode: view.mode }), h('span', { className: 'bm-badge__caption' }, view.mode === 'loading' ? '读取额度' : '额度离线'))));
            const positionedBadge = h('div', {
                style: dockPos.top !== null
                    ? { position: 'fixed', right: `${dockPos.right}px`, top: `${dockPos.top}px`, bottom: 'auto', zIndex: 900, pointerEvents: 'none' }
                    : { position: 'fixed', right: `${dockPos.right}px`, bottom: '4px', zIndex: 900, pointerEvents: 'none' },
            }, badge);
            // 仅当供应商无法识别时显示一条很小的诊断条；识别到非百炼供应商时保持安静隐藏。
            const unknownProvider = currentProvider === null || currentProvider === '';
            let diagText = '';
            if (unknownProvider) {
                try {
                    diagText = `BM v0.3.6 供应商未识别 dom=${String(readDomProvider())} svc=${String(currentProvider)} ids=${bailianIds.length} theme=${String(document.body.getAttribute('data-dsh-claude-model'))} official=${document.querySelectorAll('[data-provider-id]').length} seat=${document.querySelectorAll('.dsh-claude-model-seat').length} mount=${mountStatus}`;
                    window.localStorage.setItem('dsh-bailian-meter:strip', diagText);
                }
                catch {
                    diagText = 'BM v0.3.6 供应商未识别（诊断读取失败）';
                }
            }
            const debugStrip = unknownProvider ? h('div', {
                'data-bm-diag': '1',
                style: {
                    position: 'fixed', top: '2px', left: '50%', transform: 'translateX(-50%)', zIndex: 99999,
                    maxWidth: '92vw', padding: '2px 7px', borderRadius: '4px', background: 'rgba(17,17,17,0.82)',
                    color: '#9cff9c', font: '10px/1.4 Consolas, monospace', whiteSpace: 'nowrap', overflow: 'hidden',
                    textOverflow: 'ellipsis', pointerEvents: 'none',
                },
            }, diagText) : null;
            if (!bailianActive) {
                if (debugStrip === null)
                    return null;
                return typeof document !== 'undefined' ? createPortal(debugStrip, document.body) : debugStrip;
            }
            return typeof document !== 'undefined'
                ? createPortal(h(React.Fragment, null, positionedBadge, card, debugStrip), document.body)
                : h(React.Fragment, null, positionedBadge, card, debugStrip);
        }
        const CSS = `
.bm-slot, .bm-popover {
  --bm-ink: #382d26;
  --bm-ink-soft: #716257;
  --bm-ink-muted: #8a796c;
  --bm-accent: #d16849;
  --bm-accent-deep: #a64d35;
  --bm-paper: #fbf8f3;
  --bm-paper-edge: #eadfd4;
  --bm-track: #eadfd4;
}
.bm-slot {
  position: relative;
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  vertical-align: middle;
  font-family: "Avenir Next", "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
  line-height: 1.4;
  text-align: left;
  isolation: isolate;
}
.bm-slot *, .bm-slot *::before, .bm-slot *::after, .bm-popover *, .bm-popover *::before, .bm-popover *::after { box-sizing: border-box; }
.bm-slot button, .bm-popover button { font-family: inherit; -webkit-appearance: none; appearance: none; cursor: pointer; }
.bm-slot button:disabled, .bm-popover button:disabled { cursor: default; }
.bm-sr { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
.bm-badge {
  display: inline-flex; align-items: center; gap: 5px; height: 24px; padding: 1px 9px 1px 3px;
  color: var(--bm-ink); background: linear-gradient(180deg, #faf6f0 0%, #f3ebe2 100%);
  border: 1px solid rgba(132, 98, 76, 0.22); border-radius: 999px;
  box-shadow: 0 4px 14px -6px rgba(82, 55, 39, 0.28), 0 1px 3px rgba(82, 55, 39, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.72);
  font-size: 11px; font-weight: 600; line-height: 1; white-space: nowrap;
  transition: transform 160ms ease, border-color 160ms ease, box-shadow 180ms ease, background-color 180ms ease;
}
.bm-badge:hover, .bm-badge--open { border-color: rgba(180, 94, 66, 0.46); transform: translateY(-1px); box-shadow: 0 6px 16px -8px rgba(114, 66, 43, 0.44), inset 0 1px 0 rgba(255, 255, 255, 0.8); }
.bm-badge:active { transform: translateY(0); }
.bm-badge:focus-visible { outline: 2px solid #b95f44; outline-offset: 2px; }
.bm-badge__value { min-width: 22px; font-variant-numeric: tabular-nums; font-size: 11.5px; letter-spacing: -0.015em; color: #5e3a2c; }
.bm-badge__divider { width: 1px; height: 10px; background: rgba(112, 79, 60, 0.2); }
.bm-badge__caption { color: var(--bm-ink-soft); font-weight: 500; font-size: 10.5px; letter-spacing: 0.035em; }
.bm-badge--loading .bm-badge__caption, .bm-badge--unavailable .bm-badge__caption { padding-right: 3px; }
.bm-badge--unavailable { background: linear-gradient(180deg, #f6f1ea 0%, #ede6dd 100%); }
.bm-ring { flex: 0 0 auto; overflow: visible; width: 18px; height: 18px; }
.bm-ring__fill { transform: rotate(-90deg); transform-origin: 12px 12px; transition: stroke-dashoffset 520ms cubic-bezier(0.22, 0.8, 0.32, 1); }
.bm-ring__spin { transform-origin: 12px 12px; animation: bm-spin 1.45s linear infinite; }
.bm-ring-fallback { display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; border-radius: 50%; background: #ede1d5; color: #9c624a; font: 600 10px/1 Georgia, serif; }
.bm-popover {
  position: fixed; left: 0; top: 0; z-index: 2147483647; width: 356px; max-width: calc(100vw - 32px); max-height: calc(100vh - 24px);
  transform-origin: 20px 100%; animation: bm-pop-in 210ms cubic-bezier(0.2, 0.8, 0.2, 1) both;
  color: var(--bm-ink); font-family: "Avenir Next", "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
}
.bm-card {
  position: relative; overflow-x: hidden; overflow-y: auto; max-height: inherit; overscroll-behavior: contain; padding: 22px 22px 16px;
  background: radial-gradient(120% 75% at 100% 0%, rgba(232, 157, 121, 0.17) 0%, rgba(232, 157, 121, 0) 52%), linear-gradient(165deg, #fdfbf7 0%, var(--bm-paper) 46%, #f7f1e9 100%);
  border: 1px solid rgba(135, 103, 81, 0.23); border-radius: 22px;
  box-shadow: 0 28px 64px -24px rgba(67, 45, 31, 0.45), 0 12px 24px -16px rgba(78, 48, 30, 0.22), inset 0 1px 0 rgba(255, 255, 255, 0.88);
  font-size: 13px; line-height: 1.5;
}
.bm-card::before { content: ""; position: absolute; inset: 0; pointer-events: none; border-radius: inherit; box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.26); }
.bm-card__header { position: relative; display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.bm-identity { display: flex; align-items: center; gap: 10px; min-width: 0; }
.bm-identity__mark { display: inline-flex; align-items: center; justify-content: center; width: 34px; height: 34px; flex: 0 0 auto; border-radius: 11px; color: #a95339; background: linear-gradient(145deg, #f9e1d4, #f2d2c0); border: 1px solid rgba(190, 112, 81, 0.18); box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.75); }
.bm-identity__title { color: #34261f; font-family: "Iowan Old Style", "Palatino Linotype", "Noto Serif SC", "Source Han Serif SC", "Songti SC", Georgia, serif; font-size: 17px; font-weight: 700; letter-spacing: 0.01em; line-height: 1.15; }
.bm-identity__kicker { display: flex; align-items: center; gap: 5px; margin-top: 5px; color: #8a6e5e; font-size: 9px; font-weight: 700; letter-spacing: 0.13em; line-height: 1; }
.bm-identity__kicker span { opacity: 0.62; }
.bm-status { display: inline-flex; align-items: center; gap: 5px; padding: 4px 8px; border-radius: 999px; border: 1px solid transparent; font-size: 10px; font-weight: 600; line-height: 1.2; letter-spacing: 0.04em; white-space: nowrap; }
.bm-status__dot { width: 5px; height: 5px; border-radius: 50%; background: currentColor; box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.35); }
.bm-status--live { color: #687956; background: #edf1e6; border-color: #dce5ce; }
.bm-status--loading { color: #8d633c; background: #fbf0dd; border-color: #f0dfc4; }
.bm-status--loading .bm-status__dot { animation: bm-breathe 1.35s ease-in-out infinite; }
.bm-status--stale { color: #8f6034; background: #fbf0df; border-color: #efdcc2; }
.bm-status--error { color: #8e5a4a; background: #f6e8e0; border-color: #ecd6c9; }
.bm-overview { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; margin-top: 22px; }
.bm-usage { min-width: 0; }
.bm-usage__label, .bm-remaining__label, .bm-fact__label { display: block; color: var(--bm-ink-soft); font-size: 11px; font-weight: 500; letter-spacing: 0.035em; }
.bm-usage__value { display: flex; align-items: baseline; margin-top: 1px; color: #33241c; font-family: "Iowan Old Style", "Palatino Linotype", Georgia, "Noto Serif SC", serif; font-size: 54px; font-weight: 500; line-height: 1.04; letter-spacing: -0.045em; font-variant-numeric: tabular-nums lining-nums; }
.bm-usage__unit { margin-left: 4px; color: #b05b40; font-size: 23px; font-weight: 500; letter-spacing: -0.025em; }
.bm-remaining { display: flex; flex-direction: column; align-items: flex-end; padding-bottom: 7px; }
.bm-remaining__value { margin-top: 2px; color: #635248; font-family: "Iowan Old Style", "Palatino Linotype", Georgia, "Noto Serif SC", serif; font-size: 20px; font-weight: 500; line-height: 1.2; letter-spacing: -0.015em; font-variant-numeric: tabular-nums; }
.bm-remaining__unit { margin-left: 2px; color: #8e796b; font-size: 12px; }
.bm-progress { height: 7px; margin-top: 15px; overflow: hidden; border-radius: 999px; background: #ece1d6; box-shadow: inset 0 1px 2px rgba(105, 72, 51, 0.08); }
.bm-progress__fill { display: block; height: 100%; min-width: 0; border-radius: inherit; background: linear-gradient(90deg, #e5a182 0%, #d77b5c 56%, #c86447 100%); box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.28); transition: width 560ms cubic-bezier(0.22, 0.8, 0.32, 1); }
.bm-progress__scale { display: flex; justify-content: space-between; margin-top: 5px; color: #9a8778; font-size: 9px; font-weight: 500; line-height: 1; font-variant-numeric: tabular-nums; }
.bm-facts { display: grid; grid-template-columns: 1fr 1fr; gap: 0; margin-top: 16px; padding-top: 15px; border-top: 1px solid #eee3d8; }
.bm-fact { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.bm-fact--second { padding-left: 16px; border-left: 1px solid #eee3d8; }
.bm-fact__value { margin-top: 2px; color: #47372d; font-size: 13px; font-weight: 650; line-height: 1.4; letter-spacing: 0.005em; }
.bm-fact__meta { margin-top: 1px; color: #8b786b; font-size: 10px; line-height: 1.45; font-variant-numeric: tabular-nums; white-space: nowrap; }
.bm-inline-warning { display: flex; align-items: flex-start; gap: 7px; margin-top: 12px; padding: 8px 10px; border-radius: 10px; background: #fbf0df; color: #805a3a; font-size: 10.5px; line-height: 1.5; }
.bm-inline-warning__mark { display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto; width: 14px; height: 14px; margin-top: 1px; border-radius: 50%; background: #e8cda6; color: #7c502c; font: italic 700 9px/1 Georgia, serif; }
.bm-footer { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 16px; padding-top: 13px; border-top: 1px solid #eee3d8; }
.bm-button { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 13px; border-radius: 10px; font-size: 11.5px; font-weight: 600; line-height: 1; white-space: nowrap; transition: background-color 150ms ease, transform 150ms ease, box-shadow 150ms ease; }
.bm-button--primary { color: #fffaf4; background: #a94f36; border: 1px solid rgba(117, 49, 29, 0.42); box-shadow: 0 3px 8px -4px rgba(112, 52, 31, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.15); }
.bm-button--primary:hover:not(:disabled) { background: #96452f; transform: translateY(-1px); box-shadow: 0 5px 12px -5px rgba(112, 52, 31, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.12); }
.bm-button--primary:active:not(:disabled) { transform: translateY(0); background: #883e2a; }
.bm-button--primary:focus-visible, .bm-link:focus-visible { outline: 2px solid #b35f45; outline-offset: 2px; }
.bm-button--primary:disabled { opacity: 0.74; }
.bm-icon--spin { display: inline-flex; animation: bm-spin 0.9s linear infinite; }
.bm-link { display: inline-flex; align-items: center; gap: 4px; padding: 5px 2px; border-radius: 5px; color: #994d36; font-size: 11.5px; font-weight: 600; line-height: 1.2; letter-spacing: 0.01em; text-decoration: none; transition: color 150ms ease; }
.bm-link span { font-size: 13px; line-height: 1; transition: transform 150ms ease; }
.bm-link:hover { color: #733825; }
.bm-link:hover span { transform: translate(1px, -1px); }
.bm-footer__note { color: #8b786b; font-size: 10px; letter-spacing: 0.02em; }
.bm-desktop { display: flex; align-items: center; justify-content: space-between; gap: 14px; margin-top: 13px; padding-top: 12px; border-top: 1px solid #eee3d8; }
.bm-desktop__copy { min-width: 0; }
.bm-desktop__title { color: #47372d; font-size: 12px; font-weight: 650; line-height: 1.3; }
.bm-desktop__hint { margin-top: 2px; color: #8b786b; font-size: 10px; line-height: 1.45; }
.bm-desktop__error { margin-top: 3px; color: #9a4d36; font-size: 10px; line-height: 1.45; overflow-wrap: anywhere; }
.bm-switch { position: relative; flex: 0 0 auto; box-sizing: border-box; width: 36px; height: 20px; padding: 2px; border: 0; border-radius: 999px; background: #d9cbbf; cursor: pointer; transition: background-color 160ms ease; }
.bm-switch--on { background: #d16849; }
.bm-switch:disabled { opacity: 0.6; cursor: default; }
.bm-switch:focus-visible { outline: 2px solid #b35f45; outline-offset: 2px; }
.bm-switch__thumb { display: block; width: 16px; height: 16px; border-radius: 50%; background: #fffaf4; box-shadow: 0 1px 3px rgba(62, 38, 23, 0.3); transition: transform 160ms ease; }
.bm-switch--on .bm-switch__thumb { transform: translateX(16px); }
.bm-loading-copy { margin: 16px 0 0; color: #7e6d61; font-size: 11px; text-align: center; }
.bm-skeleton { margin-top: 25px; }
.bm-skeleton__caption { width: 66px; height: 9px; border-radius: 6px; background: #ece1d5; }
.bm-skeleton__number { width: 132px; height: 47px; margin-top: 12px; border-radius: 12px; background: #ece1d5; }
.bm-skeleton__bar { height: 7px; margin-top: 20px; border-radius: 999px; background: #ece1d5; }
.bm-skeleton__details { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 24px; padding-top: 16px; border-top: 1px solid #eee3d8; }
.bm-skeleton__details > div { display: flex; flex-direction: column; gap: 8px; }
.bm-skeleton__details span { height: 9px; border-radius: 6px; background: #ece1d5; }
.bm-skeleton__details span:first-child { width: 42px; }
.bm-skeleton__details span:last-child { width: 92%; height: 11px; }
.bm-skeleton__caption, .bm-skeleton__number, .bm-skeleton__bar, .bm-skeleton__details span { background-image: linear-gradient(100deg, #ece1d5 0%, #f7f0e8 42%, #ece1d5 82%); background-size: 220% 100%; animation: bm-shimmer 1.6s ease-in-out infinite; }
.bm-empty { display: flex; flex-direction: column; align-items: flex-start; margin-top: 22px; }
.bm-empty__mark { display: inline-flex; align-items: center; justify-content: center; width: 46px; height: 46px; border-radius: 15px; background: linear-gradient(145deg, #fae8de, #f3d7c6); border: 1px solid #ecd0be; color: #b36247; box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.68); }
.bm-empty__title { margin-top: 13px; color: #3e2d24; font-family: "Iowan Old Style", "Palatino Linotype", Georgia, "Noto Serif SC", "Songti SC", serif; font-size: 19px; font-weight: 700; line-height: 1.35; }
.bm-empty__copy { margin: 6px 0 0; color: #6d5a4e; font-size: 12px; line-height: 1.7; }
.bm-empty__hint { margin: 11px 0 0; padding: 8px 10px; border-radius: 9px; background: rgba(235, 223, 211, 0.4); color: #826d5e; font-size: 10.5px; line-height: 1.65; }
@keyframes bm-pop-in { from { opacity: 0; transform: translateY(6px) scale(0.972); } to { opacity: 1; transform: translateY(0) scale(1); } }
@keyframes bm-spin { to { transform: rotate(360deg); } }
@keyframes bm-breathe { 0%, 100% { opacity: 0.45; } 50% { opacity: 1; } }
@keyframes bm-shimmer { 0% { background-position: 120% 0; } 100% { background-position: -100% 0; } }
@media (prefers-reduced-motion: reduce) {
  .bm-badge, .bm-progress__fill, .bm-ring__fill, .bm-link span, .bm-switch, .bm-switch__thumb { transition: none; }
  .bm-popover, .bm-ring__spin, .bm-status--loading .bm-status__dot, .bm-skeleton__caption, .bm-skeleton__number, .bm-skeleton__bar, .bm-skeleton__details span, .bm-icon--spin { animation: none; }
}
`;
        const ReactAny = React;
        class MeterBoundary extends ReactAny.Component {
            constructor() {
                super(...arguments);
                this.state = { failed: false };
            }
            static getDerivedStateFromError() { return { failed: true }; }
            componentDidCatch(error, info) {
                var _a;
                const componentStack = info && typeof info === 'object' && 'componentStack' in info ? String(info.componentStack) : '';
                reportDiag('render-error', {
                    error: error instanceof Error ? ((_a = error.stack) !== null && _a !== void 0 ? _a : error.message) : String(error),
                    componentStack: componentStack.slice(0, 1500),
                });
            }
            render() {
                if (this.state.failed)
                    return null;
                return this.props.children;
            }
        }
        return {
            inject: ['slots', 'remote'],
            apply(ctx) {
                var _a, _b, _c, _d, _e;
                ctxRef = ctx;
                mountReady = Promise.resolve().then(() => ctx.remote.$mount(REMOTE)).then((value) => {
                    mountStatus = 'ok';
                    reportDiag('remote-mounted', { ok: true });
                    return value;
                }).catch((error) => {
                    mountStatus = `failed:${error instanceof Error ? error.message : String(error)}`.slice(0, 90);
                    reportDiag('remote-mount-failed', { message: error instanceof Error ? error.message : String(error) });
                    return undefined;
                });
                const onWindowError = (event) => {
                    reportDiag('window-error', { message: event.message, filename: event.filename, line: event.lineno, column: event.colno, stack: event.error instanceof Error ? event.error.stack : undefined });
                };
                const onUnhandled = (event) => {
                    var _a;
                    const reason = event.reason;
                    reportDiag('unhandled-rejection', { reason: reason instanceof Error ? ((_a = reason.stack) !== null && _a !== void 0 ? _a : reason.message) : String(reason) });
                };
                window.addEventListener('error', onWindowError);
                window.addEventListener('unhandledrejection', onUnhandled);
                let applyInfo = {};
                try {
                    applyInfo = {
                        slots: !!((_a = ctx.get('slots')) !== null && _a !== void 0 ? _a : ctx.slots),
                        uiSession: !!((_b = ctx.get('uiSession')) !== null && _b !== void 0 ? _b : ctx.uiSession),
                        modelDirectories: !!((_c = ctx.get('modelDirectories')) !== null && _c !== void 0 ? _c : ctx.modelDirectories),
                        remoteService: !!((_d = ctx.get('remote.bailianMeter')) !== null && _d !== void 0 ? _d : ctx.remote),
                        domProvider: readDomProvider(),
                    };
                }
                catch (error) {
                    applyInfo = { error: String(error) };
                }
                reportDiag('apply', applyInfo);
                ctx.effect(() => () => {
                    window.removeEventListener('error', onWindowError);
                    window.removeEventListener('unhandledrejection', onUnhandled);
                    ctxRef = null;
                });
                const slots = (_e = ctx.get('slots')) !== null && _e !== void 0 ? _e : ctx.slots;
                if (slots !== undefined) {
                    // shell.overlay 是 DSH 官方提供给插件的全窗口常驻浮层插槽，不受 composer.dock 的 variant === 'composer' 条件限制。
                    ctx.effect(() => slots.inject('shell.overlay', () => slots.register({ name: 'shell.overlay', id: 'bailian-meter', order: 50 }, function BailianMeter() { return h(MeterBoundary, null, h(Meter)); })), 'bailian-meter: shell overlay');
                }
                ctx.effect(() => {
                    if (typeof document === 'undefined')
                        return () => { };
                    const style = document.createElement('style');
                    style.id = 'dsh-bailian-meter-style';
                    style.dataset.plugin = PACKAGE;
                    style.textContent = CSS;
                    document.head.appendChild(style);
                    return () => style.remove();
                });
            },
        };
    },
});
