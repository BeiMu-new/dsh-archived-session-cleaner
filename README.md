# DSH 已归档会话清理器 / Archived Session Cleaner

[简体中文](#zh) · [English](#en)

<a id="zh"></a>
## 简体中文

面向 DeepSeek Harness（DSH）的外部插件。它只使用公开扩展点，不修改 DSH 本身；在已归档会话的右键菜单中提供“删除已归档会话…”和“批量删除已归档会话…”，先列出可核对的活动，再永久删除所选会话及明确勾选的关联数据。要求 DSH `0.3.0-rc.4`，界面与提示提供中文和英文。

### 安装（1.3.0）

从 npm 安装 `dsh-archived-session-cleaner@1.3.0`，或在插件管理/`plugin_manager.install_bundle` 中指定同一规格。也可固定 Git 标签：

```text
github:BeiMu-new/dsh-archived-session-cleaner#v1.3.0
```

长期部署建议固定完整提交号。仓库根目录就是 bundle，无需构建。插件在 Host 本机进程内运行；只安装您信任的来源。v1.2.0 仍保留在 npm 与 GitHub Releases，便于回退。

### 工作区限定的批量清理（最高优先级）

在某个工作区的**已归档会话**右键菜单中选择“批量删除已归档会话…”。选择器只列出注册表认定属于该工作区的已归档会话，标题栏显示“工作区范围：…”。它不再提供跨工作区的全局列表。批量复核清单和后台任务都会再次核验：

- 列表请求必须带 `workspaceId`；Host 按 `workspaceRegistry.list()` 中的规范 ID 以及 `workspace.sessionIds` 过滤，不使用可伪造的标题或路径。
- 复核请求中的任何非本工作区/未归档会话都会被拒绝（`WORKSPACE_SCOPE`），不会悄悄换成全局清单。
- 保存任务时重新核验全部选择；真正删除每个会话前再次核验它仍属于任务的工作区且仍已归档。否则该目标失败为 `WORKSPACE_SCOPE`，不触碰其他工作区。

选择器可按标题、工作区或 ID 后缀搜索，按最近活动（7/30/90 天）筛选，并按“有已跟踪产物”“有待复核标记”筛选。这两个标记来自清理器自己的观察账本中的跟踪项、争议/待定指纹或已过期快照，属于快速筛选信号，不等于完整扫描结果。可按当前筛选结果的序号范围勾选，也可逐项或全选当前显示项。行内显示短 ID、日期与标记。

### 持久批量任务

最终确认后，浏览器只提交一次创建请求。Host 将任务原子写入 `<DSH_HOME>/archived-session-cleaner/jobs/<uuid>.json`，旋即返回；任务在后台按会话顺序处理。每个目标有 `queued`、`processing`、`completed`、`failed`，整体为 `queued`、`running`、`completed`、`completed_with_warnings` 或 `failed`。界面显示工作区、整体状态、各类计数、每会话标题/所选操作数/状态/错误码或警告。

关闭对话框、刷新页面或重启 DSH 都不会丢掉队列：重新打开此工作区的批量窗口会自动发现活动任务并恢复进度；对话框也显示“转到后台继续”。重启时先前处于 `processing` 的目标会重新排队。删除按目标幂等：若上次已退休会话记录，重试返回 `alreadyDeleted` 且不重复计数。单个目标失败不会跳过后续目标。明确的失败会保留在任务清单；中断的当前目标会自动续做。终态任务保留约 7 天供查看，然后由启动清理移除。

Host 逐会话重新生成计划，只执行仍存在且未禁用的不透明项目 ID。每个文件/目录操作再次核对指纹或完整目录摘要，附件在删除每个实际存在的对象前检查引用。任务内**跨会话去重**：

- 同一路径在一个清单中只出现一次，标记为 N 个所选会话共用；合并后仍保留保守的默认选择规则。
- 同一个附件或任务只作为一个合并项呈现；附件在所有所选引用会话都完成后仅移除一次，后续目标发现对象已不存在时不算失败或额外计数。若某个引用会话仍然保留，附件继续受保护。
- 同一插件只作为一个条目、由主会话目标处理一次。插件始终不会自动选中。
- 同一文件若有多个不同的原版恢复候选，或所选会话对同一路径的移除/恢复动作冲突，则整项禁用并报告一次 `RESTORE_CONFLICT`。可在单会话复核中自行决定，绝不会批量覆盖。

普通未合并项的计数、警告与原版相同；共享对象不会因每个会话各报一次而夸大“已移除”数量，也不会把已由另一所选会话移除的对象报成“项目已更改”。

### 增量附件索引与可见进度

索引缓存保存每个日志已消费到的**压缩帧字节边界**（v2 条目含 `offset`、累计附件摘要、是否到达完整 EOF）。启动预热或活动日志增长时，只读取该边界之后的字节并解码完整的新帧；不重新解压整份日志。若末尾是仍在写入的不完整帧，不推进边界、不把该日志视为已核对，相关附件继续显示“检查中”并受保护；下次查询或增长后再从同一边界重试。

批量窗口显示索引进度条、已检查/总数、待完成日志数与“末尾帧不完整”的数量。扫描经过 24 帧会让出事件循环；可在对话框按“暂停索引/继续索引”在当前帧边界暂停和恢复。这里使用协作式主线程扫描，不是 Worker 线程。

### 快照策略

旧版默认设置保持向后兼容：文件工具首次修改已存在文件前尽量捕获原版。现在可在批量窗口的“快照与索引设置”配置：

- 是否保留修改前快照（关闭只停止新捕获，旧快照仍受过期策略管理）；
- 单文件大小上限（默认 32 MiB）与每会话总量上限（默认 256 MiB）；
- 闲置快照过期天数（默认 30 天）。账本最后更新早于期限的会话，其快照目录会被清理，账本保留说明；启动和设置变更时检查，运行中每 6 小时再检查；
- 排除的敏感文件名/路径模式（默认包括 `.env`、`*.pem`、`*.key`、`.ssh`、`.aws`、`.npmrc`、`.git-credentials` 等）；匹配路径任一段或文件名，排除项不会捕获；
- 可选的加密快照：使用 AES-256-GCM；每个安装随机生成的 32 字节密钥作为 DSH Credentials 的不透明 grant 记录保存（键 `archived-session-cleaner/snapshot-key-v1`），不进入设置或工作区。凭据服务不可用时复选框禁用，新的捕获会安全跳过而不会写明文。该模式保护静态快照文件，安全性仍取决于本机 DSH Credentials 存储。

旧版已捕获的明文快照保留原格式，只有新捕获在开启后加密；恢复时按账本中的格式读取。恢复仍只对当前指纹与最后观察一致的修改文件提供，默认未勾选。未捕获、敏感排除、超限、过期或之后又变化的原版不可恢复；这不妨碍删除，但不会假装可撤销。

### 更广的变化发现（尽力而为）

保留所有文件工具意图和 DSH 原生 Git 工作区摘要。插件启用期间还为会话的 Shell 工具（名称含 bash/pwsh/powershell/shell/terminal）在有界预算内做前/后工作区元数据扫描：默认最多 12,000 项、1.8 秒，跳过 `.git`，不跟随符号链接，不读取内容；预算不足就跳过本次观察，绝不阻塞工具分派。

- 前后比较发现的新普通文件作为“已跟踪”的新建证据；已有文件发生变化的只有指纹，没有完整原版字节，因此标为修改但保留，不提供恢复。
- **新建目录**单独标为“生成的文件夹”，默认不勾选。只有完整子树摘要（包括所有后代文件名/类型/大小/mtime/ctime/mode）与观察到的一致时，勾选后才会递归移除；新文件、改写或任何不确定变化都会使该项禁用为“之后又被更改”。
- 仅观察工具调用返回前的同步副作用。后台作业、脱离工具后继续运行的进程、工作区之外、被忽略的 `.git` 内部、超出预算的树以及没有观察到的写入仍可能缺失。Shell 观察是补充证据，不是全知监控，也不会撤销外部影响。

### 派生索引核对

删除会话日志、投影缓存行并解除工作区/归档登记后，Host 尝试核对派生状态：

- 投影存储若提供 `get`，确认目标行读回为空；
- 若运行版本有 `sessionQuery.searchSessions`，立即发起一次很小的搜索以驱动 DSH 自带的 SQLite 懒核对（它会删除源已不存在的索引行）。不直接改数据库。
- 结果随目标保存：`reconciled`、`not-present`、`pending`、`verified`、`unverified` 等。搜索仍待核对、超时/失败或投影无法读回验证时添加 `RECONCILIATION_PENDING` 警告，并把任务标为“完成但有警告”，不会谎称索引已验证。

### 始终删除 / 可选删除

成功退休会话时总会移除其持久日志及 DSH 会话目录、投影缓存行、工作区和归档登记，以及该会话私有的观察账本与快照。即使没有选择可选项目也会删除会话本身。

可选项目仍按新建文件、工作区之外、需要核对、修改过的原有文件、子代理/子会话、定时任务、附件、插件分组。新普通文件与已证明专用的附件可默认勾选；工作区之外、之后又被更改、共享附件、正在执行的任务及所有插件默认不选或禁用。恢复是显式选择，修改过的原有文件不会整文件自动删除。附件仅在没有其他保留会话引用时移除；文件附件同时处理名称别名与规范对象。子会话使用相同生命周期与指纹准入。正在执行的任务只禁用。

浏览器只提交不透明 ID；Host 从不信任浏览器提供的路径。未知/过时 ID 被忽略。驻留会话需要插件捕获到释放句柄；未捕获时返回 `SESSION_LIVE`，只要求重启一次，预览仍只读。

### 重要限制

- **不能恢复从未捕获的原版，也不能撤销外部影响。** 已发送邮件、上传数据、远程 API 修改、其他机器上的变化，以及未观察到的本地写入都不在本地清理器能力内。
- 旧归档只有历史证据，没有其原版字节；Shell 的前/后元数据扫描也不是完整审计或文件监视器。
- DSH 接缝随版本变化。本版在 `0.3.0-rc.4` 构建并验证，使用 `webServer`、`workspaceRegistry`、`sessionPersistence`、`agents` 和可选 `workspaceChanges`、`schedule`、`storageDomain`、`pluginManager`、`sessionQuery`、`credentials`。兼容性冒烟测试随包提供，但升级 DSH 后仍应重新检查。
- 清理器自移除是分阶段的：写入 `pending-self-removal.json`，定时卸载后移除自己的目录和私有数据。其私有根之外不触碰；其他插件文件保留。
- 部分失败会保留真实错误并让可重试的会话记录继续存在；已移除的可选项目下次不会重复出现。已移除目标的幂等重试计为完成而非新增删除。
- 不注册模型可调用的删除工具；仅认证的同源浏览器路由可删除。关闭/移除 bundle 不会撤销已完成的删除。

### 实现、测试与验证

- `index.js`：同源认证路由、Agent 句柄与生命周期准入、实际删除与恢复、投影/搜索核对、自移除。
- `lib/inventory.js`：证据合并、工作区范围、去重清单、指纹、文件/目录/附件操作、Shell 有界扫描。
- `lib/jobs.js`：原子持久任务清单、顺序后台队列、状态、重启恢复、每目标结果与记账。
- `lib/refindex.js` + `lib/mine.js`：v2 增量帧扫描、暂停/恢复、进度、不完整尾帧保护、逻辑日志读取。
- `lib/policy.js` + `lib/ledger.js`：策略与敏感排除、明文/凭据密钥加密快照、过期与账本。
- `client.js`：本地化单会话与工作区批量界面、任务轮询/恢复、索引进度与控制、快照设置、日期/标记筛选与范围选择。
- `test/*.test.js`：15 个 `node:test` 用例，覆盖策略/加密/过期、增量帧与不完整索引、生成目录、工作区边界、跨会话去重、恢复冲突、删除会计与幂等、自移除、队列失败区分、持久中断恢复、派生索引警告和发布元数据/接口契约。`npm test` 不需要第三方依赖；`.github/workflows/ci.yml` 在 Node 24 上运行校验并检查打包内容/版本。

1.3.0 在当前 DSH 实例刷新后实际打开 QWP复审-workspace 的批量窗口：显示该工作区 17 个已归档会话（全局注册表当时 112 个，未混入其他工作区），索引为“就绪 · 已检查 218 份日志”，筛选、范围选择、快照折叠区及工作区范围标签正常渲染。完整删除/恢复/失败/重启和去重语义由一次性测试夹具验证；没有为发布验证删除任何真实用户会话。1.2.0 的 9 个真实归档清理记录仍见 GitHub `v1.2.0` Release：它们均已核对移除，未归档活动会话保留。

---

<a id="en"></a>
## English

An external DeepSeek Harness (DSH) plugin. It uses public extension points without modifying DSH and adds **Delete archived session…** and **Batch delete archived sessions…** to archived conversations. Both show a review first, then permanently remove selected conversations and only the optional related items you explicitly choose. Requires DSH `0.3.0-rc.4`; UI and messages are localized in Chinese and English.

### Installation (1.3.0)

Install `dsh-archived-session-cleaner@1.3.0` from npm, or use that spec with DSH's plugin manager / `plugin_manager.install_bundle`. A pinned Git tag is also supported:

```text
github:BeiMu-new/dsh-archived-session-cleaner#v1.3.0
```

Full commit pins are recommended for long-lived deployments. The repository root is the bundle; no build step is required. Plugins run in-process on your machine, so install only sources you trust. Version 1.2.0 remains available on npm and GitHub Releases for rollback.

### Workspace-scoped bulk cleanup (highest priority)

Choose **Batch delete archived sessions…** from an **archived row inside a workspace**. The picker lists only archived conversations that the registry accounts to that workspace and shows “Workspace scope: …”; there is no global cross-workspace picker. Review and background execution enforce the same boundary:

- Listing requires `workspaceId`. The Host filters by canonical `workspaceRegistry.list()` IDs and `workspace.sessionIds`, never by a spoofable title or path.
- Any session outside that workspace or not archived is rejected at review (`WORKSPACE_SCOPE`) instead of silently widening the list.
- Job creation revalidates every target. Immediately before deleting each target the Host checks again that it is still archived and belongs to the job's workspace; otherwise that target fails with `WORKSPACE_SCOPE` and nothing in another workspace is touched.

Search matches title, workspace label or ID suffix. Activity filters cover last 7/30/90 days; quick signals cover “with tracked artifacts” and “with review flags”, derived from tracked entries and contested/pending fingerprints or expired snapshots in the cleaner's own ledger, not from a complete inventory scan. Range selection adds positions in the displayed filtered list. Rows also show short ID, date, and signal tags.

### Durable bulk jobs

Final confirmation submits a create request, not the deletion work. The Host atomically persists `<DSH_HOME>/archived-session-cleaner/jobs/<uuid>.json` and returns promptly; a background worker processes sessions sequentially. Each target is `queued`, `processing`, `completed`, or `failed`; overall status is `queued`, `running`, `completed`, `completed_with_warnings`, or `failed`. The dialog shows workspace, overall status, counts, and every target's title, selected-action count, status and error codes or warnings.

Closing the dialog, refreshing the page, or restarting DSH does not lose the queue. Reopening this workspace's bulk window discovers an active job and resumes progress; **Continue in background** hides it without stopping it. On startup a target left in `processing` is requeued. Retirement is idempotent: a repeat after the record was removed returns `alreadyDeleted` without inflating counts. A failed target does not skip later targets. Definite failures remain recorded; only an interrupted current target is retried automatically. Terminal jobs remain visible for about seven days and are pruned at startup.

The Host rebuilds each session's plan and executes only opaque, still-enabled IDs. Fingerprints are checked again per file; a generated folder rechecks its complete digest; attachment cleanup observes actual existence. **Cross-session deduplication** in a job:

- One path appears once in a combined review and shows how many selected sessions share it; conservative default-selection rules still apply.
- One attachment or task appears once. All selected referring sessions cooperate so the attachment is physically removed only once; a target that finds it already gone is not a failure or an extra deletion. If any referencing session survives, the attachment stays protected.
- One plugin appears once and is handled by a single primary target. Plugins are never auto-selected.
- Multiple distinct original-version candidates for one modified file, or conflicting remove/restore actions across selected sessions, disable the whole entry with a single `RESTORE_CONFLICT`. Use single-session review to choose deliberately; bulk never overwrites it.

Ordinary unshared item accounting is unchanged. Shared objects are not counted repeatedly, and an object already removed by another selected session is not reported as a confusing changed-item warning.

### Incremental attachment index with visible progress

Cache entries are v2 and store the **compressed-frame byte boundary** already consumed (`offset`), cumulative attachment digests, and whether a complete scan reached EOF. Startup warm-up and growing live logs read only bytes after that boundary and decode complete appended frames. A partial trailing frame during an append is never consumed: the boundary stays before it, a newer disk identity does not match, and affected attachments remain “checking” and protected until a later lookup or growth completes the scan from that same boundary.

The bulk dialog shows a progress bar, checked/total logs, pending work and the number of logs with incomplete trailing frames. Scanning yields to the event loop every 24 frames. **Pause indexing / Resume indexing** stops and resumes at a frame boundary. This is cooperative work on the Host loop, not a Worker thread.

### Snapshot policy

Backwards-compatible defaults still capture an original before a file tool first modifies an existing regular file. Expand **Snapshot and indexing settings** in the bulk dialog to configure:

- keep pre-change snapshots (off stops new captures; old snapshots still follow expiry);
- per-file MiB and per-session total MiB limits (defaults 32 and 256);
- expiry days for abandoned snapshots (default 30). A ledger not updated within the cutoff loses its snapshot directory while its observation ledger stays explanatory. Expiry runs after startup/settings changes and every six hours;
- sensitive filename/path patterns (defaults include `.env`, `*.pem`, `*.key`, `.ssh`, `.aws`, `.npmrc`, `.git-credentials`, …). A matching basename or path segment is never captured;
- optional encrypted snapshots using AES-256-GCM. Each installation generates a random 32-byte key stored as an opaque grant in DSH Credentials (`archived-session-cleaner/snapshot-key-v1`), not in settings or a workspace. If the credentials service is unavailable the checkbox is disabled and new captures are safely skipped, never written as plaintext. This protects snapshot files at rest; its strength still depends on the local DSH Credentials store.

Old plaintext snapshots stay in their original format; only new captures are encrypted after opting in. Restore reads the format recorded in the ledger. Restore is still offered only when the snapshot exists and the current fingerprint matches the last observation, and remains unchecked. Never-captured, excluded, oversized, expired or subsequently changed originals cannot be restored; deletion still works but does not pretend to undo them.

### Broader best-effort discovery

File-tool intent tracking and native DSH Git workspace summaries remain. While enabled, the plugin also takes bounded pre/post workspace metadata scans around shell tools (names containing bash/pwsh/powershell/shell/terminal): default limits are 12,000 entries and 1.8 seconds, `.git` is skipped, symlinks are not followed, and file contents are never read. Exhausting a budget skips that observation and never blocks dispatch.

- New regular files found by comparison become tracked creation evidence. Existing files changed by a shell have metadata only, so they are reported as modified and kept, with no restore.
- **Newly created directories** are separate “generated folder” items, unchecked by default. They become selectable for recursive removal only after a complete subtree digest (all descendant names/types/size/mtime/ctime/mode) matches the observation. A late file, rewrite, or any uncertainty disables them as changed later.
- Only effects visible when the tool returns are observed. Background jobs, processes continuing after return, outside-workspace writes, ignored `.git` internals, trees beyond budget and entirely unobserved writes can be absent. This is supplementary evidence, not omniscient monitoring, and never reverses external effects.

### Derived-index verification

After deleting durable session data and the projection cache row, and detaching workspace/archive bookkeeping, the Host attempts to verify derived state:

- if projection storage exposes `get`, it reads the target back and requires absence;
- if this runtime has `sessionQuery.searchSessions`, it makes one tiny search to drive DSH's built-in lazy SQLite reconciliation, which removes rows whose source disappeared. It never edits the database directly;
- status is saved per target: `reconciled`, `not-present`, `pending`, `verified`, `unverified`, etc. A still-pending or failed search, timeout, or unreadable projection adds `RECONCILIATION_PENDING`, and the overall job becomes “completed with warnings”. The plugin never claims verification it could not perform.

### Always vs optional

Successful retirement always removes the durable log and its DSH session directory, projection cache row, workspace/archive registration, and that session's private ledger and snapshots. The conversation itself is deleted even if no optional item is selected.

Optional groups remain created files, outside-workspace files, review-needed items, modified existing files, subagents/children, scheduled tasks, attachments, and plugins. New regular files and proven exclusive attachments may be checked initially; outside paths, changed-later items, shared attachments, running tasks and every plugin are unchecked or disabled. Restore is explicit and a modified existing file is never deleted wholesale. Attachments are removed only when no other surviving session references them; file attachments include display-name aliases and canonical objects. Child sessions use the same lifecycle and fingerprint admission. Running tasks are only disabled.

The browser submits opaque IDs only; the Host never trusts browser paths. Unknown/stale IDs are ignored. A resident session needs a disposal handle captured by this plugin; if it was live before the plugin was loaded, deletion returns `SESSION_LIVE` asking for one restart, while preview remains read-only.

### Important limits

- **No restore for never-captured originals and no undo for external effects.** Sent email, uploaded data, remote API changes, another machine's state and unobserved local writes are outside a local cleaner.
- Old archives have historical evidence only, without original bytes. Shell pre/post metadata is not a complete audit or filesystem monitor.
- DSH seams are version-specific. Built and verified on `0.3.0-rc.4`, using `webServer`, `workspaceRegistry`, `sessionPersistence`, `agents` and optional `workspaceChanges`, `schedule`, `storageDomain`, `pluginManager`, `sessionQuery`, `credentials`. Compatibility smoke tests ship with the package, but recheck after every DSH upgrade.
- Self-removal is staged: write `pending-self-removal.json`, unregister on a timer, then erase only the cleaner's directory and private root. Files of other plugins remain.
- Partial failures are explicit. Real errors leave retryable records in place; optional items already removed do not return in a later plan. Idempotent retired-session retries count as completed, not as new deletions.
- No model-callable deletion tool is registered; only authenticated same-origin browser routes delete. Disabling/removing the bundle does not undo completed deletions.

### Implementation, tests and verification

- `index.js`: authenticated same-origin routes, Agent handles and lifecycle admission, deletion/restore, projection/search verification, self-removal.
- `lib/inventory.js`: evidence merge, workspace scope, deduplicated inventory, fingerprints, file/folder/attachment operations, bounded shell scans.
- `lib/jobs.js`: atomic durable manifests, sequential background queue, statuses, restart recovery, per-target accounting.
- `lib/refindex.js` + `lib/mine.js`: v2 incremental frame scanning, pause/resume, progress, incomplete-tail protection, logical log reads.
- `lib/policy.js` + `lib/ledger.js`: policy/sensitive exclusions, plaintext or credentials-key encrypted snapshots, expiry and ledger.
- `client.js`: localized single and workspace-batch UI, job polling/resume, index progress/control, snapshot settings, date/signal filters, range selection.
- `test/*.test.js`: 15 dependency-free `node:test` cases covering policy/encryption/expiry, incremental frames and incomplete indexes, generated folders, workspace boundary, cross-session dedupe, restore conflicts, deletion accounting/idempotency, self-removal, queue failure distinction, durable interrupted-job recovery, derived-index warnings, and release metadata/API contracts. `.github/workflows/ci.yml` runs validation on Node 24 and checks package contents/version.

Version 1.3.0 was opened live in the current DSH instance after a refresh: the QWP复审-workspace picker showed that workspace's 17 archived conversations (112 were in the global registry at the time, none from other workspaces mixed in), the index reported ready with 218 logs checked, and the scope tag, filters, range selection, snapshot disclosure and progress bar rendered correctly. Full deletion, restore, failure, restart and dedupe semantics were exercised with disposable fixtures; no real user conversation was deleted for release verification. Version 1.2.0's earlier authorized cleanup removed nine real archived review8787 conversations as recorded in its release; the unarchived active one was kept.
