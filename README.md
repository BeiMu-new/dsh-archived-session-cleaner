# DSH 已归档会话清理器 / Archived Session Cleaner

[![npm](https://img.shields.io/npm/v/dsh-archived-session-cleaner)](https://www.npmjs.com/package/dsh-archived-session-cleaner) [![CI](https://github.com/BeiMu-new/dsh-archived-session-cleaner/actions/workflows/ci.yml/badge.svg)](https://github.com/BeiMu-new/dsh-archived-session-cleaner/actions/workflows/ci.yml)

为 DeepSeek Harness（DSH）提供逐项复核的已归档会话永久删除。会话记录本身始终删除；文件、任务、派生会话、附件和插件只有在复核页明确勾选时才处理。首发的 1.3.0 清理器、1.2.0 的快速批量清理和附件索引、以及更早的单项复核功能继续保留；历史实测见对应 GitHub Release。

**当前版本：1.4.0，面向 DSH 0.4.0-rc.1。** 下面的“兼容性迁移”不计入优化或功能进度。

## 简体中文

### 安装

在 DSH Desktop 的插件管理器中安装 `dsh-archived-session-cleaner@1.4.0`，或在插件管理器允许本地包时安装 npm 包。清单声明 `engines.dsh: "^0.4.0-rc.1"`；不兼容的旧版本由 DSH 在启动时拒绝，不需要版本豁免。安装或更新后刷新 DSH；若 Host 文件被替换，重启一次 DSH。已有任务、账本和快照位于 DSH 私有目录，升级不迁移或清除真实会话。

### 兼容性迁移（DSH 0.4，单独跟踪）

- **工作区环境。** DSH 0.4 删除了 `Workspace.path`。清理器通过 `workspaceRegistry.environments` 解析默认环境的全部已注册目录；主目录用于标题回退，所有目录都是安全根和归属范围。多目录工作区中的文件不再被误归为“工作区之外”。
- **官方永久删除生命周期。** 会话退出现改为 `workspaceRegistry.deleteSession()`：DSH 先发出 `workspace/session-stop`，清理器释放自己捕获的 Agent 句柄；注册表等待释放、取得跨进程写入保留、先删后代，再更新会话头、工作区、归档和置顶记录。插件不再直接递归删除会话目录或手工拆归档记录。投影缓存清理与官方记录维护分离，失败时进入可重试的维护队列。
- **完整后代集合。** 官方 API 总会把已归档根会话连同全部后代一起删除。复核页因此默认选中所有相关对话；如果取消其中一个，Host 会在修改任何可选项目之前以 `DESCENDANTS_NOT_SELECTED` 拒绝，避免静默删除未勾选会话。选中全部后，官方生命周期只调用一次。
- **搜索索引。** 不再查询旧的 `sessionQuery.searchSessions`。DSH 0.4 的 `sessionSearch` 管理可丢弃索引并从持久化修订自动核对；插件只报告提供器是否自动维护或已禁用，不直接改 SQLite，也不把索引收敛时间误报为“部分清理未完成”。
- **插件管理器结果。** 仅 `applied` / `restart-required` 视为卸载成功，`failed`、`cancelled` 和 `overridden` 不再被当作已移除；`restart-required` 会明确提示需要重启。已不存在的依赖视为已卸载且不重复计数。

### 可靠性优化

- **可信的结果。** `skipped` 只表示确实未处理的可选项目；警告代码由这些项目去重产生。投影缓存延迟另行维护，搜索索引自动收敛属于说明信息。正常删除显示成功通知；仅真正失败或延后重启才提示需要处理。
- **操作级持久检查点。** 每个任务目标的操作日志原子记录任务、文件/目录、恢复、附件、官方退出的 `pending/done/failed` 状态、计数与待清理账本。中途崩溃后重试同一任务目标会保留此前已完成的计数，不会把已删文件误报为零，也不会重复删除；恢复已写入但未记账的情况通过内容核验保持幂等。
- **原子写入与恢复。** 账本、设置、索引、任务、检查点和维护队列使用同目录临时文件、同步、重试重命名替换。文件恢复先完整写入临时文件，再原子替换，并尽量保留捕获时的权限、访问时间和修改时间；失败不会留下半写入目标。
- **共享所有权交接。** 批量复核里同一文件或插件可同时归属于所有参与的会话目标。谁先成功谁移除并计数一次；若前面的目标在到达该项目前失败，后面的成功目标仍可处理。已由其他目标删除的副本不再计数。
- **安全的自我移除。** 勾选清理器自身只登记移除意愿。私有任务、账本和快照要等到没有运行中、排队中或正在处理的目标后才清除；先封闭新任务入口、卸载插件，再清除自己的私有目录，绝不删除其他插件数据。未完成的工作会阻止过早清除，空闲回调或下次启动再完成。
- **协作式索引。** 清理任务或活动 Agent 回合运行时，附件索引自动延后并显示原因；空闲后自动恢复。手动暂停/继续仍独立保留。索引仍在 Host 主线程协作分片，尚未使用 Worker 线程。
- **真实筛选摘要。** “有可移除或可恢复项目”和“有受保护或需复核项目”由生成复核计划时相同的真实清单统计，限制并发并保留账本信号作为失败回退；不再只凭私有账本判断。

### 新功能

- **显式重试失败目标。** 任务进入终态后，失败目标可以在任务进度、维护中心里以原会话和项目选择重新排队；已完成目标及其结果保持不变。这取代了此前失败即终止、只能整批重开的体验。部分完成的“成功但有跳过项目”仍是已完成目标，其跳过原因会列出，不自动无限重试。
- **队列控制。** 取消会立刻把所有尚未开始的 `queued` 目标标为 `cancelled`，正在处理的目标完成当前操作后退出；已完成的结果保留。任务状态、每目标尝试次数、错误代码、选中数、跳过数和派生索引结果是分开的。
- **清理维护中心。** 在批量清理窗口的维护区集中查看近期任务及队列、附件索引状态、快照用量/格式/过期、投影缓存延后清理和搜索提供器状态；可从此处重试历史任务、取消待处理目标、刷新状态。
- **快照管理。** 可把旧的明文快照逐个原子迁移为 AES-256-GCM；可轮换 DSH Credentials 中的密钥并重新加密全部快照。轮换会暂时在同一凭据记录保留旧密钥，失败后可恢复同一对密钥；全部成功才清除旧密钥。还支持手动清除全部或指定会话的已捕获副本、立即执行到期清理；观察账本保留，并明确标出哪些原版已不可恢复。
- **可配置保留。** 任务历史保留天数可设置（默认 7 天）。快照除全局到期天数外，可按工作区 ID 设置覆盖值；更长的覆盖不会先被全局清理误删。维护中心与批量设置面板可编辑当前工作区的覆盖值。

### 删除范围与安全边界

始终删除：已核对归档归属的会话持久记录（DSH 官方一次退出完整后代集）、官方会话头/工作区/归档记录。投影缓存和搜索索引是派生数据，分别延后清理或由 DSH 自动核对。

可选项目来自实际记录：文件工具写入/编辑/删除意图、DSH 原生工作区变化摘要、Shell 命令前后元数据观察、压缩日志中的附件引用和定时任务。新建文件可取消选择；被修改的原有文件只有捕获到修改前原版且当前指纹未再变化时才提供恢复，恢复是主动勾选。未知或之后又变化的文件只供核对。生成的文件夹必须是 Shell 观察到的新目录、完整摘要未变化且不含忽略项，移除前再次核对摘要。附件在其他保留会话仍引用时受保护；共享验证受索引完整性和不完整尾帧限制。

**不能承诺的事：** Shell 观察是尽力而为，不覆盖所有外部程序；从未捕获的原始文件无法恢复；恢复不会撤销邮件、上传、远程 API 或 Git 历史；附件删除是永久移除；搜索索引是派生缓存，何时收敛由 DSH 决定；不提供自动定时删除、不并行执行破坏性会话退出；隔离恢复区、导出报告、目录排除规则和 Worker 线程执行未列入本次已交付范围。快照清除/过期后相关原版不可恢复。

### 实现与验证

无运行时 npm 依赖：Node 内置模块 + DSH Host/Client 扩展点。`npm test` 使用一次性临时目录和 DSH 0.4 形状的测试夹具，覆盖：策略/加密/过期/工作区保留、快照迁移与中断轮换、原子恢复元数据、增量帧及暂停/延后、目录摘要；多目录环境、真实筛选摘要、共享去重与恢复冲突；官方退出调用、后代完整性、停止事件句柄释放、目标中断后的操作检查点；任务失败重试、取消、封存、保留期；发布契约。`npm run validate` 还检查语法、发布文件和包内容。详见下方发布记录中的实际执行结果；单元测试不能替代真实 DSH 运行验证。

## English

### Install

Install `dsh-archived-session-cleaner@1.4.0` from DSH Desktop’s plugin manager (or from npm where a local package spec is accepted). The manifest declares `engines.dsh: "^0.4.0-rc.1"`; DSH refuses incompatible older code at startup, so no version exemption is needed. Refresh DSH after installing; restart once if Host files were replaced. Existing jobs, observation ledgers and snapshots stay under DSH’s private directory; the upgrade does not migrate or erase real conversations.

### Compatibility migration — DSH 0.4, tracked separately

- **Workspace environments.** DSH 0.4 removed `Workspace.path`. The cleaner resolves every registered directory of a workspace’s default environment through `workspaceRegistry.environments`; the main directory is only the title/path fallback. All registered directories are protected and attributed roots, including multi-directory environments.
- **Official permanent-deletion lifecycle.** Retirement now calls `workspaceRegistry.deleteSession()`. DSH announces `workspace/session-stop`; the cleaner releases the Agent handles it captured, then DSH waits for release, takes cross-process write reservations, deletes descendants first, and updates header, workspace, archive and pin records. The plugin no longer recursively deletes session directories or manually detaches archive records. Projection-cache cleanup is separate and retryable.
- **Complete descendant set.** The official API always retires an archived root together with every descendant. Review now selects all related conversations by default. If any is unchecked, the Host rejects with `DESCENDANTS_NOT_SELECTED` before changing any optional item, avoiding silent deletion of an unchecked session. With all selected, official retirement is invoked once.
- **Search index.** The obsolete `sessionQuery.searchSessions` probe is gone. DSH 0.4’s `sessionSearch` owns a disposable index reconciled automatically from persistence revisions. The cleaner reports whether that provider is automatic or disabled; it neither edits SQLite nor calls eventual convergence a failed or partial artifact cleanup.
- **Plugin-manager outcomes.** Only `applied` and `restart-required` count as removal; `failed`, `cancelled` and `overridden` do not. `restart-required` is surfaced. An already absent dependency is treated as removed without double-counting.

### Reliability optimizations

- **Truthful results.** `skipped` contains only optional items that really were not handled; warning codes are deduplicated from those failures. Deferred projection cleanup is separate maintenance, and automatic search convergence is informational. Normal deletions show a success notice; only real failures or deferred restart require attention.
- **Operation-level durable checkpoints.** An atomic journal per job target records task, file/folder, restore, attachment, official-retirement and plugin `pending/done/failed` transitions, counts and ledger cleanup. Retrying an interrupted target preserves counts for already completed work instead of reporting zero or repeating removals. Restore content matching makes a completed write with a missing journal entry idempotent.
- **Atomic writes and restore.** Ledgers, settings, indexes, jobs, checkpoints and maintenance state use a same-directory temporary file, sync and retry-on-Windows rename. Restore completely writes a temporary file, atomically replaces the destination and preserves captured permissions and timestamps where available. A failed restore does not expose a half-written destination.
- **Shared ownership handoff.** Deduplicated files and plugins are assigned to every participating target. The first success removes and counts once. If an earlier target fails before reaching it, a later successful target can still handle it; already-removed copies are not counted again.
- **Safe self-removal.** Selecting the cleaner stages removal. Private jobs, ledgers and snapshots are not erased while any target is running, queued or processing. New jobs are sealed, the bundle uninstalls, and only then is the cleaner’s own root removed; unrelated plugin data is never touched. A pending marker resumes after idle/restart.
- **Cooperative indexing.** Attachment indexing defers visibly while cleanup jobs or active Agent turns run, then resumes automatically. Manual pause/resume remains independent. Indexing is still cooperative Host-thread work, not a Worker thread.
- **Truthful filter summaries.** “Removable or restorable items” and “protected or review items” come from the same real plan used by review, with bounded concurrency and the observation ledger as a failure fallback rather than the sole signal.

### New features

- **Explicit failed-target retry.** Terminal jobs can requeue failed targets with their original session and selections, while completed targets and results remain intact. This replaces terminal failure requiring a whole new job. A completed target with skipped optional items remains completed and lists its causes; it is not retried indefinitely.
- **Queue controls.** Cancel immediately marks every unstarted `queued` target `cancelled`; the processing target finishes its current operation and stops. Completed results remain. Jobs expose status, attempts, error code, selected count, skips and derived-index outcome per target.
- **Maintenance center.** The bulk window’s maintenance area shows recent jobs/queue, attachment-index state, snapshot usage/format/expiry, deferred projection cleanup and search-provider state. It can requeue historical failed targets, cancel pending ones and refresh.
- **Snapshot management.** Atomically migrate old plaintext snapshots to AES-256-GCM, rotate the DSH Credentials-backed key and re-encrypt snapshots. During rotation the previous key is temporarily retained in the same credential record so interruption resumes that pair; it is cleared only after all snapshots succeed. Manually purge all or one session’s captured copies and run expiry immediately. Observation ledgers remain and expired/unavailable originals are clearly marked unavailable for restore.
- **Configurable retention.** Finished-job history retention is configurable (default 7 days). Snapshot expiry supports per-workspace overrides; a longer override is not prematurely removed by the global expiry pass. The maintenance area and bulk settings panel edit the current workspace override.

### Deletion scope and limits

Always removed: the verified archived conversation’s durable record (DSH officially retires the complete descendant set), plus official header/workspace/archive bookkeeping. Projection caches are deferred until removed, and search indexes converge automatically under DSH ownership.

Optional items come from actual records: file-tool write/edit/delete intents, native DSH workspace-change summaries, bounded before/after shell metadata observation, attachment references in compressed logs and scheduled tasks. Created files can be unchecked. A modified pre-existing file offers opt-in restore only when an original was captured and its current fingerprint is still expected. Unknown or later-changed files are review-only. Generated folders must be newly observed after a shell call, have an unchanged complete digest and contain no ignored entries; the digest is verified again before recursive removal. Referenced attachments are protected while another surviving conversation needs them; sharing verification is limited by index completeness and incomplete trailing frames.

**Not promised:** shell observation is best-effort and misses other programs; never-captured originals cannot be restored; restore does not undo email, uploads, remote APIs or Git history; attachment removal is permanent; DSH decides when a disposable search index converges. Automatic scheduled deletion and parallel destructive session retirement are not offered. Quarantine, audit export, saved directory exclusions and Worker-thread execution are not part of this delivered scope. Purged or expired snapshots are unavailable for restore.

### Implementation and verification

No runtime npm dependencies: Node built-ins plus DSH Host/Client extension points. `npm test` uses isolated temporary directories and DSH 0.4-shaped fixtures for policy/encryption/expiry/workspace retention, snapshot migration and interrupted key rotation, atomic restore metadata, incremental frames and pause/defer, directory digests, multi-directory environments, real filter summaries, sharing/dedupe and restore conflicts, official retirement/descendant completeness/stop-event handle release/mid-target checkpoints, failed-target retry/cancel/sealing/retention, and release contracts. `npm run validate` also checks syntax, release files and package contents. Actual execution results and live verification are recorded in the release notes; unit fixtures do not replace a real DSH runtime check.

## Version history

- **1.4.0** — DSH 0.4 compatibility baseline; truthful outcome and maintenance reporting, operation checkpoints, atomic restore/write, ownership handoff, cooperative indexing, safe self-removal; failed-target retry, queue controls, maintenance center, snapshot migration/rotation/purge, configurable history and workspace retention.
- **1.3.0** — workspace-scoped bulk cleanup, durable per-session jobs, cross-session deduplication, incremental v2 attachment index, broader shell observation, configurable/optional AES-256-GCM snapshots, age/signal filters and settings UI. [Release](https://github.com/BeiMu-new/dsh-archived-session-cleaner/releases/tag/v1.3.0).
- **1.2.0** — fast background attachment reference index and bulk archived-session cleanup. Its nine recorded real archive removals and limitations are in the corresponding GitHub Release.
- **1.1.0 / 1.0.0** — package metadata, installation and initial review-first deletion with captured-original restore.
