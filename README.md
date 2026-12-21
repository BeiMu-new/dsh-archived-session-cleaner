# DSH 已归档会话清理器 / Archived Session Cleaner

[简体中文](#zh) · [English](#en)

<a id="zh"></a>
## 简体中文

这是一个面向 DeepSeek Harness（DSH）的外部插件。它只修改 DSH 的公开扩展点，不修改 DSH 本身。插件在已归档会话的右键菜单中增加“删除已归档会话…”，先展示可供核对的清理清单，再永久删除会话及您勾选的相关数据。

要求 DSH `0.3.0-rc.4`（本插件实际构建和测试的版本）。界面、错误提示与插件元数据均提供中文和英文。

### 安装

**从 npm 安装（推荐）。** 在 DSH 的 **插件** 页面安装 `dsh-archived-session-cleaner@1.2.0`；也可以让具有插件管理权限的 Agent 调用 `plugin_manager` 的 `install_bundle`，目标为 `dsh-archived-session-cleaner@1.2.0`。安装完成后确认 bundle 已启用。安装或更新第三方插件会在本机 DSH 进程中运行其代码，请只安装您信任的来源。

**直接从 GitHub 安装。** 本 DSH 版本也接受 Git 依赖规格，例如：

```text
github:BeiMu-new/dsh-archived-session-cleaner#v1.2.0
```

也可以使用完整提交号代替标签。用于长期部署时建议固定完整提交号；DSH 的 Git 更新功能要求完整 40 位提交号才能识别更新。仓库根目录就是 bundle 包目录，无需构建步骤或额外依赖。

**从本地源码安装。** 在 DSH 的插件管理中使用该插件目录的绝对路径，或让 Agent 将 `install_bundle` 的 `target` 设为该目录。安装位置是 DSH 当前 profile；关闭或移除 bundle 不会撤销已经完成的删除。

### 使用方法

1. 在侧边栏打开 **视图选项 → 全部对话（显示已归档）** 或 **仅显示已归档**，找到已归档的对话。
2. 打开该会话的 **…** 菜单，选择红色的 **删除已归档会话…**。
3. 等待核对对话框加载。对话框先列出随会话始终删除的内容，然后按类别列出可选项目：
   - **新建的文件**：在任意已注册 DSH 工作区内记录到的新文件。默认勾选。
   - **DSH 工作区之外的文件**：记录中位于已注册工作区之外的新建路径，显示完整路径，默认不勾选。
   - **需要核对**：对话写入之后又被更改、Git 观察结果不明确或受保护的项目。请先核对再勾选。
   - **此对话修改过的原有文件**：不会整文件自动删除。若有捕获的原版，勾选 **恢复** 会还原到对话前的内容；否则文件保持原样并显示为受保护。
   - **子代理与子会话**：由此对话派生的会话。子代理会话默认勾选；分叉等其他派生会话由您决定。
   - **定时任务**：涉及此对话的任务。正在执行的任务会被禁用。
   - **附件**：DSH 保存的附件副本。仅由此对话引用的附件默认勾选；仍被其他保留对话引用的共享副本受保护。
   - **此对话创建或安装的插件**：单独列出，**绝对不会自动选中**。只有明确勾选某个插件时才会移除它；不勾选清理器自身就会保留它。
4. 每个项目都有独立复选框，可任意多选。可使用分组复选框的三种状态或 **全选** 选择全部符合条件的可选项目。**清除选择** 会清除所有已勾选项，包括手动勾选的插件。所有自动选择路径都排除插件。
5. 检查确认按钮上的数量 **永久删除（已选 N 项）**，然后确认。未选择可选项目时按钮为 **永久删除（仅会话）**。在请求尚未发出时，点击 **取消**、按 Escape 或点击遮罩都会关闭对话框且不更改任何内容。
6. 成功后右下角显示绿色通知，列出完成数量，可手动关闭，也在 12 秒后自动消失。部分成功或警告通知会一直保留到您关闭。

### 批量删除

在任一已归档会话的右键菜单中选择 **批量删除已归档会话…**。批量选择器只列出已归档会话，可按标题、工作区或会话 ID 末尾搜索；可逐项勾选，也可用全选选择当前筛选结果。确认所选会话后，Host 会为这些会话生成一份合并的可选项目清单，仍按新建文件、修改过的原有文件、子会话、任务、附件和插件分组。相同规则继续适用：新文件默认勾选，修改过的原有文件只提供可选恢复，工作区之外的项目和插件默认不勾选；插件仍不能通过分组或全选自动选中。

最终确认后只需发出一次批量请求。Host 逐会话执行，并在删除每个会话前按该会话的最新状态重新校验选择；一个会话失败不会回滚或跳过其他会话。完成后显示成功总数，以及失败、跳过或警告的数量；部分完成的警告会保留到手动关闭。

### 性能与附件索引

1.2.0 修复了每次打开预览都解压所有其他会话日志来核对附件共享关系的问题。后台索引只保存每个日志提到的附件摘要，不复制聊天内容；缓存按日志路径、大小和修改时间复用，并持久化在 `<DSH_HOME>/archived-session-cleaner/attachment-references.json`。索引在插件启动后按小文件优先在后台增量建立，在压缩帧批次之间让出事件循环。预览和删除请求只查已建立的索引，不会等待重新扫描全部日志。

如果其他日志尚未完成索引，相关附件会显示“检查中”并保留，绝不会误当作专用附件删除；稍后重新打开对话框即可再次核对。已归档会话直接从本地持久日志读取；普通情况不再先执行一次完整的 DSH 重放校验。日志的解压、结果分析、脚本写入和附件引用索引是分开的：普通文件清理完全不依赖附件索引完成。

### 始终删除的内容

操作成功时，总会移除：

- 该会话保存的对话日志，以及其 DSH 自有会话目录内的文件。
- 投影缓存记录，以及该对话在 DSH 工作区和归档中的登记。
- 该会话私有的清理日志与本插件为它捕获的原版文件快照。

### 可选删除或恢复的内容

只有默认勾选或由您明确勾选时才处理：

- 在任意已注册 DSH 工作区内被记录为此对话新建的文件，受保护路径和之后又被更改的文件除外。
- 您在“工作区之外”或“需要核对”中明确勾选的文件。
- 仅由此对话引用的 DSH 附件对象。对于文件附件，同时删除显示名称别名与规范内容对象；共享副本始终保留。
- 勾选的子代理或子会话，以同样的安全检查移除它们的 DSH 文件与记录。
- 勾选的定时任务。删除会取消后续投递并移除任务历史；已经在执行的任务只禁用、不强制中断。
- 明确勾选的已安装插件：通过 DSH 的配置插件管理器卸载；若其本地源码目录属于该插件，还会在注销后移除该目录。清理器自身的移除需分阶段完成，见下文。

### 修改过的原有文件与恢复

插件不会自动删除整个原有文件。对于未来的对话，在文件工具第一次修改已存在的普通文件之前，Host 会把原版字节复制到该会话的私有快照中：单文件上限 32 MiB，每个会话总量上限 256 MiB。只有快照存在、且当前文件仍与该对话记录的最后状态一致时，才提供恢复。勾选恢复会用原版字节替换当前内容；它默认不勾选，也不会因为选择其他文件而被自动选中。

若文件后来又被修改、对话期间被删除、文件过大，或原版未成功捕获，则恢复不可用，项目显示为受保护。已经归档的老对话没有这些原版快照，因此其原有文件只显示为保留，不会提供误导性的恢复。删除或恢复中断时，私有快照会保留到操作可重试；成功后该会话的全部快照一并删除，不保留隐藏备份。

### 证据来源

Host 从两类证据生成一份清单，并在确认时重新生成清单、逐项校验浏览器提交的 ID：

- **未来的实时跟踪。** 插件启用期间，Host 观察 DSH 文件工具使用的文件系统写入/编辑/删除意图，以及每轮结束后 DSH 原生工作区变更摘要。直接文件工具写入会在操作前判断是新建还是修改原有文件；Git 可见的 shell 变更可从原生摘要合并。新观察保存在 `<DSH_HOME>/archived-session-cleaner/`，原版快照也位于这个私有目录，不写入您的工作区。
- **已记录的历史。** 对已归档对话，Host 只读取其持久日志，不把会话激活。它使用明确记录的结果：文件工具的 `Created file` / `Updated file`、成功的 `edit`、以及 `apply_patch` 的 A/M/D 状态。这些作为“来自历史记录”的可用证据。它还会读取日志中记录的附件引用，以及由工具成功安装插件的证据。
- **DSH 自有关系。** 子会话来自持久头部的 `parentSession`；定时任务来自实时 schedule 目录的 `involvedSessionIds`；已安装插件来自 profile 的依赖和 bundle 登记。

浏览器只提交不透明 ID。Host 不信任浏览器提供的路径：它重建清单，忽略未知或禁用的 ID，只执行新计划中仍存在的动作。文件 ID 包含当前指纹，因此若文件在预览与确认之间变化，就不再是原来选中的项目，会被保留。未勾选文件、受保护文件、共享附件以及无关 profile 数据都不会被移除。

### 重要限制与安全说明

- **尽力而为，不是万能撤销。** 任何本地清理器都无法撤销外部影响，例如已发送的邮件、已上传的数据、远程 API 变更，或改变另一台机器的命令。这些不在本功能范围内。若命令写入了未被观察到的路径，文件可能不会出现在清单中，插件不会靠猜测删除。
- **Shell 覆盖范围比文件工具窄。** 使用的原生 DSH 工作区摘要只观察 Git 可见变更。在非 Git 工作区中由 shell、脚本或绕过文件意图 Hook 和原生 Git 摘要的第三方工具创建的文件，可能不会作为文件记录。“未来的普通 DSH 文件工具写入”证据最强；对话框也明确说明列表来自已记录活动，不承诺全知全能。
- **已归档的旧对话只有历史证据。** 本插件没有捕获它们的原版文件，也无法可靠重建 DSH 没有以文件工具结果保留下来的 shell 副作用。
- **仅移除普通文件和符号链接。** 目录或被追踪到的受保护路径不会递归删除；删除文件后留下的空目录不会自动移除。工作区根目录、主目录/DSH 根、profile 安装位置和 DSH 安装位置都是受保护边界。
- **依赖此 DSH 版本的原生接口。** 本版本在 DSH `0.3.0-rc.4` 上验证，使用 `webServer`、`workspaceRegistry`、`sessionPersistence`、`agents`，以及可选的 `sessionQuery`、`workspaceChanges`、`schedule`、`storageDomain`、`pluginManager`，并用防御式集成 Shim 捕获 AgentRegistry 创建的句柄，以便在删文件前释放仍在内存中的已归档 Agent。升级 DSH 后应重新检查这些接缝。
- **已驻留 Agent 可能需要一次重启。** 如果会话在安装、启用或重载本插件版本之前已经存活，可能没有捕获到用于关闭的句柄；删除会以本地化提示拒绝，并只要求重启 DSH 一次。预览仍是只读的，普通冷会话不需要重启。测试中确实出现过这种正常拒绝，所有文件和记录均保持不变。
- **清理器自身的删除是分阶段进行的。** 移除其他被选插件通过 `pluginManager.removeBundle`，之后删除由对话编写的本地源码目录。若明确勾选清理器自身，它会写入待移除标记并在答复后安排注销；DSH 卸载插件后，清理器再移除自己的目录与私有数据。如果当次无法释放，下次启动会重试。在此之前清理器仍保持安装；默认不勾选则绝不会删除它。
- **共享数据受保护，不静默级联。** 仍存活或正在执行的子会话会被禁用；正在执行的任务会被禁用；仍被其他存活对话引用的附件会保留。如果共享附件所属的子会话被取消勾选，而附件本身被选中，Host 会在最终删除前按实际子会话选择重新核对引用，保留共享对象并报告警告，而不是破坏其他会话。
- **部分失败会明确报告。** 只有会话记录可以清除后才返回 HTTP 成功。已缺失或变化的项目通过 `skipped` 警告报告，而不会让会话永远无法删除。若在清除记录前发生真实文件系统、恢复或附件错误，归档会话会保留以便重试；已经移除的项目不会再次出现在下一次清单中。超时或连接中断会刷新列表并明确提示删除可能已经完成；对已移除项目的重试是幂等的。
- 不注册模型可调用的删除工具。删除只通过浏览器界面调用的同源、需要认证的 Host 路由完成。
- 关闭这个 bundle 会移除菜单、遮罩层和路由，但不会撤销已完成的删除，也不会删除无关数据。其私有观察目录是一次性的运行数据。

### 实现结构

- `index.js`：需要认证的同源单会话路由与 `/archived`、`/bulk-inventory`、`/delete-bulk` 批量路由、Agent 句柄释放、生命周期准入检查、会话记录清理、任务与插件编排、清理器分阶段自移除、失效归档引用修复。
- `lib/ledger.js`：私有日志、文件指纹、带大小上限的原版快照、原生工作区摘要合并。
- `lib/mine.js`：只读 zstd JSONL 解码回退、精确会话观察、对话历史结果分析、附件提取。
- `lib/refindex.js`：后台附件引用索引、日志大小/时间校验、增量预热与原子持久化；请求未命中时只保留附件，绝不以未完成的索引推断专用性。
- `lib/inventory.js`：证据合并、所有已注册工作区范围、插件/任务/子会话/附件发现、快速归档目录、批量合并清单、选择 ID、当前指纹复核、文件与恢复及附件操作。
- `client.js`：无额外依赖的本地化单会话与批量核对界面，包括批量选择器搜索、三态复选框、焦点陷阱与有意恢复焦点、不误报的 timeout 文案、可关闭通知，以及菜单样式优化。

### 验证情况

本包不附带自动化测试套件。1.1.0 用一次性实时与冷会话验证了逐项选择、多选、全选、清除选择、Escape 取消且恢复焦点、驻留会话被拒绝且零改动、选择性删除、恢复原版、保留未选文件，以及会话日志、缓存、工作区登记、归档记录和私有日志的移除。

1.2.0 在当前 DSH 实例中进一步验证：后台一次性索引 225 份、约 745 MiB 压缩日志用时约 33 秒，随后再次为 9 个存档会话生成合并清单在约 5 秒内就绪；旧实现会在每次预览和确认时重复解压全部其他日志。实际使用新批量流程删除 9 个已归档的 review8787 会话后，归档数从 124 降到 115，工作区会话数同步减少 9，相关 9 个主日志、2 个子会话日志、投影缓存、被选中的新建脚本和专用附件均已移除；唯一保留的 8787 会话是未归档的活动对话。测试用的一次性数据均已清理。对已丢失日志的失效归档引用修复仍保留。

---

<a id="en"></a>
## English

An external plugin for DeepSeek Harness (DSH). It uses DSH's extension points and does not modify DSH itself. It adds **Delete archived session…** to an archived conversation's context menu, first shows a reviewable cleanup inventory, then permanently deletes the session and the related items you select.

Requires DSH `0.3.0-rc.4` (the version this bundle was built and tested against). The interface, error messages and plugin metadata are available in Chinese and English.

### Installation

**From npm (recommended).** Install `dsh-archived-session-cleaner@1.2.0` from DSH's **Plugins** page, or have an Agent with plugin-management authority call `plugin_manager` with action `install_bundle` and target `dsh-archived-session-cleaner@1.2.0`. After installation, confirm that the bundle is enabled. Third-party plugins run in-process on your machine; install only sources you trust.

**Directly from GitHub.** This DSH version also accepts Git dependency specs, for example:

```text
github:BeiMu-new/dsh-archived-session-cleaner#v1.2.0
```

A full commit hash may replace the tag. For long-lived deployments, pinning a full commit is recommended; DSH's Git update facility only recognizes updates for full 40-character commit pins. The repository root is the bundle package directory and requires no build step or extra dependencies.

**From a local checkout.** Use the absolute path of the plugin directory in DSH's plugin manager, or give `install_bundle` that directory as its `target`. Installation applies to DSH's current profile; disabling or removing the bundle does not undo deletions already completed.

### Use

1. Open **视图选项 → 全部对话（显示已归档）** or **仅显示已归档** to reveal archived conversations.
2. Open the conversation's **…** menu and choose the red **删除已归档会话…**.
3. Wait for the review dialog. It first lists what is always deleted with the session, then the optional groups:
   - **New files:** recorded new files inside any registered DSH workspace. Checked initially.
   - **Files outside DSH workspaces:** recorded new paths outside registered workspaces, shown with their full path and never checked initially.
   - **Review needed:** files changed after the conversation wrote them, ambiguous Git observations, or protected items. Review before checking.
   - **Existing files modified by this conversation:** never deleted wholesale. Where an original copy exists, checking **Restore** brings back the pre-conversation version; otherwise the file stays unchanged and is shown as protected.
   - **Subagents and child conversations:** descendants of this conversation. Subagent conversations are checked initially; forks and other descendants are left for you to decide.
   - **Scheduled tasks:** tasks involving this conversation. A task executing right now is disabled.
   - **Attachments:** copies stored by DSH. Exclusively used copies are checked initially; shared copies still referenced by another surviving conversation are protected.
   - **Plugins created or installed by this conversation:** listed separately and **never selected automatically**. A plugin is removed only when you explicitly check it. Leaving the cleaner itself unchecked keeps it installed.
4. Each item has its own checkbox for arbitrary multi-selection. Use the tri-state group checkbox or **Select all** for all eligible optional items. **Clear selection** clears every checked item, including a plugin you manually checked. Every automatic selection path excludes plugins.
5. Review the count on **Delete permanently (N selected)**, then confirm. With nothing optional selected it becomes **Delete permanently (session only)**. Before a request is in flight, **Cancel**, Escape, or clicking the mask closes the dialog without changing anything.
6. On success, a green notice at the bottom right lists completed counts. It can be dismissed manually and also disappears after 12 seconds. Partial-success and warning notices stay until dismissed.

### Bulk deletion

Choose **Batch delete archived sessions…** from any archived conversation's context menu. The picker lists only archived conversations and can filter by title, workspace or session ID suffix. Select any combination, or use Select all for the currently filtered results. After choosing the conversations, the Host builds one merged optional-item review grouped into created files, modified existing files, child sessions, tasks, attachments and plugins. The same rules apply: new files are checked initially, modified existing files offer only opt-in restore, outside-workspace items and plugins are unchecked, and plugins can never be auto-selected by a group or by Select all.

Final confirmation sends one bulk request. The Host works one session at a time and revalidates selections against that session's fresh state before deleting it; one failure neither rolls back nor skips the others. The notice reports completed sessions and any failed, skipped or warning counts. Partial-completion warnings stay until dismissed.

### Performance and attachment index

Version 1.2.0 fixes the previous behavior where every preview decompressed all other session logs to check attachment sharing. The background index stores only attachment digests mentioned by each log, not copies of conversation content. Entries are reused while the log's path, size and modification time are unchanged and persisted under `<DSH_HOME>/archived-session-cleaner/attachment-references.json`. After plugin activation, indexing warms incrementally in the background, smallest logs first, yielding to the event loop between compressed-frame batches. Preview and delete requests only consult the existing index and never wait for a fresh full-corpus scan.

If another log has not yet been indexed, affected attachments are marked as checking and kept — they are never mistaken for exclusive data. Reopen the dialog after indexing finishes to check again. Archived conversations are also read directly from their durable local logs instead of first performing a full DSH replay validation. Log decompression, transcript analysis, artifact cleanup and attachment-reference indexing are separate concerns: ordinary file cleanup never depends on the attachment index being complete.

### Always removed

On a successful operation:

- The conversation log and other files in the session's DSH-owned directory.
- Its projection cache record and DSH workspace/archive bookkeeping.
- Its private cleanup journal and the original-version file snapshots captured for it.

### Optional removal or restoration

Only when selected by default or explicitly checked:

- Files recorded as newly created by the conversation inside any registered DSH workspace, excluding protected paths and files changed again later.
- Files you explicitly check in the outside-workspaces or review-needed groups.
- DSH attachment objects referenced only by this conversation. For a file attachment, both its display-name alias and canonical content object are removed. Shared copies are always kept.
- Checked subagent or child conversations, whose DSH files and records are removed with the same safety checks.
- Checked scheduled tasks. Deletion removes future delivery and task history; an already executing task is disabled rather than forcibly interrupted.
- Explicitly checked installed plugins, through DSH's profile plugin manager. If the plugin has a local source directory belonging to it, that directory is removed after unregistration. Removing the cleaner itself is staged; see below.

### Modified existing files and restore

The cleaner never automatically deletes a whole preexisting file. For future conversations, before a file tool's first modification of an existing regular file, the Host copies the original bytes into a private snapshot for that session: up to 32 MiB per file and 256 MiB total per session. Restore is offered only if the snapshot exists and the current file still matches the last state recorded by that conversation. Checking restore replaces the current contents with the original bytes. It is unchecked by default and is never auto-selected along with other files.

If the file was changed again later, deleted during the conversation, too large, or its original could not be captured, restore is unavailable and the item is shown as protected. Already archived older conversations have no such original snapshots, so their existing files appear as kept without offering a misleading restore. If delete or restore is interrupted, the private snapshot stays until the operation can be retried. On success all snapshots for that session are deleted; there is no hidden backup.

### Where the evidence comes from

The Host builds one inventory from two kinds of evidence and regenerates it at confirmation time to revalidate every ID submitted by the browser:

- **Tracked future activity.** While enabled, the Host observes the filesystem write/edit/delete intents used by DSH file tools and DSH's native per-turn workspace summary. Direct file-tool writes are classified as new or existing from the state immediately before the operation; Git-visible shell changes can be folded in from the native summary. New observations are stored under `<DSH_HOME>/archived-session-cleaner/`; original snapshots live in that private directory too and are never placed in your workspaces.
- **Recorded history.** For already archived conversations the Host only reads the durable log without activating the session. It uses explicit recorded outcomes: `Created file` / `Updated file` from file tools, successful `edit` results, and `apply_patch` A/M/D statuses. These become usable “from history” evidence. It also reads recorded attachment references and evidence of successful tool-driven plugin installation.
- **DSH-owned relations.** Child sessions come from durable headers (`parentSession`). Scheduled tasks come from the live schedule catalog (`involvedSessionIds`). Installed plugins come from profile dependencies and bundle registration.

The browser submits only opaque IDs. The Host never trusts paths supplied by the browser: it rebuilds the inventory, ignores unknown or disabled IDs, and performs only actions still present in the fresh plan. A file ID includes its current fingerprint, so a file changed between preview and confirmation is no longer the selected item and is left alone. Unchecked files, protected files, shared attachments and unrelated profile data are never removed.

### Important limits and safety notes

- **Best effort, not a universal undo.** No local cleaner can reverse external effects such as sent email, uploaded data, remote API changes or commands that changed another machine. Those are outside this feature. If a command wrote files at paths that were not observed, they may be absent from the inventory; the plugin does not guess and delete them.
- **Shell coverage is narrower than file-tool coverage.** The native DSH workspace summary used here observes only Git-visible changes. Files created by shells, scripts or third-party tools in non-Git workspaces that bypass both file-intent hooks and native Git summaries may not be recorded as files. A future ordinary DSH file-tool write has the strongest evidence. The dialog says the list comes from recorded activity and does not promise omniscience.
- **Already archived older conversations have only historical evidence.** This plugin did not capture their original file versions and cannot reliably reconstruct shell side effects that DSH did not retain as file-tool results.
- **Only regular files and symbolic links are removed.** Directories or tracked protected paths are never recursively deleted; empty directories left after removing files are not cleaned up. Workspace roots, home/DSH roots, profile installation and the DSH installation are protected boundaries.
- **Native seams are version-specific.** Verified on DSH `0.3.0-rc.4`. The bundle uses `webServer`, `workspaceRegistry`, `sessionPersistence`, `agents`, and optional `sessionQuery`, `workspaceChanges`, `schedule`, `storageDomain`, `pluginManager`, plus a defensive integration shim that captures AgentRegistry handles so a resident archived Agent can be released before file removal. Recheck these seams after upgrading DSH.
- **Resident Agents may need one restart.** A session already live before this plugin version was installed, enabled or reloaded might not have a captured disposal handle. Deletion is refused with a localized message requesting one DSH restart. Preview remains read-only, and ordinary cold sessions need no restart. This normal refusal occurred during testing and left all files and records untouched.
- **Removing the cleaner itself is staged.** Other selected plugins are removed with `pluginManager.removeBundle`, followed by deleting local source directories authored by the conversation. If the cleaner itself is explicitly checked, it writes a pending-removal marker and schedules unregistration after replying. DSH unloads the plugin, then the cleaner removes its own directory and private data. If releasing it in that run fails, the next start retries. Until that succeeds the cleaner stays installed; leaving it unchecked, the default, never removes it.
- **Shared data is protected, not silently cascaded.** A still-live or executing child session is disabled; an executing task is disabled; attachments still referenced by another surviving conversation are kept. If a child sharing an attachment is unchecked while the attachment itself is selected, the Host rechecks references using the final child selection, keeps the shared object and reports a warning rather than breaking another conversation.
- **Partial failures are reported explicitly.** HTTP success is returned only after the session record can be removed. Missing or changed items are reported through `skipped` warnings instead of blocking session deletion forever. A real filesystem, restore or attachment error before retirement leaves the archived session in place for retry; already removed items do not appear in the next inventory. Timeouts or interrupted connections refresh the list and explicitly state that deletion may have completed; retrying removed items is idempotent.
- No model-callable deletion tool is registered. Deletion runs only through same-origin, authenticated Host routes called by the browser UI.
- Turning this bundle off removes its menu, overlay and routes, but does not undo completed deletions or delete unrelated data. Its private observation directory is disposable runtime data.

### Implementation map

- `index.js`: authenticated same-origin single-session routes plus `/archived`, `/bulk-inventory` and `/delete-bulk`, Agent handle disposal, lifecycle admission checks, session record retirement, task and plugin orchestration, staged cleaner self-removal, and stale archive-reference reconciliation.
- `lib/ledger.js`: private journal, file fingerprints, bounded original snapshots, folding native workspace summaries.
- `lib/mine.js`: read-only zstd JSONL decoder fallback, exact session observation, conversation-history outcome analysis, attachment extraction.
- `lib/refindex.js`: background attachment-reference index, log size/mtime validation, incremental warm-up with atomic persistence; an index miss keeps attachments instead of treating them as exclusive.
- `lib/inventory.js`: evidence merge, scope across all registered workspaces, plugin/task/child/attachment discovery, fast archive catalog, merged bulk inventory, selection IDs, current-fingerprint revalidation, file/restore/attachment operations.
- `client.js`: dependency-free localized single and bulk review interfaces, including the searchable bulk picker, tri-state checkboxes, focus trap and deliberate focus restoration, unambiguous timeout wording, dismissible notices, and menu styling polish.

### Verification

No automated test suite is shipped. Version 1.1.0 was exercised against disposable live and cold sessions: individual selection, arbitrary multi-selection, select all, clear selection, Escape cancellation with focus restored, refusal of a resident session with zero changes, selective deletion, original-version restore, preservation of unselected files, and removal of session log, cache, workspace accounting, archive entry and private journal.

Version 1.2.0 was additionally verified in the current DSH instance. The one-time background index processed 225 logs, about 745 MiB compressed, in roughly 33 seconds. A repeated merged review for nine archived sessions was then ready within about five seconds; the old implementation re-decompressed every other log for each preview and confirmation. Using the actual bulk workflow deleted nine archived review8787 conversations: the archive count dropped from 124 to 115, workspace membership dropped by nine, and the nine main logs, two child-session logs, projection caches, the selected newly created script and selected exclusive attachments were removed. The only remaining matching 8787 conversation is an unarchived active chat. Disposable test data was cleaned up, and reconciliation for stale archive references remains available.
