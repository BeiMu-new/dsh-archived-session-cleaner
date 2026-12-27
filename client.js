window.__ModuleLoader__.load({
  id: 'dsh-archived-session-cleaner',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'archivedSessionCleaner'
    const INVENTORY_ROUTE = '/archived-session-cleaner/inventory'
    const DELETE_ROUTE = '/archived-session-cleaner/delete'
    const ARCHIVED_ROUTE = '/archived-session-cleaner/archived'
    const BULK_INVENTORY_ROUTE = '/archived-session-cleaner/bulk-inventory'
    const BULK_DELETE_ROUTE = '/archived-session-cleaner/delete-bulk'
    const JOBS_START_ROUTE = '/archived-session-cleaner/jobs-start'
    const JOBS_STATUS_ROUTE = '/archived-session-cleaner/jobs-status'
    const JOBS_LIST_ROUTE = '/archived-session-cleaner/jobs-list'
    const JOBS_CONTROL_ROUTE = '/archived-session-cleaner/jobs-control'
    const INDEX_STATUS_ROUTE = '/archived-session-cleaner/index-status'
    const INDEX_CONTROL_ROUTE = '/archived-session-cleaner/index-control'
    const SETTINGS_ROUTE = '/archived-session-cleaner/settings'
    const MAINTENANCE_ROUTE = '/archived-session-cleaner/maintenance'
    const MAINTENANCE_ACTION_ROUTE = '/archived-session-cleaner/maintenance-action'
    const INVENTORY_TIMEOUT_MS = 90000
    const DELETE_TIMEOUT_MS = 180000
    const ARCHIVE_LIST_TIMEOUT_MS = 60000
    const BULK_INVENTORY_TIMEOUT_MS = 300000
    const BULK_DELETE_TIMEOUT_MS = 900000
    const SUCCESS_NOTICE_MS = 12000
    const SUCCESS_ICON_SIZE = 18

    const dictionaries = {
      en: {
        'menu.delete': 'Delete archived session…',
        'menu.bulkDelete': 'Batch delete archived sessions…',
        'dialog.title': 'Delete archived session and its traces?',
        'dialog.titleFailed': 'Couldn’t prepare deletion',
        'dialog.close': 'Close',
        'dialog.cancel': 'Cancel',
        'dialog.untitled': 'Untitled session',
        'dialog.targetLabel': 'Archived session',
        'dialog.confirmSelected': 'Delete permanently ({count} selected)',
        'dialog.confirmSessionOnly': 'Delete permanently (session only)',
        'dialog.retrySelected': 'Retry deletion ({count} selected)',
        'dialog.retrySessionOnly': 'Retry deletion (session only)',
        'dialog.deleting': 'Deleting selected items…',

        'loading.preparing': 'Preparing a review of recorded activity…',
        'loading.retry': 'Retry loading',
        'always.title': 'Always deleted with this session',
        'always.log': 'Conversation log',
        'always.metadata': 'DSH session metadata',
        'always.assignment': 'Workspace and archive assignment',
        'always.note': 'These are removed even when no optional items are selected.',
        'warning.title': 'Permanent and unrecoverable',
        'warning.body': 'Only checked actions run. Checked removals are permanent; checked restores replace the current version and cannot be undone. Everything you leave unchecked stays as it is—there is no hidden backup.',

        'optional.title': 'Optional artifacts',
        'optional.description': 'This list comes from activity recorded for this session. Choose individually what to remove or restore; unchecked items stay.',
        'optional.restoreNote': 'Restore is opt-in: selecting a restore item brings back its pre-conversation version; it does not delete the current file. For modified items, the current file is kept unchanged unless you choose Restore.',
        'optional.inventoryWarnings': 'Some recorded items couldn’t be checked. This list may be incomplete.',
        'selection.selectAll': 'Select all',
        'selection.clear': 'Clear selection',
        'selection.summary': '{selected} of {total} selected',
        'selection.noneSelectable': 'No selectable items',
        'selection.groupProtected': '{count} protected',
        'selection.pluginsNotice': 'Not selected automatically. Check a plugin only if you want it removed too.',
        'selection.pluginsGroupAria': 'Plugins are checked individually and are never selected automatically.',
        'selection.groupAria': 'Select or clear all optional items in {title}',
        'selection.masterTitle': 'Selects or clears optional items other than plugins. Plugins must be checked individually.',

        'badge.delete': 'Remove',
        'badge.restore': 'Restore',
        'badge.uninstall': 'Uninstall',
        'badge.protected': 'Protected',
        'badge.unavailable': 'Not selectable',
        'badge.cleaner': 'This cleaner',
        'item.untitled': 'Untitled item',
        'item.selfSelected': 'This cleaner will finish removing itself after DSH restarts.',
        'group.untitled': 'Other artifacts',
        'empty.title': 'No generated artifacts were discovered',
        'empty.body': 'Nothing in the recorded activity needs a separate decision here. The conversation and its DSH records will still be deleted if you continue. Nothing else on this device will be removed.',
        'footer.sessionOnly': 'No optional items selected. Only the archived session will be deleted.',
        'footer.selectedNote': 'Selected optional actions: {count}. Everything unchecked stays.',

        'error.notArchived': 'Only archived sessions can be deleted. Archive this session first.',
        'error.sessionLive': 'This session is still open in this DSH process. Restart DSH once, then try again.',
        'error.sessionActive': 'This session still has running work. Wait for it to stop, then try again.',
        'error.sessionCloseFailed': 'Couldn’t close the open session. Try again.',
        'error.unsupportedStorage': 'This version of session storage does not support permanent deletion.',
        'error.cacheCleanupFailed': 'Couldn’t clear the session metadata. Try again.',
        'error.fileCleanupFailed': 'Couldn’t delete the saved session files. They may be in use by another process; try again.',
        'error.recordCleanupFailed': 'The saved files were deleted, but cleaning up the session list failed. Try again to finish.',
        'error.invalidSessionId': 'The session identifier was not accepted. Close this dialog and try again.',
        'error.network': 'Couldn’t reach DSH. Check that DSH is still running, then try again.',
        'error.networkTimeout': 'DSH did not answer in time. Check that it is still running, then retry loading the list.',
        'error.artifactCleanupFailed': 'Some selected artifacts couldn’t be removed. Retry to finish; items already removed are not processed again.',
        'error.restoreFailed': 'Couldn’t restore a selected artifact to its earlier version. Retry, or cancel and check the current file.',
        'error.childCleanupFailed': 'Couldn’t clean up one or more child sessions. Retry to finish removing them.',
        'error.taskCleanupFailed': 'Couldn’t clean up one or more tasks. Retry to finish removing them.',
        'error.attachmentCleanupFailed': 'Couldn’t clean up one or more attachments. They may be in use by another process. Retry to finish removing them.',
        'error.pluginCleanupFailed': 'Couldn’t finish removing one or more selected plugins. Retry to finish; if the cleaner itself was selected, it completes removal after DSH restarts.',
        'error.inventoryFailed': 'Couldn’t prepare the list of session traces. Try loading it again.',
        'error.resultUnconfirmedTimeout': 'DSH did not answer in time; deletion may still have completed. Refresh the session list and check whether the session is gone. Retrying is safe because already-removed items are not deleted twice.',
        'error.resultUnconfirmedNetwork': 'The connection to DSH was interrupted before deletion was confirmed. It may still have completed. Refresh the session list and check whether the session is gone. Retrying is safe because already-removed items are not deleted twice.',
        'error.resultUnconfirmed': 'DSH couldn’t confirm whether the last deletion request completed. It may still have completed. Refresh the session list and check whether the session is gone. Retrying is safe because already-removed items are not deleted twice.',
        'error.staleSelection': 'The cleanup list is out of date. Close this dialog and reopen it before trying again.',
        'error.generic': 'Couldn’t delete this archived session. Try again.',

        'notice.dismiss': 'Dismiss notification',
        'notice.deleted': 'Archived session deleted.',
        'notice.alreadyDeleted': 'The archived session was already deleted.',
        'notice.pendingRestart': 'The cleaner will finish removing itself after DSH restarts.',
        'notice.warningTitle': 'Cleanup incomplete',
        'notice.partial': 'The archived session was deleted, but some selected items were not removed.',
        'notice.refreshFailed': 'The archived session was deleted, but DSH couldn’t refresh the session list. It may still show the deleted session.',
        'notice.completed': 'Completed',
        'notice.notRemoved': 'Not removed',
        'notice.warnings': 'Warnings',
        'notice.unknownCode': 'unknown code',
        'notice.countItem': '{label}: {count}',
        'count.files': 'files',
        'count.folders': 'folders',
        'count.restores': 'restored',
        'count.children': 'child sessions',
        'count.tasks': 'tasks',
        'count.attachments': 'attachments',
        'count.plugins': 'plugins',

        'bulk.title': 'Clean up archived sessions in bulk',
        'bulk.description': 'Only archived conversations are listed. Nothing is removed until you confirm the review, and plugins are never selected automatically.',
        'bulk.scopedDescription': 'Only archived conversations belonging to this workspace are listed. The Host rechecks the same workspace boundary when reviewing and deleting.',
        'bulk.scopeLabel': 'Workspace scope: {workspace}',
        'bulk.ageLabel': 'Last activity',
        'bulk.ageAll': 'Any time',
        'bulk.age7': 'Last 7 days',
        'bulk.age30': 'Last 30 days',
        'bulk.age90': 'Last 90 days',
        'bulk.flagLabel': 'Inventory signals',
        'bulk.flagAll': 'All archived sessions',
        'bulk.rangeFrom': 'From #',
        'bulk.rangeTo': 'To #',
        'bulk.selectRange': 'Select displayed range',
        'bulk.dateUnknown': 'date unavailable',
        'bulk.indexTitle': 'Attachment sharing index',
        'bulk.indexIdle': 'Ready · {completed} logs checked',
        'bulk.indexScanning': 'Checking {current} of {total} logs · {percent}%',
        'bulk.indexPaused': 'Paused · {completed} complete, {pending} remaining',
        'bulk.indexIncomplete': '{count} logs have incomplete trailing frames and stay protected',
        'bulk.pauseIndex': 'Pause indexing',
        'bulk.resumeIndex': 'Resume indexing',
        'bulk.settingsTitle': 'Snapshot and indexing settings',
        'bulk.snapshotsEnabled': 'Keep optional pre-change snapshots for restore',
        'bulk.secureStorage': 'Encrypt new snapshots with a key held by DSH Credentials',
        'bulk.secureUnavailable': 'The DSH credentials service is not available in this profile.',
        'bulk.maxFile': 'Maximum size per snapshot (MiB)',
        'bulk.maxSession': 'Maximum snapshot bytes per session (MiB)',
        'bulk.expiryDays': 'Expire abandoned snapshots after (days)',
        'bulk.excludePatterns': 'Excluded sensitive paths or filename patterns (one per line)',
        'bulk.saveSettings': 'Save snapshot settings',
        'bulk.savingSettings': 'Saving snapshot settings…',
        'bulk.settingsSaved': 'Snapshot settings saved.',
        'bulk.settingsFailed': 'Could not save snapshot settings.',
        'bulk.jobTitle': 'Bulk cleanup job',
        'bulk.jobWorkspace': 'Workspace: {workspace}',
        'bulk.jobOverall': 'Job status: {status}',
        'bulk.jobCounts': '{completed} completed · {processing} processing · {queued} queued · {failed} failed',
        'bulk.jobHide': 'Continue in background',
        'bulk.jobUnconfirmed': 'Progress could not be refreshed. The durable job keeps running; retrying…',
        'bulk.jobQueued': 'Queued',
        'bulk.jobProcessing': 'Processing',
        'bulk.jobCompleted': 'Completed',
        'bulk.jobFailed': 'Failed',
        'bulk.jobRunning': 'Running',
        'bulk.jobCompletedWithWarnings': 'Completed with warnings',
        'bulk.jobSelected': 'selected actions: {count}',
        'bulk.jobPendingIndex': 'The attachment index is still preparing; shared attachments are kept until verification finishes.',
        'bulk.jobPendingReconciliation': '{count} session(s) have derived-index reconciliation pending.',
        'bulk.searchLabel': 'Search archived sessions',
        'bulk.searchPlaceholder': 'Search by title, workspace, or session ID suffix…',
        'bulk.clearSearch': 'Clear search',
        'bulk.total': 'Archived sessions: {count}',
        'bulk.shown': '{count} shown',
        'bulk.selectedSummary': '{selected} of {total} sessions selected',
        'bulk.selectAllShown': 'Select all shown',
        'bulk.clearSelection': 'Clear selection',
        'bulk.reviewOne': 'Review cleanup (1 session)',
        'bulk.reviewMany': 'Review cleanup ({count} sessions)',
        'bulk.pickerNote': 'Nothing is deleted until you confirm on the cleanup review screen.',
        'bulk.loadingList': 'Loading archived sessions…',
        'bulk.listErrorTitle': 'Couldn’t load archived sessions',
        'bulk.loadingPreview': 'Preparing the cleanup review for {count} archived sessions…',
        'bulk.targetCount': '{count} selected archived sessions',
        'bulk.targetCountOne': '1 selected archived session',
        'bulk.previewErrorTitle': 'Couldn’t prepare the bulk cleanup review',
        'bulk.retryPreview': 'Retry preview',
        'bulk.back': 'Back to selection',
        'bulk.reviewTitleOne': 'Delete 1 archived session and its recorded traces?',
        'bulk.reviewTitle': 'Delete {count} archived sessions and their recorded traces?',
        'bulk.targetLabel': 'Selected archived sessions',
        'bulk.showAll': 'Show all {count} sessions',
        'bulk.workspaceUnknown': 'No workspace',
        'bulk.noArchivedTitle': 'No archived sessions to clean up',
        'bulk.noArchivedBody': 'Archive a conversation first, and it will appear here.',
        'bulk.noMatches': 'No archived sessions match your search.',
        'bulk.skippedOne': '1 session was skipped and will not be deleted.',
        'bulk.skippedMany': '{count} sessions were skipped and will not be deleted.',
        'bulk.emptyPreviewTitle': 'No sessions left to review',
        'bulk.emptyPreviewBody': 'None of the selected sessions can be included in this cleanup. They may have been deleted or are no longer archived. Go back to choose again.',
        'bulk.emptyArtifactsBody': 'Nothing in the recorded activity needs a separate decision here. Each selected conversation and its DSH records will still be deleted if you continue. Nothing else on this device will be removed.',
        'bulk.alwaysTitle': 'Always deleted for each selected session',
        'bulk.alwaysNote': 'Each selected conversation’s log, DSH metadata, and workspace/archive assignment are removed—even when no optional items are chosen.',
        'bulk.optionalDescription': 'This list comes from activity recorded across the selected sessions. Choose individually what to remove or restore; unchecked items stay.',
        'bulk.deleting': 'Deleting {count} archived sessions…',
        'bulk.confirmOne': 'Delete permanently (1 session, {items} selected)',
        'bulk.confirmMany': 'Delete permanently ({sessions} sessions, {items} selected)',
        'bulk.retryOne': 'Retry deletion (1 session, {items} selected)',
        'bulk.retryMany': 'Retry deletion ({sessions} sessions, {items} selected)',
        'bulk.footerSelected': '{sessions} archived sessions will be deleted, with {items} optional actions selected. Unchecked items stay.',
        'bulk.footerNone': '{sessions} archived sessions will be deleted. No optional artifacts are selected, so everything optional stays.',
        'bulk.footerRetry': 'Retry uses the same session and artifact selections; already-removed items are not processed twice.',
        'bulk.notice.warningTitle': 'Bulk cleanup needs attention',
        'bulk.notice.deletedOne': 'Archived session deleted.',
        'bulk.notice.cancelled': 'Cleanup cancelled. Completed results were kept.',
        'bulk.notice.deletedMany': '{count} archived sessions deleted.',
        'bulk.notice.alreadyDeletedOne': 'The archived session was already deleted.',
        'bulk.notice.alreadyDeletedMany': '{count} archived sessions were already deleted.',
        'bulk.notice.includingAlreadyDeleted': 'Already deleted: {count}',
        'bulk.notice.refreshFailed': 'DSH couldn’t refresh the session list after processing the request. It may still show deleted sessions.',
        'bulk.count.completed': 'completed',
        'bulk.count.failed': 'failed',
        'bulk.count.warningSessions': 'sessions with warnings',
        'error.archiveListFailed': 'Couldn’t load archived sessions. Try again.',
        'error.bulkInventoryFailed': 'Couldn’t prepare the bulk cleanup review. Try again.',
        'error.bulkPreviewTimeout': 'Preparing the cleanup review took too long. Try again; no sessions were deleted.',
        'error.tooManySessions': 'You can clean up at most 500 archived sessions at once. Go back and select fewer.',
        'error.invalidSelection': 'Select at least one archived session, then try again.',
        'error.bulkDeleteGeneric': 'Couldn’t complete the bulk cleanup. Try again.',
        'error.workspaceRequired': 'Open batch cleanup from an archived conversation inside a workspace.',
        'error.workspaceScope': 'The workspace changed or a selected session is no longer archived in it. Nothing outside the workspace is accepted; reopen the list.',
        'error.jobStartFailed': 'Could not save the durable cleanup job. Refresh the job list or try again.',
        'error.descendantsNotSelected': 'DSH deletes an archived root together with all of its child conversations. Go back and select every related conversation in this review, or keep the parent.',
        'error.relatedSessionLive': 'This related conversation must be deleted together with its archived root. Select the root instead.',
        'error.sessionReleaseTimeout': 'DSH could not release this session’s live handles in time. Stop its active work, then retry.',
        'error.sessionDeleteFailed': 'DSH did not confirm deletion of the archived session. Completed internal steps are checkpointed; retry to finish, or check that no other process holds the session.',
        'notice.reconciliationInfo': 'DSH search indexes are disposable and reconcile automatically in the background. They are not counted as failed cleanup.',
        'bulk.indexDeferred': 'Deferred while cleanup or an active turn is running; indexing resumes automatically',
        'bulk.flagTracked': 'With removable or restorable items',
        'bulk.flagWarnings': 'With protected or review items',
        'bulk.trackedTag': 'real removable/restorable items',
        'bulk.warningTag': 'protected/review items',
        'bulk.jobCancelled': 'Cancelled',
        'bulk.jobRetryFailed': 'Retry failed ({count})',
        'bulk.jobCancelQueued': 'Cancel pending ({count})',
        'bulk.jobRetrying': 'Requeuing failed targets…',
        'bulk.jobCancelRequested': 'Cancel requested. The current target will finish its active operation; pending targets will not start.',
        'bulk.jobAttempts': 'attempts: {count}',
        'bulk.jobOutcome': 'Outcome',
        'bulk.settingsJobRetention': 'Keep finished job history for (days)',
        'bulk.settingsWorkspaceExpiry': 'Snapshot retention for this workspace (days, blank = default)',
        'maintenance.title': 'Cleanup maintenance',
        'maintenance.jobs': 'Jobs and queue',
        'maintenance.noJobs': 'No saved cleanup jobs.',
        'maintenance.index': 'Attachment index',
        'maintenance.snapshots': 'Snapshot storage',
        'maintenance.snapshotCounts': '{sessions} sessions · {plaintext} plaintext · {encrypted} encrypted · {bytes}',
        'maintenance.snapshotExpired': '{count} snapshot session(s) are past their retention period.',
        'maintenance.migrate': 'Encrypt plaintext snapshots',
        'maintenance.rotate': 'Rotate encryption key and re-encrypt',
        'maintenance.purge': 'Purge all captured snapshots',
        'maintenance.purgeConfirm': 'Purge every captured snapshot? Observation ledgers remain, but captured originals will no longer be restorable.',
        'maintenance.expire': 'Expire snapshots now',
        'maintenance.retry': 'Retry deferred cache cleanup',
        'maintenance.reconciliation': 'Derived indexes',
        'maintenance.projectionVerified': 'Projection cache verified.',
        'maintenance.projectionPending': 'Projection cache cleanup deferred for {count} session(s). Durable sessions were already removed.',
        'maintenance.projectionPendingLabel': 'Projection cleanup pending: {count}',
        'maintenance.searchAutomatic': 'DSH sessionSearch reconciles automatically; no manual or plugin-side index edits are needed.',
        'maintenance.searchDisabled': 'DSH content search is disabled in this profile.',
        'maintenance.securityUnavailable': 'DSH Credentials is unavailable; encryption and key rotation cannot run.',
        'maintenance.busy': 'Running maintenance action…',
        'maintenance.done': 'Maintenance action completed.',
        'maintenance.failed': 'Maintenance action did not complete. Existing snapshots were kept whenever possible.',
        'maintenance.refresh': 'Refresh',
        'maintenance.migrated': 'Processed {count} snapshot(s).',
      },
      zh: {
        'menu.delete': '删除已归档会话…',
        'menu.bulkDelete': '批量删除已归档会话…',
        'dialog.title': '删除已归档会话及其相关记录？',
        'dialog.titleFailed': '无法准备删除操作',
        'dialog.close': '关闭',
        'dialog.cancel': '取消',
        'dialog.untitled': '未命名会话',
        'dialog.targetLabel': '已归档会话',
        'dialog.confirmSelected': '永久删除（已选 {count} 项）',
        'dialog.confirmSessionOnly': '永久删除（仅会话）',
        'dialog.retrySelected': '重试删除（已选 {count} 项）',
        'dialog.retrySessionOnly': '重试删除（仅会话）',
        'dialog.deleting': '正在删除所选项目…',

        'loading.preparing': '正在检查已记录的活动，准备清理清单…',
        'loading.retry': '重试加载',
        'always.title': '将随会话一起删除',
        'always.log': '对话记录',
        'always.metadata': 'DSH 会话元数据',
        'always.assignment': '工作区与归档归属',
        'always.note': '即使没有选择任何可选项目，这些内容也会被删除。',
        'warning.title': '永久删除，无法恢复',
        'warning.body': '只会执行您勾选的操作。勾选的移除是永久性的；勾选的恢复会替换当前版本，同样无法撤销。未勾选的内容都会原样保留，不会留下隐藏备份。',

        'optional.title': '可选的处理项目',
        'optional.description': '此列表来自该会话记录的活动。请逐项选择要移除或恢复的内容；未勾选的项目会保留。',
        'optional.restoreNote': '恢复需要手动勾选：勾选恢复项目会还原对话前的版本，而不是删除当前文件。对于已修改的项目，除非选择“恢复”，否则当前文件会保持不变。',
        'optional.inventoryWarnings': '部分已记录的项目无法检查，此列表可能不完整。',
        'selection.selectAll': '全选',
        'selection.clear': '清除选择',
        'selection.summary': '已选 {selected} / {total} 项',
        'selection.noneSelectable': '没有可选择的项目',
        'selection.groupProtected': '{count} 项受保护',
        'selection.pluginsNotice': '不会自动选中插件。只有确实要一并移除某个插件时，才请勾选它。',
        'selection.pluginsGroupAria': '插件必须逐项勾选，绝不会自动选中。',
        'selection.groupAria': '全选或清除“{title}”中的所有可选项目',
        'selection.masterTitle': '全选或清除除插件外的可选项目。插件必须逐项勾选。',

        'badge.delete': '移除',
        'badge.restore': '恢复',
        'badge.uninstall': '卸载',
        'badge.protected': '受保护',
        'badge.unavailable': '不可选择',
        'badge.cleaner': '此清理器',
        'item.untitled': '未命名项目',
        'item.selfSelected': 'DSH 重启后，此清理器会完成自身的移除。',
        'group.untitled': '其他项目',
        'empty.title': '未发现生成的文件或相关产物',
        'empty.body': '记录的活动里没有需要在这里单独处理的内容。如果继续，对话及其 DSH 记录仍会被删除；此设备上的其他内容不会被移除。',
        'footer.sessionOnly': '未选择可选项目，仅会删除已归档会话。',
        'footer.selectedNote': '已选择 {count} 项可选操作；未勾选的内容会保留。',

        'error.notArchived': '只能删除已归档的会话。请先归档此会话。',
        'error.sessionLive': '此会话仍在当前 DSH 进程中打开。请先重启一次 DSH，然后重试删除。',
        'error.sessionActive': '此会话仍有正在运行的工作。请等待它停止，然后重试。',
        'error.sessionCloseFailed': '无法关闭已打开的会话。请重试。',
        'error.unsupportedStorage': '此版本的会话存储不支持永久删除。',
        'error.cacheCleanupFailed': '无法清除会话元数据。请重试。',
        'error.fileCleanupFailed': '无法删除已保存的会话文件，它们可能正被其他进程占用。请重试。',
        'error.recordCleanupFailed': '已保存的文件已删除，但清理会话列表失败。请重试以完成清理。',
        'error.invalidSessionId': '会话标识符未被接受。请关闭此对话框后重试。',
        'error.network': '无法连接到 DSH。请确认 DSH 仍在运行，然后重试。',
        'error.networkTimeout': 'DSH 未及时响应。请确认它仍在运行，然后重试加载列表。',
        'error.artifactCleanupFailed': '部分所选产物未能清理。请重试以完成清理；已移除的项目不会重复处理。',
        'error.restoreFailed': '无法将所选项目恢复到之前的版本。请重试，或取消后检查当前文件。',
        'error.childCleanupFailed': '无法清理一个或多个子会话。请重试以完成移除。',
        'error.taskCleanupFailed': '无法清理一个或多个任务。请重试以完成移除。',
        'error.attachmentCleanupFailed': '无法清理一个或多个附件，它们可能正被其他进程占用。请重试以完成移除。',
        'error.pluginCleanupFailed': '无法完成一个或多个所选插件的卸载。请重试以完成清理；如果选中的是清理器自身，它会在 DSH 重启后完成移除。',
        'error.inventoryFailed': '无法准备会话相关记录的列表。请重试加载。',
        'error.resultUnconfirmedTimeout': 'DSH 未及时响应，删除可能仍然已经完成。请刷新会话列表，确认该会话是否已消失。可以安全重试，因为已移除的项目不会被再次删除。',
        'error.resultUnconfirmedNetwork': '与 DSH 的连接在确认删除前中断，删除可能仍然已经完成。请刷新会话列表，确认该会话是否已消失。可以安全重试，因为已移除的项目不会被再次删除。',
        'error.resultUnconfirmed': 'DSH 无法确认上一次删除请求是否完成，删除可能仍然已经发生。请刷新会话列表，确认该会话是否已消失。可以安全重试，因为已移除的项目不会被再次删除。',
        'error.staleSelection': '清理列表已过期。请关闭此对话框并重新打开，查看最新的选择。',
        'error.generic': '无法删除此已归档会话。请重试。',

        'notice.dismiss': '关闭通知',
        'notice.deleted': '已删除归档会话。',
        'notice.alreadyDeleted': '该归档会话此前已被删除。',
        'notice.pendingRestart': 'DSH 重启后，清理器会完成自身的移除。',
        'notice.warningTitle': '部分清理未完成',
        'notice.partial': '归档会话已删除，但部分所选项目未能移除。',
        'notice.refreshFailed': '归档会话已删除，但 DSH 无法刷新会话列表，列表中可能仍显示该会话。',
        'notice.completed': '已完成',
        'notice.notRemoved': '未移除',
        'notice.warnings': '警告数',
        'notice.unknownCode': '未知代码',
        'notice.countItem': '{label}：{count}',
        'count.files': '文件',
        'count.folders': '文件夹',
        'count.restores': '已恢复',
        'count.children': '子会话',
        'count.tasks': '任务',
        'count.attachments': '附件',
        'count.plugins': '插件',

        'bulk.title': '批量清理已归档会话',
        'bulk.description': '仅列出已归档的会话。在最终确认前不会移除任何内容；插件绝不会自动选中。',
        'bulk.scopedDescription': '仅列出属于此工作区的已归档会话。Host 在复核和删除时还会再次核验相同的工作区边界。',
        'bulk.scopeLabel': '工作区范围：{workspace}',
        'bulk.ageLabel': '最近活动',
        'bulk.ageAll': '不限时间',
        'bulk.age7': '最近 7 天',
        'bulk.age30': '最近 30 天',
        'bulk.age90': '最近 90 天',
        'bulk.flagLabel': '清单信号',
        'bulk.flagAll': '所有已归档会话',
        'bulk.rangeFrom': '起始序号 #',
        'bulk.rangeTo': '结束序号 #',
        'bulk.selectRange': '选择当前显示范围',
        'bulk.dateUnknown': '日期不可用',
        'bulk.indexTitle': '附件共享索引',
        'bulk.indexIdle': '就绪 · 已检查 {completed} 份日志',
        'bulk.indexScanning': '正在检查第 {current} / {total} 份日志 · {percent}%',
        'bulk.indexPaused': '已暂停 · 已完成 {completed}，剩余 {pending}',
        'bulk.indexIncomplete': '{count} 份日志的末尾压缩帧尚不完整，相关附件继续受保护',
        'bulk.pauseIndex': '暂停索引',
        'bulk.resumeIndex': '继续索引',
        'bulk.settingsTitle': '快照与索引设置',
        'bulk.snapshotsEnabled': '保留修改前的可选快照用于恢复',
        'bulk.secureStorage': '使用 DSH Credentials 托管的密钥加密新快照',
        'bulk.secureUnavailable': '当前配置无法使用 DSH 凭据服务。',
        'bulk.maxFile': '单个快照大小上限（MiB）',
        'bulk.maxSession': '每个会话的快照总上限（MiB）',
        'bulk.expiryDays': '闲置快照过期天数',
        'bulk.excludePatterns': '排除的敏感路径或文件名模式（每行一个）',
        'bulk.saveSettings': '保存快照设置',
        'bulk.savingSettings': '正在保存快照设置…',
        'bulk.settingsSaved': '快照设置已保存。',
        'bulk.settingsFailed': '无法保存快照设置。',
        'bulk.jobTitle': '批量清理任务',
        'bulk.jobWorkspace': '工作区：{workspace}',
        'bulk.jobOverall': '任务状态：{status}',
        'bulk.jobCounts': '已完成 {completed} · 处理中 {processing} · 排队 {queued} · 失败 {failed}',
        'bulk.jobHide': '转到后台继续',
        'bulk.jobUnconfirmed': '暂时无法刷新进度。持久任务仍在运行，正在重试…',
        'bulk.jobQueued': '排队中',
        'bulk.jobProcessing': '处理中',
        'bulk.jobCompleted': '已完成',
        'bulk.jobFailed': '失败',
        'bulk.jobRunning': '运行中',
        'bulk.jobCompletedWithWarnings': '完成但有警告',
        'bulk.jobSelected': '已选操作：{count} 项',
        'bulk.jobPendingIndex': '附件索引仍在准备，验证完成前共享附件会被保留。',
        'bulk.jobPendingReconciliation': '{count} 个会话的派生索引仍待核对。',
        'bulk.searchLabel': '搜索已归档会话',
        'bulk.searchPlaceholder': '按标题、工作区或会话 ID 后缀搜索…',
        'bulk.clearSearch': '清除搜索',
        'bulk.total': '已归档会话：{count} 个',
        'bulk.shown': '当前显示 {count} 个',
        'bulk.selectedSummary': '已选 {selected} / {total} 个会话',
        'bulk.selectAllShown': '全选当前显示的会话',
        'bulk.clearSelection': '清除选择',
        'bulk.reviewOne': '复核清理（1 个会话）',
        'bulk.reviewMany': '复核清理（{count} 个会话）',
        'bulk.pickerNote': '在清理复核页确认之前，不会删除任何内容。',
        'bulk.loadingList': '正在加载已归档会话…',
        'bulk.listErrorTitle': '无法加载已归档会话',
        'bulk.loadingPreview': '正在为 {count} 个已归档会话准备清理复核…',
        'bulk.targetCount': '{count} 个已选已归档会话',
        'bulk.targetCountOne': '1 个已选已归档会话',
        'bulk.previewErrorTitle': '无法准备批量清理复核',
        'bulk.retryPreview': '重试准备复核',
        'bulk.back': '返回选择会话',
        'bulk.reviewTitleOne': '删除 1 个已归档会话及其记录的活动？',
        'bulk.reviewTitle': '删除 {count} 个已归档会话及其记录的活动？',
        'bulk.targetLabel': '已选已归档会话',
        'bulk.showAll': '查看全部 {count} 个会话',
        'bulk.workspaceUnknown': '未分配工作区',
        'bulk.noArchivedTitle': '没有可清理的已归档会话',
        'bulk.noArchivedBody': '请先归档对话，之后它会显示在这里。',
        'bulk.noMatches': '没有符合搜索条件的已归档会话。',
        'bulk.skippedOne': '1 个会话被跳过，不会被删除。',
        'bulk.skippedMany': '{count} 个会话被跳过，不会被删除。',
        'bulk.emptyPreviewTitle': '没有可复核的会话',
        'bulk.emptyPreviewBody': '所选的会话都无法纳入此次清理；它们可能已被删除或不再处于归档状态。请返回重新选择。',
        'bulk.emptyArtifactsBody': '记录的活动里没有需要在这里单独处理的内容。如果继续，每个所选会话及其 DSH 记录仍会被删除；此设备上的其他内容不会被移除。',
        'bulk.alwaysTitle': '每个所选会话都会一并删除以下内容',
        'bulk.alwaysNote': '每个所选会话的对话记录、DSH 元数据和归档归属都会被移除，即使没有选择任何可选项目。',
        'bulk.optionalDescription': '此列表来自所选会话记录的活动。请逐项选择要移除或恢复的内容；未勾选的项目会保留。',
        'bulk.deleting': '正在删除 {count} 个已归档会话…',
        'bulk.confirmOne': '永久删除（1 个会话，已选 {items} 项）',
        'bulk.confirmMany': '永久删除（{sessions} 个会话，已选 {items} 项）',
        'bulk.retryOne': '重试删除（1 个会话，已选 {items} 项）',
        'bulk.retryMany': '重试删除（{sessions} 个会话，已选 {items} 项）',
        'bulk.footerSelected': '将删除 {sessions} 个已归档会话，并执行 {items} 项可选操作；未勾选的内容会保留。',
        'bulk.footerNone': '将删除 {sessions} 个已归档会话；未选择任何可选项目，所有可选内容都会保留。',
        'bulk.footerRetry': '重试会沿用相同的会话和项目选择；已移除的项目不会重复处理。',
        'bulk.notice.warningTitle': '批量清理需要留意',
        'bulk.notice.deletedOne': '已删除归档会话。',
        'bulk.notice.cancelled': '清理已取消；已完成会话的结果仍然保留。',
        'bulk.notice.deletedMany': '已删除 {count} 个已归档会话。',
        'bulk.notice.alreadyDeletedOne': '该已归档会话此前已被删除。',
        'bulk.notice.alreadyDeletedMany': '{count} 个已归档会话此前已被删除。',
        'bulk.notice.includingAlreadyDeleted': '其中此前已删除：{count}',
        'bulk.notice.refreshFailed': 'DSH 在处理请求后无法刷新会话列表，列表中可能仍显示已删除的会话。',
        'bulk.count.completed': '已完成',
        'bulk.count.failed': '失败',
        'bulk.count.warningSessions': '有警告的会话',
        'error.archiveListFailed': '无法加载已归档会话列表。请重试。',
        'error.bulkInventoryFailed': '无法准备批量清理复核。请重试。',
        'error.bulkPreviewTimeout': '准备清理复核耗时过长。请重试；没有删除任何会话。',
        'error.tooManySessions': '一次最多可清理 500 个已归档会话。请返回并减少选择。',
        'error.invalidSelection': '请至少选择一个已归档会话，然后重试。',
        'error.bulkDeleteGeneric': '无法完成批量清理。请重试。',
        'error.workspaceRequired': '请从某个工作区中的已归档会话打开批量清理。',
        'error.workspaceScope': '工作区已变化，或所选会话已不再归档于其中。Host 不会接受此工作区之外的会话；请重新打开列表。',
        'error.jobStartFailed': '无法保存持久清理任务。请刷新任务列表或重试。',
        'error.descendantsNotSelected': 'DSH 删除已归档的根会话时会同时删除其所有子对话。请返回并选上所有相关对话，或保留此根会话。',
        'error.relatedSessionLive': '此相关会话只能随其已归档的根会话一起删除。请改为选择根会话。',
        'error.sessionReleaseTimeout': 'DSH 未能在时限内释放此会话的打开句柄。请停止其活动工作后重试。',
        'error.sessionDeleteFailed': 'DSH 尚未确认删除此归档会话。已完成的内部步骤已有检查点；请重试完成，或确认没有其他进程占用该会话。',
        'notice.reconciliationInfo': 'DSH 搜索索引是可重建的派生数据，会在后台自动核对；不会计入清理失败。',
        'bulk.indexDeferred': '清理任务或对话回合运行期间自动延后，空闲后恢复索引',
        'bulk.flagTracked': '有确实可移除或恢复的项目',
        'bulk.flagWarnings': '有受保护或需复核的项目',
        'bulk.trackedTag': '可实际移除/恢复的项目',
        'bulk.warningTag': '受保护/需复核的项目',
        'bulk.jobCancelled': '已取消',
        'bulk.jobRetryFailed': '重试失败项（{count}）',
        'bulk.jobCancelQueued': '取消待处理项（{count}）',
        'bulk.jobRetrying': '正在重新排队失败项…',
        'bulk.jobCancelRequested': '已请求取消。当前会话会完成正在执行的操作；其余待处理会话不会开始。',
        'bulk.jobAttempts': '尝试次数：{count}',
        'bulk.jobOutcome': '结果',
        'bulk.settingsJobRetention': '已完成任务历史保留天数',
        'bulk.settingsWorkspaceExpiry': '此工作区的快照保留天数（留空则使用默认值）',
        'maintenance.title': '清理维护中心',
        'maintenance.jobs': '任务与队列',
        'maintenance.noJobs': '没有保存的清理任务。',
        'maintenance.index': '附件索引',
        'maintenance.snapshots': '快照存储',
        'maintenance.snapshotCounts': '{sessions} 个会话 · 明文 {plaintext} · 加密 {encrypted} · {bytes}',
        'maintenance.snapshotExpired': '{count} 个会话的快照已超过保留期限。',
        'maintenance.migrate': '将明文快照迁移为加密存储',
        'maintenance.rotate': '轮换密钥并重新加密快照',
        'maintenance.purge': '清除全部已捕获快照',
        'maintenance.purgeConfirm': '要清除全部已捕获的快照吗？观察记录仍会保留，但被捕获的原版将无法恢复。',
        'maintenance.expire': '立即清理过期快照',
        'maintenance.retry': '重试延后的缓存清理',
        'maintenance.reconciliation': '派生索引',
        'maintenance.projectionVerified': '投影缓存已核验。',
        'maintenance.projectionPending': '{count} 个会话的投影缓存清理已延后；持久会话本身已被移除。',
        'maintenance.projectionPendingLabel': '待清理投影缓存：{count}',
        'maintenance.searchAutomatic': 'DSH sessionSearch 会自动核对；无需手动或由插件修改搜索索引。',
        'maintenance.searchDisabled': '当前配置已停用 DSH 内容搜索。',
        'maintenance.securityUnavailable': 'DSH Credentials 当前不可用，无法加密或轮换密钥。',
        'maintenance.busy': '正在执行维护操作…',
        'maintenance.done': '维护操作已完成。',
        'maintenance.failed': '维护操作未完成；只要可能，现有快照均已保留。',
        'maintenance.refresh': '刷新',
        'maintenance.migrated': '已处理 {count} 个快照。',
      },
    }

    const ERROR_KEYS = {
      NOT_ARCHIVED: 'error.notArchived',
      SESSION_LIVE: 'error.sessionLive',
      SESSION_ACTIVE: 'error.sessionActive',
      SESSION_CLOSE_FAILED: 'error.sessionCloseFailed',
      SESSION_RELEASE_TIMEOUT: 'error.sessionReleaseTimeout',
      SESSION_DELETE_FAILED: 'error.sessionDeleteFailed',
      RELATED_SESSION_LIVE: 'error.relatedSessionLive',
      DESCENDANTS_NOT_SELECTED: 'error.descendantsNotSelected',
      UNSUPPORTED_STORAGE: 'error.unsupportedStorage',
      CACHE_CLEANUP_FAILED: 'error.cacheCleanupFailed',
      FILE_CLEANUP_FAILED: 'error.fileCleanupFailed',
      RECORD_CLEANUP_FAILED: 'error.recordCleanupFailed',
      INVALID_SESSION_ID: 'error.invalidSessionId',
      INVALID_REQUEST: 'error.invalidSessionId',
      NETWORK_ERROR: 'error.network',
      ARTIFACT_CLEANUP_FAILED: 'error.artifactCleanupFailed',
      RESTORE_FAILED: 'error.restoreFailed',
      CHILD_CLEANUP_FAILED: 'error.childCleanupFailed',
      TASK_CLEANUP_FAILED: 'error.taskCleanupFailed',
      ATTACHMENT_CLEANUP_FAILED: 'error.attachmentCleanupFailed',
      PLUGIN_CLEANUP_FAILED: 'error.pluginCleanupFailed',
      INVENTORY_FAILED: 'error.inventoryFailed',
      STALE_SELECTION: 'error.staleSelection',
      GENERIC: 'error.generic',
    }

    const ACTIONS = ['delete', 'restore', 'uninstall', 'none']
    const REMOVED_KEYS = ['files', 'folders', 'restores', 'children', 'tasks', 'attachments', 'plugins']
    const ACTION_BADGES = {
      delete: 'badge.delete',
      restore: 'badge.restore',
      uninstall: 'badge.uninstall',
      none: 'badge.protected',
    }

    const CSS = `
.dsh-asc-menu-item {
  position: relative;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  min-height: var(--dsh-menu-row-height, 34px);
  margin-top: 5px;
  padding: 6px 8px;
  border: none;
  border-radius: var(--dsw-radius-md, 8px);
  background: transparent;
  cursor: pointer;
  font: inherit;
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-state-error-primary);
  text-align: left;
  transition: background-color 120ms ease;
}
.dsh-asc-menu-item::before {
  content: '';
  position: absolute;
  left: 8px;
  right: 8px;
  top: -3px;
  height: 1px;
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 24%, transparent);
  pointer-events: none;
}
@media (hover: hover) {
  .dsh-asc-menu-item:hover {
    background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 11%, transparent);
  }
}
.dsh-asc-menu-item:focus-visible {
  outline: 2px solid var(--dsw-alias-state-error-primary);
  outline-offset: -1px;
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 15%, transparent);
}
.dsh-asc-menu-icon {
  flex: none;
  width: 14px;
  height: 14px;
  color: currentColor;
}
.dsh-asc-menu-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dsh-asc-root {
  pointer-events: auto;
  position: fixed;
  inset: 0;
  z-index: 1200;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}
.dsh-asc-mask {
  position: absolute;
  inset: 0;
  background: color-mix(in srgb, var(--dsw-alias-bg-base) 64%, transparent);
  backdrop-filter: blur(5px);
}
.dsh-asc-dialog {
  box-sizing: border-box;
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  width: min(820px, calc(100vw - 32px));
  max-height: min(88vh, 900px);
  overflow: hidden;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 18px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 14px;
  line-height: 22px;
  box-shadow: 0 24px 64px color-mix(in srgb, var(--dsw-alias-bg-base) 55%, transparent);
}
.dsh-asc-dialog:focus {
  outline: none;
}
.dsh-asc-header {
  flex: none;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 22px 24px 12px;
}
.dsh-asc-heading {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}
.dsh-asc-icon-tile {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  box-sizing: border-box;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 24%, transparent);
  border-radius: 11px;
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, transparent);
  color: var(--dsw-alias-state-error-primary);
}
.dsh-asc-warning-icon {
  flex: none;
  display: block;
  width: 21px;
  height: 21px;
  color: currentColor;
}
.dsh-asc-title {
  margin: 0;
  min-width: 0;
  font-size: 20px;
  line-height: 28px;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: var(--dsw-alias-label-primary);
  overflow-wrap: anywhere;
}
.dsh-asc-close {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: none;
  border-radius: var(--dsw-radius-sm, 8px);
  background: transparent;
  cursor: pointer;
  color: var(--dsw-alias-label-secondary);
  transition: background-color 120ms ease, color 120ms ease;
}
@media (hover: hover) {
  .dsh-asc-close:hover:not([aria-disabled='true']) {
    background: var(--dsw-alias-interactive-bg-hover-solid);
    color: var(--dsw-alias-label-primary);
  }
}
.dsh-asc-close:focus-visible,
.dsh-asc-button:focus-visible,
.dsh-asc-toggle:focus-visible,
.dsh-asc-notice-dismiss:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}
.dsh-asc-close[aria-disabled='true'] {
  cursor: not-allowed;
  opacity: 0.45;
}
.dsh-asc-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 2px 24px 20px;
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--dsw-alias-label-secondary) 42%, transparent) transparent;
}
.dsh-asc-scroll::-webkit-scrollbar { width: 10px; }
.dsh-asc-scroll::-webkit-scrollbar-track { background: transparent; }
.dsh-asc-scroll::-webkit-scrollbar-thumb {
  border: 3px solid transparent;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-label-secondary) 42%, transparent);
  background-clip: padding-box;
}
.dsh-asc-target {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 5px 10px;
  margin: 0 0 14px;
  padding: 10px 12px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 64%, transparent);
}
.dsh-asc-target-label {
  flex: none;
  font-size: 11px;
  line-height: 16px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--dsw-alias-label-secondary);
}
.dsh-asc-target-title {
  min-width: 0;
  font-size: 14px;
  line-height: 20px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
  overflow-wrap: anywhere;
  word-break: break-word;
}
.dsh-asc-danger {
  margin: 0 0 12px;
  padding: 12px 14px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 32%, transparent);
  border-left: 3px solid var(--dsw-alias-state-error-primary);
  border-radius: 10px;
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, transparent);
}
.dsh-asc-danger-title {
  margin: 0;
  font-size: 13px;
  line-height: 20px;
  font-weight: 600;
  color: var(--dsw-alias-state-error-primary);
}
.dsh-asc-danger-text {
  margin: 3px 0 0;
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-primary);
  overflow-wrap: anywhere;
}
.dsh-asc-always {
  margin: 0 0 16px;
  padding: 12px 14px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  background: color-mix(in srgb, var(--dsw-alias-bg-base) 28%, transparent);
}
.dsh-asc-always-title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 8px;
  font-size: 13px;
  line-height: 20px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}
.dsh-asc-always-mark {
  flex: none;
  width: 6px;
  height: 6px;
  margin: 0 2px;
  border-radius: 50%;
  background: var(--dsw-alias-state-error-primary);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-state-error-primary) 15%, transparent);
}
.dsh-asc-always-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.dsh-asc-always-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 9px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 16%, transparent);
  border-radius: 7px;
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 7%, var(--dsw-alias-bg-layer-1));
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-primary);
}
.dsh-asc-always-chip::before {
  content: '';
  flex: none;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--dsw-alias-state-error-primary);
}
.dsh-asc-always-note {
  margin: 8px 0 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}
.dsh-asc-optional-head { margin: 0 0 10px; }
.dsh-asc-optional-title {
  margin: 0;
  font-size: 15px;
  line-height: 22px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}
.dsh-asc-optional-desc {
  margin: 3px 0 0;
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-secondary);
  overflow-wrap: anywhere;
}
.dsh-asc-optional-note {
  margin: 0 0 10px;
  padding: 8px 10px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 22%, transparent);
  border-radius: 8px;
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 8%, transparent);
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-primary);
  overflow-wrap: anywhere;
}
.dsh-asc-optional-note-warn {
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 26%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 7%, transparent);
}
.dsh-asc-selection {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 10px;
  box-sizing: border-box;
  min-height: 46px;
  margin: 0 0 10px;
  padding: 7px 9px 7px 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 64%, transparent);
}
.dsh-asc-master {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 30px;
  padding: 0 6px 0 2px;
  border-radius: 7px;
  cursor: pointer;
  font-size: 13px;
  line-height: 20px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
  user-select: none;
}
.dsh-asc-master:has(.dsh-asc-checkbox:disabled) {
  cursor: not-allowed;
  color: var(--dsw-alias-label-secondary);
}
.dsh-asc-checkbox {
  flex: none;
  width: 18px;
  height: 18px;
  margin: 0;
  accent-color: var(--dsw-alias-brand-primary);
  cursor: pointer;
}
.dsh-asc-checkbox:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}
.dsh-asc-checkbox:disabled { cursor: not-allowed; }
.dsh-asc-selection-count {
  margin-left: auto;
  padding: 2px 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-label-secondary) 10%, transparent);
  font-size: 12px;
  line-height: 18px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
  white-space: nowrap;
}
.dsh-asc-clear {
  flex: none;
  min-height: 30px;
  padding: 0 9px;
  border: 1px solid transparent;
  border-radius: 7px;
  background: transparent;
  cursor: pointer;
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
  white-space: nowrap;
}
@media (hover: hover) {
  .dsh-asc-clear:hover:not([aria-disabled='true']) {
    background: var(--dsw-alias-interactive-bg-hover-solid);
    color: var(--dsw-alias-label-primary);
  }
}
.dsh-asc-clear:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 1px;
}
.dsh-asc-clear[aria-disabled='true'] {
  cursor: not-allowed;
  opacity: 0.45;
}
.dsh-asc-alert {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  box-sizing: border-box;
  margin: 0 0 12px;
  padding: 10px 12px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 32%, transparent);
  border-radius: 9px;
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 9%, transparent);
}
.dsh-asc-alert-icon {
  flex: none;
  width: 18px;
  height: 18px;
  margin-top: 1px;
  color: var(--dsw-alias-state-error-primary);
}
.dsh-asc-alert-text {
  min-width: 0;
  margin: 0;
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-primary);
  overflow-wrap: anywhere;
}
.dsh-asc-work-status {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 10px;
  padding: 8px 10px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 24%, transparent);
  border-radius: 8px;
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, transparent);
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-primary);
}
.dsh-asc-spinner {
  flex: none;
  display: inline-block;
  box-sizing: border-box;
  width: 14px;
  height: 14px;
  border: 2px solid color-mix(in srgb, currentColor 28%, transparent);
  border-top-color: currentColor;
  border-radius: 50%;
  animation: dsh-asc-spin 0.8s linear infinite;
}
.dsh-asc-spinner-large {
  width: 28px;
  height: 28px;
  border-width: 3px;
}
.dsh-asc-groups {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.dsh-asc-group {
  overflow: hidden;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 11px;
  background: color-mix(in srgb, var(--dsw-alias-bg-base) 22%, transparent);
}
.dsh-asc-group-head {
  display: flex;
  align-items: center;
  gap: 1px;
  box-sizing: border-box;
  min-height: 48px;
  padding: 5px 8px 5px 7px;
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 42%, transparent);
}
.dsh-asc-group-check {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  min-height: 34px;
  border-radius: 7px;
  cursor: pointer;
}
.dsh-asc-group-check:has(.dsh-asc-checkbox:disabled) { cursor: not-allowed; }
.dsh-asc-toggle {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 36px;
  padding: 4px 4px 4px 2px;
  border: none;
  border-radius: 7px;
  background: transparent;
  cursor: pointer;
  font: inherit;
  color: var(--dsw-alias-label-primary);
  text-align: left;
}
@media (hover: hover) {
  .dsh-asc-toggle:hover:not([aria-disabled='true']) {
    background: var(--dsw-alias-interactive-bg-hover-solid);
  }
}
.dsh-asc-toggle:focus-visible { outline-offset: -2px; }
.dsh-asc-toggle[aria-disabled='true'] {
  cursor: not-allowed;
  opacity: 0.72;
}
.dsh-asc-group-accent {
  flex: none;
  width: 7px;
  height: 7px;
  margin: 0 3px 0 2px;
  border-radius: 50%;
  background: var(--dsw-alias-state-error-primary);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-state-error-primary) 15%, transparent);
}
.dsh-asc-group-restore .dsh-asc-group-accent {
  background: var(--dsw-alias-state-warn-primary);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-state-warn-primary) 15%, transparent);
}
.dsh-asc-group-plugins .dsh-asc-group-accent {
  background: var(--dsw-alias-brand-primary);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-brand-primary) 15%, transparent);
}
.dsh-asc-group-title {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 13px;
  line-height: 20px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
  overflow-wrap: anywhere;
  word-break: break-word;
}
.dsh-asc-group-count {
  flex: none;
  margin-left: auto;
  padding: 2px 7px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-label-secondary) 10%, transparent);
  font-size: 12px;
  line-height: 18px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
  white-space: nowrap;
}
.dsh-asc-chevron {
  flex: none;
  width: 16px;
  height: 16px;
  color: var(--dsw-alias-label-secondary);
  transform: rotate(-90deg);
  transition: transform 140ms ease;
}
.dsh-asc-chevron-open { transform: rotate(0deg); }
.dsh-asc-group-body {
  padding: 0 8px 4px 12px;
  border-top: 1px solid var(--dsw-alias-border-l1);
}
.dsh-asc-group-desc {
  margin: 10px 4px 8px 2px;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
  overflow-wrap: anywhere;
}
.dsh-asc-plugin-note {
  margin: 0 4px 8px 2px;
  padding: 7px 9px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 20%, transparent);
  border-radius: 7px;
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, transparent);
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-primary);
  overflow-wrap: anywhere;
}
.dsh-asc-items { display: flex; flex-direction: column; }
.dsh-asc-item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  box-sizing: border-box;
  padding: 10px 6px 10px 3px;
  border-radius: 8px;
  cursor: pointer;
}
.dsh-asc-item + .dsh-asc-item {
  border-top: 1px solid color-mix(in srgb, var(--dsw-alias-border-l1) 76%, transparent);
  border-top-left-radius: 0;
  border-top-right-radius: 0;
}
@media (hover: hover) {
  .dsh-asc-item:hover:not(.dsh-asc-item-disabled) {
    background: color-mix(in srgb, var(--dsw-alias-label-primary) 4%, transparent);
  }
}
.dsh-asc-item:has(.dsh-asc-checkbox:checked) {
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 5%, transparent);
}
.dsh-asc-item-disabled { cursor: not-allowed; }
.dsh-asc-item-disabled .dsh-asc-checkbox { opacity: 0.5; }
.dsh-asc-item-checkbox { margin-top: 2px; }
.dsh-asc-item-content {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.dsh-asc-item-top {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px 7px;
  min-width: 0;
}
.dsh-asc-item-title {
  min-width: 0;
  font-size: 13px;
  line-height: 20px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
  overflow-wrap: anywhere;
  word-break: break-word;
}
.dsh-asc-item-disabled .dsh-asc-item-title { color: var(--dsw-alias-label-secondary); }
.dsh-asc-badge {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  padding: 1px 6px;
  box-sizing: border-box;
  border: 1px solid transparent;
  border-radius: 5px;
  font-size: 11px;
  line-height: 16px;
  font-weight: 600;
  letter-spacing: 0.01em;
  overflow-wrap: anywhere;
}
.dsh-asc-badge-delete,
.dsh-asc-badge-uninstall {
  color: var(--dsw-alias-state-error-primary);
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 20%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent);
}
.dsh-asc-badge-restore {
  color: var(--dsw-alias-state-warn-primary);
  border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 24%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 10%, transparent);
}
.dsh-asc-badge-protected {
  color: var(--dsw-alias-state-success-primary);
  border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 22%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 10%, transparent);
}
.dsh-asc-badge-unavailable,
.dsh-asc-badge-host {
  color: var(--dsw-alias-label-secondary);
  border-color: var(--dsw-alias-border-l1);
  background: color-mix(in srgb, var(--dsw-alias-label-secondary) 10%, transparent);
}
.dsh-asc-badge-cleaner {
  color: var(--dsw-alias-brand-primary);
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 22%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent);
}
.dsh-asc-size {
  flex: none;
  font-size: 11px;
  line-height: 16px;
  color: var(--dsw-alias-label-secondary);
  white-space: nowrap;
}
.dsh-asc-subtitle {
  display: block;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
  overflow-wrap: anywhere;
  word-break: break-word;
}
.dsh-asc-path {
  display: block;
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 11.5px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
  white-space: normal;
  overflow-wrap: anywhere;
  word-break: break-word;
}
.dsh-asc-reason {
  display: block;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
  overflow-wrap: anywhere;
  word-break: break-word;
}
.dsh-asc-self-note {
  display: block;
  margin-top: 1px;
  font-size: 12px;
  line-height: 18px;
  font-weight: 500;
  color: var(--dsw-alias-state-warn-primary);
  overflow-wrap: anywhere;
}
.dsh-asc-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  box-sizing: border-box;
  margin: 2px 0 0;
  padding: 28px 24px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 11px;
  background: color-mix(in srgb, var(--dsw-alias-bg-base) 22%, transparent);
  text-align: center;
}
.dsh-asc-empty-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  margin-bottom: 2px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 11%, transparent);
  color: var(--dsw-alias-state-success-primary);
}
.dsh-asc-empty-title {
  margin: 0;
  font-size: 14px;
  line-height: 20px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}
.dsh-asc-empty-body {
  max-width: 560px;
  margin: 0;
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-secondary);
  overflow-wrap: anywhere;
}
.dsh-asc-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  box-sizing: border-box;
  min-height: 230px;
  padding: 28px 24px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 11px;
  background: color-mix(in srgb, var(--dsw-alias-bg-base) 22%, transparent);
  text-align: center;
}
.dsh-asc-state > .dsh-asc-alert {
  align-self: stretch;
  margin: 0;
  padding: 15px 16px;
  border-radius: 11px;
  text-align: left;
}
.dsh-asc-state > .dsh-asc-alert .dsh-asc-alert-icon { width: 20px; height: 20px; }
.dsh-asc-state > .dsh-asc-alert .dsh-asc-alert-text { font-size: 14px; line-height: 22px; }
.dsh-asc-state-title {
  max-width: 560px;
  margin: 0;
  font-size: 14px;
  line-height: 22px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
  overflow-wrap: anywhere;
}
.dsh-asc-footer {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 10px 16px;
  padding: 14px 24px;
  border-top: 1px solid var(--dsw-alias-border-l1);
  background: color-mix(in srgb, var(--dsw-alias-bg-base) 26%, transparent);
}
.dsh-asc-footer-note {
  flex: 1 1 220px;
  min-width: 0;
  margin: 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
  overflow-wrap: anywhere;
}
.dsh-asc-actions {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px;
  margin-left: auto;
}
.dsh-asc-button {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 38px;
  padding: 0 15px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md, 8px);
  background: transparent;
  cursor: pointer;
  font: inherit;
  font-size: 13px;
  line-height: 20px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
  white-space: nowrap;
  transition: background-color 120ms ease, border-color 120ms ease, opacity 120ms ease;
}
@media (hover: hover) {
  .dsh-asc-button:hover:not([aria-disabled='true']) {
    background: var(--dsw-alias-interactive-bg-hover-solid);
  }
}
.dsh-asc-button[aria-disabled='true'] {
  cursor: not-allowed;
  opacity: 0.55;
}
.dsh-asc-button-primary {
  border-color: transparent;
  background: var(--dsw-alias-brand-primary);
  color: #fff;
  font-weight: 600;
}
@media (hover: hover) {
  .dsh-asc-button-primary:hover:not([aria-disabled='true']) {
    background: color-mix(in srgb, var(--dsw-alias-brand-primary) 88%, var(--dsw-alias-label-primary));
  }
}
.dsh-asc-button-danger {
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 74%, transparent);
  background: var(--dsw-alias-state-error-primary);
  /* Explicit ink keeps the label readable on the bright error accent. */
  color: #1b1115;
  font-weight: 600;
}
@media (hover: hover) {
  .dsh-asc-button-danger:hover:not([aria-disabled='true']) {
    background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 88%, var(--dsw-alias-label-primary));
  }
}
.dsh-asc-button-danger[aria-disabled='true'] { opacity: 0.64; }

.dsh-asc-notice {
  pointer-events: auto;
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 1150;
  box-sizing: border-box;
  width: min(400px, calc(100vw - 32px));
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 13px 12px 13px 14px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-left: 3px solid var(--dsw-alias-state-success-primary);
  border-radius: 12px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 20px;
  box-shadow: 0 14px 36px color-mix(in srgb, var(--dsw-alias-bg-base) 45%, transparent);
}
.dsh-asc-notice-warning { border-left-color: var(--dsw-alias-state-warn-primary); }
.dsh-asc-notice-icon {
  flex: none;
  width: 20px;
  height: 20px;
  margin-top: 1px;
  color: var(--dsw-alias-state-success-primary);
}
.dsh-asc-notice-warning .dsh-asc-notice-icon { color: var(--dsw-alias-state-warn-primary); }
.dsh-asc-notice-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
  overflow-wrap: anywhere;
  word-break: break-word;
}
.dsh-asc-notice-title {
  margin: 0;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}
.dsh-asc-notice-text {
  margin: 0;
  color: var(--dsw-alias-label-primary);
}
.dsh-asc-notice-meta {
  margin: 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}
.dsh-asc-notice-dismiss {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  margin: -4px -3px -3px 0;
  padding: 0;
  border: none;
  border-radius: 7px;
  background: transparent;
  cursor: pointer;
  color: var(--dsw-alias-label-secondary);
}
@media (hover: hover) {
  .dsh-asc-notice-dismiss:hover {
    background: var(--dsw-alias-interactive-bg-hover-solid);
    color: var(--dsw-alias-label-primary);
  }
}
.dsh-asc-notice-dismiss:focus-visible { outline-offset: 1px; }

@keyframes dsh-asc-spin {
  to { transform: rotate(360deg); }
}
@media (prefers-reduced-motion: reduce) {
  .dsh-asc-spinner { animation: none; }
  .dsh-asc-menu-item,
  .dsh-asc-close,
  .dsh-asc-chevron,
  .dsh-asc-button { transition: none; }
}
@media (max-width: 560px) {
  .dsh-asc-header { padding: 18px 16px 10px; gap: 10px; }
  .dsh-asc-heading { gap: 10px; }
  .dsh-asc-title { font-size: 18px; line-height: 26px; }
  .dsh-asc-scroll { padding: 2px 16px 16px; }
  .dsh-asc-footer { padding: 12px 16px; gap: 10px; }
  .dsh-asc-footer-note { flex-basis: 100%; }
  .dsh-asc-actions { width: 100%; }
  .dsh-asc-actions .dsh-asc-button { flex: 1 1 auto; }
  .dsh-asc-state { padding: 24px 16px; }
  .dsh-asc-empty { padding: 24px 16px; }
  .dsh-asc-notice { right: 16px; bottom: 16px; }
}
`

    const BULK_CSS = `
.dsh-asc-bulk-intro {
  margin: 0 0 12px;
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-secondary);
  overflow-wrap: anywhere;
}
.dsh-asc-bulk-search { position: relative; margin: 0 0 9px; }
.dsh-asc-bulk-input {
  box-sizing: border-box;
  display: block;
  width: 100%;
  height: 38px;
  padding: 0 40px 0 12px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 9px;
  outline: none;
  background: color-mix(in srgb, var(--dsw-alias-bg-base) 30%, transparent);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  line-height: 20px;
}
.dsh-asc-bulk-input::placeholder { color: var(--dsw-alias-label-secondary); opacity: 0.86; }
.dsh-asc-bulk-input:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 1px;
}
.dsh-asc-bulk-search-clear {
  position: absolute;
  top: 4px;
  right: 4px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  padding: 0;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
}
@media (hover: hover) {
  .dsh-asc-bulk-search-clear:hover {
    background: var(--dsw-alias-interactive-bg-hover-solid);
    color: var(--dsw-alias-label-primary);
  }
}
.dsh-asc-bulk-search-clear:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 1px;
}
.dsh-asc-bulk-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 10px;
  margin: 0 0 10px;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}
.dsh-asc-bulk-meta-dot {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: var(--dsw-alias-label-secondary);
}
.dsh-asc-bulk-list {
  overflow-x: hidden;
  overflow-y: auto;
  max-height: min(40vh, 380px);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 11px;
  background: color-mix(in srgb, var(--dsw-alias-bg-base) 22%, transparent);
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--dsw-alias-label-secondary) 42%, transparent) transparent;
}
.dsh-asc-bulk-list .dsh-asc-item {
  padding: 10px 12px;
  border-radius: 0;
}
.dsh-asc-bulk-list .dsh-asc-item + .dsh-asc-item {
  border-top: 1px solid color-mix(in srgb, var(--dsw-alias-border-l1) 76%, transparent);
  border-radius: 0;
}
.dsh-asc-bulk-list .dsh-asc-item-title { font-weight: 500; }
.dsh-asc-bulk-nomatch {
  margin: 0;
  padding: 22px 16px;
  border: 1px dashed var(--dsw-alias-border-l2);
  border-radius: 11px;
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-secondary);
  text-align: center;
  overflow-wrap: anywhere;
}
.dsh-asc-bulk-target { display: block; }
.dsh-asc-bulk-target-head {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 5px 10px;
}
.dsh-asc-bulk-target-count {
  min-width: 0;
  font-size: 14px;
  line-height: 20px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}
.dsh-asc-bulk-target-titles {
  display: flex;
  flex-wrap: wrap;
  gap: 5px 6px;
  margin-top: 7px;
}
.dsh-asc-bulk-target-chip {
  display: inline-block;
  max-width: 100%;
  box-sizing: border-box;
  padding: 2px 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 6px;
  background: color-mix(in srgb, var(--dsw-alias-bg-base) 24%, transparent);
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-primary);
  overflow-wrap: anywhere;
  word-break: break-word;
}
.dsh-asc-bulk-more { margin-top: 8px; }
.dsh-asc-bulk-more > summary {
  width: fit-content;
  border-radius: 5px;
  cursor: pointer;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}
.dsh-asc-bulk-more > summary:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}
.dsh-asc-bulk-more-list {
  max-height: 144px;
  overflow-y: auto;
  margin: 6px 0 0;
  padding: 0;
  list-style: none;
  scrollbar-width: thin;
}
.dsh-asc-bulk-more-list li {
  padding: 3px 2px;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
  overflow-wrap: anywhere;
  word-break: break-word;
}
.dsh-asc-bulk-warning {
  box-sizing: border-box;
  margin: 0 0 12px;
  padding: 11px 13px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 30%, transparent);
  border-left: 3px solid var(--dsw-alias-state-warn-primary);
  border-radius: 10px;
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 8%, transparent);
}
.dsh-asc-bulk-warning-title {
  margin: 0;
  font-size: 13px;
  line-height: 20px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
  overflow-wrap: anywhere;
}
.dsh-asc-v13-panel {
  margin: 0 0 10px; padding: 9px 11px; border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px; font-size: 12px; line-height: 18px;
  color: var(--dsw-alias-label-secondary);
  background: color-mix(in srgb, var(--dsw-alias-bg-base) 24%, transparent);
}
.dsh-asc-v13-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 9px; margin: 0 0 8px; }
.dsh-asc-v13-row label { display: inline-flex; flex-direction: column; gap: 3px; font-size: 11px; }
.dsh-asc-v13-row select, .dsh-asc-v13-row input[type="number"], .dsh-asc-v13-settings input[type="number"], .dsh-asc-v13-settings textarea {
  box-sizing: border-box; min-height: 30px; padding: 4px 7px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 7px;
  background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit;
}
.dsh-asc-v13-row input[type="number"] { width: 68px; }
.dsh-asc-v13-settings { margin: 0 0 10px; }
.dsh-asc-v13-settings summary { cursor: pointer; min-height: 30px; padding: 5px 0; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.dsh-asc-v13-settings .dsh-asc-v13-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 12px; padding: 8px 0; }
.dsh-asc-v13-settings label { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.dsh-asc-v13-settings label.dsh-asc-v13-wide { grid-column: 1 / -1; }
.dsh-asc-v13-settings textarea { min-height: 72px; resize: vertical; width: 100%; }
.dsh-asc-v13-settings input[type="checkbox"] { accent-color: var(--dsw-alias-brand-primary); }
.dsh-asc-v13-progress { height: 5px; margin: 5px 0 8px; border-radius: 4px; overflow: hidden; background: color-mix(in srgb, var(--dsw-alias-label-secondary) 20%, transparent); }
.dsh-asc-v13-progress > span { display: block; height: 100%; background: var(--dsw-alias-brand-primary); transition: width 180ms linear; }
.dsh-asc-v13-job-list { list-style: none; margin: 10px 0 0; padding: 0; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; overflow: hidden; }
.dsh-asc-v13-job-list li { display: flex; justify-content: space-between; gap: 10px; padding: 9px 11px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
.dsh-asc-v13-job-list li + li { border-top: 1px solid var(--dsw-alias-border-l1); }
.dsh-asc-v13-job-list strong { color: var(--dsw-alias-label-primary); font-weight: 600; }
.dsh-asc-v13-tags { display: inline-flex; flex-wrap: wrap; gap: 4px; margin-left: 5px; }
.dsh-asc-v13-tags span { padding: 1px 5px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 5px; font-size: 10px; }
.dsh-asc-v13-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.dsh-asc-v13-small { padding: 4px 9px !important; min-height: 28px !important; font-size: 12px !important; }
.dsh-asc-bulk-warning-codes {
  margin: 3px 0 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
  overflow-wrap: anywhere;
}
@media (max-width: 560px) {
  .dsh-asc-bulk-list .dsh-asc-item { padding: 10px 9px; }
}
`

    function TrashIcon({ className }) {
      return h('svg', {
        className,
        viewBox: '0 0 16 16',
        width: 14,
        height: 14,
        fill: 'none',
        'aria-hidden': 'true',
        focusable: 'false',
      },
        h('path', {
          d: 'M2.5 4.5h11M6 4.5V3.2c0-.39.31-.7.7-.7h2.6c.39 0 .7.31.7.7v1.3M4 4.5l.65 8.15c.06.78.72 1.35 1.5 1.35h3.7c.78 0 1.44-.57 1.5-1.35L12 4.5M6.6 7v4.2M9.4 7v4.2',
          stroke: 'currentColor',
          strokeWidth: 1.5,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
      )
    }

    function BulkTrashIcon({ className }) {
      return h('svg', {
        className,
        viewBox: '0 0 18 18',
        width: 14,
        height: 14,
        fill: 'none',
        'aria-hidden': 'true',
        focusable: 'false',
      },
        h('path', {
          d: 'M1.8 4.1h5M1.8 7h3.2M2.4 9.9h5.1',
          stroke: 'currentColor',
          strokeWidth: 1.35,
          strokeLinecap: 'round',
          opacity: 0.82,
        }),
        h('path', {
          d: 'M8.9 5.3h7.1M11.6 5.3V4.1c0-.36.29-.65.65-.65h1.3c.36 0 .65.29.65.65v1.2M9.9 5.3l.45 7.45c.04.6.54 1.07 1.14 1.07h1.82c.6 0 1.1-.47 1.14-1.07l.45-7.45M11.9 7.7v3.85M13.95 7.7v3.85',
          stroke: 'currentColor',
          strokeWidth: 1.35,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
      )
    }

    function WarningIcon({ className }) {
      return h('svg', {
        className,
        viewBox: '0 0 24 24',
        width: 20,
        height: 20,
        fill: 'none',
        'aria-hidden': 'true',
        focusable: 'false',
      },
        h('path', {
          d: 'M12 3.6 22 20H2L12 3.6Z',
          stroke: 'currentColor',
          strokeWidth: 1.8,
          strokeLinejoin: 'round',
        }),
        h('path', {
          d: 'M12 9.2v5.1',
          stroke: 'currentColor',
          strokeWidth: 1.8,
          strokeLinecap: 'round',
        }),
        h('circle', { cx: 12, cy: 17.1, r: 1.05, fill: 'currentColor' }),
      )
    }

    function CloseIcon() {
      return h('svg', {
        viewBox: '0 0 14 14',
        width: 14,
        height: 14,
        fill: 'none',
        'aria-hidden': 'true',
        focusable: 'false',
      },
        h('path', {
          d: 'M3 3l8 8M11 3l-8 8',
          stroke: 'currentColor',
          strokeWidth: 1.5,
          strokeLinecap: 'round',
        }),
      )
    }

    function ChevronIcon({ className }) {
      return h('svg', {
        className,
        viewBox: '0 0 16 16',
        width: 16,
        height: 16,
        fill: 'none',
        'aria-hidden': 'true',
        focusable: 'false',
      },
        h('path', {
          d: 'M4 6l4 4 4-4',
          stroke: 'currentColor',
          strokeWidth: 1.6,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
      )
    }

    function SuccessIcon({ className }) {
      return h('svg', {
        className,
        viewBox: '0 0 20 20',
        width: SUCCESS_ICON_SIZE,
        height: SUCCESS_ICON_SIZE,
        fill: 'none',
        'aria-hidden': 'true',
        focusable: 'false',
      },
        h('circle', {
          cx: 10,
          cy: 10,
          r: 8,
          stroke: 'currentColor',
          strokeWidth: 1.6,
        }),
        h('path', {
          d: 'M6.2 10.2l2.5 2.5 5.2-5.4',
          stroke: 'currentColor',
          strokeWidth: 1.7,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
      )
    }

    function isSelectable(item, group) {
      return item.disabled !== true && item.action !== 'none'
    }

    // Plugins are deliberately excluded from every bulk/default selection path.
    function isAutoEligible(item, group) {
      return isSelectable(item, group) && item.action !== 'uninstall' && group.id !== 'plugins'
    }

    function normalizeInventory(raw, expectedSessionId) {
      if (raw === null || typeof raw !== 'object' || !Array.isArray(raw.groups)) return null
      if (typeof raw.sessionId !== 'string' || raw.sessionId !== expectedSessionId) return null
      const groups = []
      for (const sourceGroup of raw.groups) {
        if (sourceGroup === null || typeof sourceGroup !== 'object' || !Array.isArray(sourceGroup.items)) continue
        const items = []
        for (const sourceItem of sourceGroup.items) {
          if (sourceItem === null || typeof sourceItem !== 'object' || typeof sourceItem.id !== 'string' || sourceItem.id.length === 0) continue
          const action = ACTIONS.includes(sourceItem.action) ? sourceItem.action : 'none'
          const disabled = sourceItem.disabled === true
          items.push({
            id: sourceItem.id,
            action,
            title: typeof sourceItem.title === 'string' ? sourceItem.title : '',
            subtitle: typeof sourceItem.subtitle === 'string' ? sourceItem.subtitle : '',
            path: typeof sourceItem.path === 'string' ? sourceItem.path : '',
            displayPath: typeof sourceItem.displayPath === 'string' ? sourceItem.displayPath : '',
            size: typeof sourceItem.size === 'number' && Number.isFinite(sourceItem.size) && sourceItem.size >= 0 ? sourceItem.size : undefined,
            badge: typeof sourceItem.badge === 'string' ? sourceItem.badge : '',
            reason: typeof sourceItem.reason === 'string' ? sourceItem.reason : '',
            defaultSelected: sourceItem.defaultSelected === true && !disabled && action !== 'none',
            disabled,
            self: sourceItem.self === true,
            originalId: typeof sourceItem.originalId === 'string' ? sourceItem.originalId : '',
            sessionId: typeof sourceItem.sessionId === 'string' ? sourceItem.sessionId : '',
            sessionTitle: typeof sourceItem.sessionTitle === 'string' ? sourceItem.sessionTitle : '',
            shared: sourceItem.shared === true,
            sessionCount: typeof sourceItem.sessionCount === 'number' && Number.isFinite(sourceItem.sessionCount) ? sourceItem.sessionCount : 1,
            owners: Array.isArray(sourceItem.owners) ? sourceItem.owners.filter(owner => owner !== null && typeof owner === 'object' && typeof owner.sessionId === 'string' && typeof owner.originalId === 'string' && owner.originalId.length > 0).map(owner => ({ sessionId: owner.sessionId, originalId: owner.originalId })) : [],
          })
        }
        if (items.length === 0) continue
        groups.push({
          id: typeof sourceGroup.id === 'string' && sourceGroup.id.length > 0 ? sourceGroup.id : 'other',
          kind: sourceGroup.kind === 'restore' ? 'restore' : 'delete',
          title: typeof sourceGroup.title === 'string' ? sourceGroup.title : '',
          description: typeof sourceGroup.description === 'string' ? sourceGroup.description : '',
          items,
        })
      }
      return {
        sessionId: raw.sessionId,
        title: typeof raw.title === 'string' ? raw.title : '',
        generatedAt: typeof raw.generatedAt === 'number' && Number.isFinite(raw.generatedAt) ? raw.generatedAt : 0,
        warnings: Array.isArray(raw.warnings) ? raw.warnings.filter(item => item !== null).map(item => ({ code: typeof item.code === 'string' ? item.code : '' })) : [],
        groups,
      }
    }

    function defaultSelection(inventory) {
      const selected = new Set()
      for (const group of inventory.groups) {
        for (const item of group.items) {
          if (isAutoEligible(item, group) && item.defaultSelected === true) selected.add(item.id)
        }
      }
      return selected
    }

    function findItem(inventory, id) {
      for (const group of inventory.groups) {
        for (const item of group.items) {
          if (item.id === id) return { group, item }
        }
      }
      return null
    }

    function sanitizedSelection(inventory, selectedIds) {
      const ids = []
      const seen = new Set()
      for (const group of inventory.groups) {
        for (const item of group.items) {
          if (isSelectable(item, group) && selectedIds.has(item.id) && !seen.has(item.id)) {
            seen.add(item.id)
            ids.push(item.id)
          }
        }
      }
      return ids
    }

    function formatBytes(bytes) {
      if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return ''
      if (bytes < 1024) return `${Math.round(bytes)} B`
      const units = ['KB', 'MB', 'GB', 'TB', 'PB']
      let value = bytes / 1024
      let index = 0
      while (value >= 1024 && index < units.length - 1) {
        value /= 1024
        index += 1
      }
      const rounded = value >= 100 ? Math.round(value) : value >= 10 ? Math.round(value * 10) / 10 : Math.round(value * 100) / 100
      return `${rounded} ${units[index]}`
    }

    function errorKeyFor(code, scope, variant) {
      if (code === 'RESULT_UNCONFIRMED') {
        if (variant === 'timeout') return 'error.resultUnconfirmedTimeout'
        if (variant === 'network') return 'error.resultUnconfirmedNetwork'
        return 'error.resultUnconfirmed'
      }
      if (code === 'NETWORK_ERROR' && variant === 'timeout') return 'error.networkTimeout'
      if (code === 'GENERIC' && scope === 'inventory') return 'error.inventoryFailed'
      if (typeof code === 'string' && ERROR_KEYS[code] !== undefined) return ERROR_KEYS[code]
      return scope === 'inventory' ? 'error.inventoryFailed' : 'error.generic'
    }

    function parseRemoved(raw) {
      const counts = {}
      if (raw === null || typeof raw !== 'object') return counts
      for (const key of REMOVED_KEYS) {
        const value = raw[key]
        if (typeof value === 'number' && Number.isFinite(value) && value > 0) counts[key] = Math.floor(value)
      }
      return counts
    }

    function normalizeSkippedCode(code) {
      if (typeof code !== 'string') return null
      const value = code.trim()
      return /^[A-Z][A-Z0-9_]{0,63}$/.test(value) ? value : null
    }

    function summarizeSkipped(raw) {
      if (!Array.isArray(raw) || raw.length === 0) return { total: 0, codes: [], omitted: 0 }
      const counts = new Map()
      for (const entry of raw) {
        const normalized = entry !== null && typeof entry === 'object' ? normalizeSkippedCode(entry.code) : null
        const code = normalized || 'UNKNOWN'
        counts.set(code, (counts.get(code) || 0) + 1)
      }
      const all = Array.from(counts.entries())
      return { total: raw.length, codes: all.slice(0, 8), omitted: Math.max(0, all.length - 8) }
    }

    function requestLocale() {
      try { return document.documentElement.lang || navigator.language || 'zh-CN' } catch { return 'zh-CN' }
    }

    function normalizeArchivedList(raw) {
      if (raw === null || typeof raw !== 'object' || raw.ok !== true || !Array.isArray(raw.sessions)) return null
      const sessions = []
      const seen = new Set()
      for (const item of raw.sessions) {
        if (item === null || typeof item !== 'object' || typeof item.sessionId !== 'string' || item.sessionId.length === 0 || seen.has(item.sessionId)) continue
        seen.add(item.sessionId)
        sessions.push({
          sessionId: item.sessionId,
          title: typeof item.title === 'string' ? item.title : '',
          workspace: typeof item.workspace === 'string' ? item.workspace : '',
          updatedAt: typeof item.updatedAt === 'number' && Number.isFinite(item.updatedAt) ? item.updatedAt : 0,
          hasTracked: item.hasTracked === true,
          hasWarnings: item.hasWarnings === true,
          removableCount: typeof item.removableCount === 'number' ? item.removableCount : null,
          reviewCount: typeof item.reviewCount === 'number' ? item.reviewCount : null,
          summaryState: item.summaryState === 'exact' ? 'exact' : 'ledger',
          order: typeof item.order === 'number' && Number.isFinite(item.order) ? item.order : sessions.length,
        })
      }
      return {
        total: typeof raw.total === 'number' && Number.isFinite(raw.total) && raw.total >= 0 ? raw.total : sessions.length,
        sessions,
        workspace: raw.workspace !== null && typeof raw.workspace === 'object' ? { id: typeof raw.workspace.id === 'string' ? raw.workspace.id : '', title: typeof raw.workspace.title === 'string' ? raw.workspace.title : '' } : null,
      }
    }

    function normalizeBulkInventory(raw, requestedSessionIds) {
      if (raw === null || typeof raw !== 'object' || raw.bulk !== true || !Array.isArray(raw.sessions)) return null
      const base = normalizeInventory(raw, '__bulk__')
      if (base === null) return null
      const requested = new Set(Array.isArray(requestedSessionIds) ? requestedSessionIds : [])
      const sessions = []
      const listed = new Set()
      for (const session of raw.sessions) {
        if (session === null || typeof session !== 'object' || typeof session.sessionId !== 'string' || !requested.has(session.sessionId) || listed.has(session.sessionId)) continue
        listed.add(session.sessionId)
        sessions.push({ sessionId: session.sessionId, title: typeof session.title === 'string' ? session.title : '' })
      }
      const skippedSessions = []
      if (Array.isArray(raw.skippedSessions)) {
        for (const skipped of raw.skippedSessions) {
          if (skipped === null || typeof skipped !== 'object' || typeof skipped.sessionId !== 'string') continue
          skippedSessions.push({ sessionId: skipped.sessionId, code: normalizeSkippedCode(skipped.code) || 'UNKNOWN' })
        }
      }
      const groups = []
      for (const group of base.groups) {
        const items = group.items.filter(item => listed.has(item.sessionId) && (item.originalId.length > 0 || item.owners.length > 0))
        if (items.length > 0) groups.push({ ...group, items })
      }
      return { ...base, bulk: true, workspaceId: typeof raw.workspaceId === 'string' ? raw.workspaceId : '', workspaceTitle: typeof raw.workspaceTitle === 'string' ? raw.workspaceTitle : '', sessions, skippedSessions, groups }
    }

    function shortSessionId(sessionId) {
      return sessionId.length > 8 ? `…${sessionId.slice(-8)}` : sessionId
    }

    function matchesArchivedSession(session, query, filters = {}) {
      const terms = typeof query === 'string' ? query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean) : []
      if (filters.ageDays > 0 && !(session.updatedAt >= Date.now() - filters.ageDays * 86400000)) return false
      if (filters.flag === 'tracked' && !session.hasTracked) return false
      if (filters.flag === 'warnings' && !session.hasWarnings) return false
      if (terms.length === 0) return true
      const title = session.title.toLocaleLowerCase()
      const workspace = session.workspace.toLocaleLowerCase()
      const id = session.sessionId.toLocaleLowerCase()
      return terms.every(term => {
        const idTerm = term.startsWith('…') ? term.slice(1) : term
        return title.includes(term) || workspace.includes(term) || (idTerm.length > 0 && id.includes(idTerm))
      })
    }

    function filterArchivedSessions(sessions, query, filters = {}) {
      return sessions.filter(session => matchesArchivedSession(session, query, filters))
    }

    function bulkErrorKeyFor(code, scope, variant) {
      if (code === 'RESULT_UNCONFIRMED') return errorKeyFor(code, scope, variant)
      if (code === 'NETWORK_ERROR') {
        if (variant === 'timeout' && scope === 'preview') return 'error.bulkPreviewTimeout'
        if (variant === 'timeout') return 'error.networkTimeout'
        return 'error.network'
      }
      if (code === 'ARCHIVE_LIST_FAILED') return 'error.archiveListFailed'
      if (code === 'TOO_MANY_SESSIONS') return 'error.tooManySessions'
      if (code === 'INVALID_SELECTION') return 'error.invalidSelection'
      if (code === 'WORKSPACE_REQUIRED') return 'error.workspaceRequired'
      if (code === 'WORKSPACE_SCOPE' || code === 'WORKSPACE_NOT_FOUND') return 'error.workspaceScope'
      if (code === 'JOB_START_FAILED' || code === 'NO_REVIEWABLE_SESSIONS') return 'error.jobStartFailed'
      if (code === 'INVENTORY_FAILED') return scope === 'preview' ? 'error.bulkInventoryFailed' : 'error.inventoryFailed'
      if (code === 'GENERIC') {
        if (scope === 'delete') return 'error.bulkDeleteGeneric'
        return scope === 'preview' ? 'error.bulkInventoryFailed' : 'error.archiveListFailed'
      }
      if (typeof code === 'string' && ERROR_KEYS[code] !== undefined) return ERROR_KEYS[code]
      if (scope === 'delete') return 'error.bulkDeleteGeneric'
      return scope === 'preview' ? 'error.bulkInventoryFailed' : 'error.archiveListFailed'
    }

    function summarizeBulkResults(payload) {
      const results = Array.isArray(payload?.results) ? payload.results : []
      const removed = {}
      const skippedEntries = []
      const failedCounts = new Map()
      let succeeded = 0
      let alreadyDeleted = 0
      let failed = 0
      let cancelled = 0
      let sessionsWithWarnings = 0
      let pendingRestart = false
      let warningCount = 0
      for (const result of results) {
        if (result !== null && typeof result === 'object' && result.status === 'cancelled') { cancelled += 1; continue }
        if (result !== null && typeof result === 'object' && result.ok === true) {
          succeeded += 1
          if (result.alreadyDeleted === true) alreadyDeleted += 1
          const counts = parseRemoved(result.removed)
          for (const [key, count] of Object.entries(counts)) removed[key] = (removed[key] || 0) + count
          const skipped = Array.isArray(result.skipped) ? result.skipped : []
          for (const entry of skipped) skippedEntries.push(entry)
          const warnings = Array.isArray(result.warnings) ? result.warnings.length : 0
          warningCount += warnings
          if (skipped.length > 0 || warnings > 0) sessionsWithWarnings += 1
          if (result.pendingRestart === true) pendingRestart = true
        } else {
          failed += 1
          const rawCode = result !== null && typeof result === 'object' && result.error !== null && typeof result.error === 'object' ? result.error.code : undefined
          const code = normalizeSkippedCode(rawCode) || 'UNKNOWN'
          failedCounts.set(code, (failedCounts.get(code) || 0) + 1)
        }
      }
      if (!pendingRestart && typeof payload?.summary?.pendingRestart === 'number' && payload.summary.pendingRestart > 0) pendingRestart = true
      const failedCodes = Array.from(failedCounts.entries())
      return {
        total: results.length,
        succeeded,
        alreadyDeleted,
        failed,
        sessionsWithWarnings,
        pendingRestart,
        cancelled,
        removed,
        skipped: summarizeSkipped(skippedEntries),
        warningCount,
        failedCodes: failedCodes.slice(0, 8),
        failedOmitted: Math.max(0, failedCodes.length - 8),
      }
    }

    function buildBulkSelections(inventory, selectedIds) {
      const sessionIds = []
      const targets = new Set()
      for (const session of inventory.sessions) {
        if (typeof session.sessionId === 'string' && !targets.has(session.sessionId)) {
          targets.add(session.sessionId)
          sessionIds.push(session.sessionId)
        }
      }
      const selections = {}
      for (const group of inventory.groups) {
        for (const item of group.items) {
          if (!isSelectable(item, group) || !selectedIds.has(item.id)) continue
          const owners = item.owners.length > 0 ? item.owners : [{ sessionId: item.sessionId, originalId: item.originalId }]
          for (const owner of owners) {
            if (!targets.has(owner.sessionId) || owner.originalId.length === 0) continue
            if (!Object.hasOwn(selections, owner.sessionId)) selections[owner.sessionId] = []
            if (!selections[owner.sessionId].includes(owner.originalId)) selections[owner.sessionId].push(owner.originalId)
          }
        }
      }
      return { sessionIds, selections }
    }

    function createController(refreshSessions) {
      let state = {
        target: null,
        phase: 'idle',
        inventory: null,
        selectedIds: new Set(),
        errorCode: null,
        errorDetail: '',
        errorScope: null,
        errorVariant: null,
        closeReason: null,
        notice: null,
      }
      let generation = 0
      let activeAbort = null
      let disposed = false
      let noticeSequence = 0
      let noticeTimer
      const listeners = new Set()

      const publish = (patch) => {
        if (disposed) return
        state = { ...state, ...patch }
        for (const listener of [...listeners]) {
          try { listener() } catch (error) { console.error('[archived-session-cleaner] listener failed:', error) }
        }
      }

      const abortActive = () => {
        const abort = activeAbort
        activeAbort = null
        if (abort !== null) {
          try { abort.abort() } catch (error) { console.warn('[archived-session-cleaner] could not abort request:', error) }
        }
      }

      const clearNoticeTimer = () => {
        if (noticeTimer !== undefined) {
          clearTimeout(noticeTimer)
          noticeTimer = undefined
        }
      }

      const isCurrent = (token) => !disposed && token === generation

      const logFailure = (label, code, detail, extra) => {
        if (extra !== undefined) console.warn(label, code, detail, extra)
        else console.warn(label, code, detail)
      }

      const showNotice = (notice) => {
        clearNoticeTimer()
        noticeSequence += 1
        const stored = { ...notice, id: noticeSequence }
        publish({
          target: null,
          phase: 'idle',
          inventory: null,
          selectedIds: new Set(),
          errorCode: null,
          errorDetail: '',
          errorScope: null,
          errorVariant: null,
          closeReason: 'success',
          notice: stored,
        })
        // Successful cleanups are the only self-dismissing notices. Warnings
        // remain until the user dismisses them.
        if (stored.kind === 'success') {
          noticeTimer = setTimeout(() => {
            noticeTimer = undefined
            if (disposed) return
            if (state.notice !== null && state.notice.id === stored.id) publish({ notice: null })
          }, SUCCESS_NOTICE_MS)
        }
      }

      const failInventory = (code, variant, detail) => {
        publish({
          phase: 'review',
          inventory: null,
          selectedIds: new Set(),
          errorCode: code,
          errorVariant: variant || null,
          errorScope: 'inventory',
          errorDetail: detail || '',
        })
      }

      const loadInventory = async (token, target) => {
        const abort = new AbortController()
        activeAbort = abort
        let timedOut = false
        const timeout = setTimeout(() => {
          timedOut = true
          try { abort.abort() } catch (error) { console.warn('[archived-session-cleaner] inventory abort failed:', error) }
        }, INVENTORY_TIMEOUT_MS)
        try {
          let response
          try {
            response = await fetch(INVENTORY_ROUTE, {
              method: 'POST',
              credentials: 'same-origin',
              headers: {
                accept: 'application/json',
                'content-type': 'application/json',
              },
              body: JSON.stringify({ sessionId: target.sessionId, locale: document.documentElement.lang || navigator.language || 'zh-CN' }),
              signal: abort.signal,
            })
          } catch (error) {
            if (!isCurrent(token)) return
            console.warn('[archived-session-cleaner] inventory request failed:', error)
            failInventory('NETWORK_ERROR', timedOut ? 'timeout' : 'network', error instanceof Error ? error.message : String(error))
            return
          }
          if (!isCurrent(token)) return
          let payload = null
          try { payload = await response.json() } catch { payload = null }
          if (!isCurrent(token)) return
          if (!response.ok || payload === null || typeof payload !== 'object' || payload.ok !== true) {
            const explicitCode = typeof payload?.error?.code === 'string'
            const code = explicitCode ? payload.error.code : (response.ok ? (timedOut ? 'NETWORK_ERROR' : 'INVENTORY_FAILED') : 'GENERIC')
            const detail = typeof payload?.error?.message === 'string' ? payload.error.message : `HTTP ${response.status}`
            logFailure('[archived-session-cleaner] inventory rejected:', code, detail, payload?.error?.details)
            failInventory(timedOut && !explicitCode ? 'NETWORK_ERROR' : code, timedOut && !explicitCode ? 'timeout' : null, detail)
            return
          }
          const inventory = normalizeInventory(payload.inventory, target.sessionId)
          if (inventory === null) {
            console.warn('[archived-session-cleaner] inventory response was not usable for this session')
            failInventory('INVENTORY_FAILED', null, 'Invalid inventory envelope')
            return
          }
          publish({
            phase: 'review',
            inventory,
            selectedIds: defaultSelection(inventory),
            errorCode: null,
            errorDetail: '',
            errorScope: null,
            errorVariant: null,
          })
        } finally {
          clearTimeout(timeout)
          if (activeAbort === abort) activeAbort = null
        }
      }

      const toggleIds = (ids) => {
        if (!ids.length) return
        const next = new Set(state.selectedIds)
        const allSelected = ids.every(id => next.has(id))
        for (const id of ids) {
          if (allSelected) next.delete(id)
          else next.add(id)
        }
        publish({ selectedIds: next })
      }

      const refreshSerially = async (token, attempts) => {
        let lastFailed = false
        for (let attempt = 0; attempt < attempts; attempt += 1) {
          if (!isCurrent(token)) return { stale: true, failed: lastFailed }
          try {
            await refreshSessions()
            lastFailed = false
          } catch (error) {
            lastFailed = true
            console.warn(`[archived-session-cleaner] session list refresh ${attempt + 1} failed:`, error)
          }
          if (!isCurrent(token)) return { stale: true, failed: lastFailed }
        }
        return { stale: false, failed: lastFailed }
      }

      const failDelete = async (token, variant, error) => {
        console.warn('[archived-session-cleaner] deletion could not be confirmed:', error instanceof Error ? `${error.name}: ${error.message}` : String(error))
        // The server may already have committed part or all of the operation.
        // Refresh before returning control, then keep the reviewed selection.
        await refreshSerially(token, 1)
        if (!isCurrent(token)) return
        publish({
          phase: 'review',
          errorCode: 'RESULT_UNCONFIRMED',
          errorVariant: variant || null,
          errorScope: 'delete',
          errorDetail: error instanceof Error ? `${error.name}: ${error.message}` : String(error || ''),
        })
      }

      return {
        getState: () => state,
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        open(target) {
          if (disposed || target === null || typeof target !== 'object' || typeof target.sessionId !== 'string' || state.phase === 'deleting') return
          generation += 1
          const token = generation
          abortActive()
          const returnFocus = target.returnFocus !== null && typeof target.returnFocus === 'object' && typeof target.returnFocus.focus === 'function'
            ? target.returnFocus
            : null
          const nextTarget = {
            sessionId: target.sessionId,
            displayTitle: typeof target.displayTitle === 'string' ? target.displayTitle : '',
            returnFocus,
          }
          publish({
            target: nextTarget,
            phase: 'loading',
            inventory: null,
            selectedIds: new Set(),
            errorCode: null,
            errorDetail: '',
            errorScope: null,
            errorVariant: null,
            closeReason: null,
          })
          void loadInventory(token, nextTarget)
        },
        cancel() {
          if (disposed || state.phase === 'deleting') return
          generation += 1
          abortActive()
          publish({
            target: null,
            phase: 'idle',
            inventory: null,
            selectedIds: new Set(),
            errorCode: null,
            errorDetail: '',
            errorScope: null,
            errorVariant: null,
            closeReason: 'cancel',
          })
        },
        retryInventory() {
          if (disposed || state.target === null || state.inventory !== null || state.errorScope !== 'inventory') return
          generation += 1
          const token = generation
          abortActive()
          const target = state.target
          publish({
            phase: 'loading',
            selectedIds: new Set(),
            errorCode: null,
            errorDetail: '',
            errorScope: null,
            errorVariant: null,
          })
          void loadInventory(token, target)
        },
        toggleItem(id, checked) {
          if (disposed || state.phase !== 'review' || state.inventory === null) return
          const found = findItem(state.inventory, id)
          if (found === null || !isSelectable(found.item, found.group)) return
          const want = checked === true
          if (state.selectedIds.has(id) === want) return
          const next = new Set(state.selectedIds)
          if (want) next.add(id)
          else next.delete(id)
          publish({ selectedIds: next })
        },
        toggleGroup(groupId) {
          if (disposed || state.phase !== 'review' || state.inventory === null) return
          const group = state.inventory.groups.find(candidate => candidate.id === groupId)
          if (group === undefined || group.id === 'plugins') return
          toggleIds(group.items.filter(item => isAutoEligible(item, group)).map(item => item.id))
        },
        toggleAll() {
          if (disposed || state.phase !== 'review' || state.inventory === null) return
          const ids = []
          for (const group of state.inventory.groups) {
            for (const item of group.items) {
              if (isAutoEligible(item, group)) ids.push(item.id)
            }
          }
          toggleIds(ids)
        },
        clearSelection() {
          if (disposed || state.phase !== 'review' || state.inventory === null || state.selectedIds.size === 0) return
          // Clearing is always an explicit user action. It may also clear a
          // plugin the user manually checked; it never checks anything.
          publish({ selectedIds: new Set() })
        },
        async confirm() {
          if (disposed || state.target === null || state.inventory === null || state.phase !== 'review') return
          const target = state.target
          const inventory = state.inventory
          const selectedIds = sanitizedSelection(inventory, state.selectedIds)
          generation += 1
          const token = generation
          abortActive()
          publish({
            phase: 'deleting',
            errorCode: null,
            errorDetail: '',
            errorScope: null,
            errorVariant: null,
          })

          const abort = new AbortController()
          activeAbort = abort
          let timedOut = false
          const timeout = setTimeout(() => {
            timedOut = true
            try { abort.abort() } catch (error) { console.warn('[archived-session-cleaner] deletion abort failed:', error) }
          }, DELETE_TIMEOUT_MS)
          try {
            let response
            try {
              response = await fetch(DELETE_ROUTE, {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                  accept: 'application/json',
                  'content-type': 'application/json',
                },
                body: JSON.stringify({ sessionId: target.sessionId, selectedIds }),
                signal: abort.signal,
              })
            } catch (error) {
              if (!isCurrent(token)) return
              await failDelete(token, timedOut ? 'timeout' : 'network', error)
              return
            }
            if (!isCurrent(token)) return

            let payload = null
            try { payload = await response.json() } catch { payload = null }
            if (!isCurrent(token)) return

            const hasObjectPayload = payload !== null && typeof payload === 'object'
            if (!response.ok || !hasObjectPayload || payload.ok !== true) {
              const code = hasObjectPayload && typeof payload?.error?.code === 'string' ? payload.error.code : null
              const detail = hasObjectPayload && typeof payload?.error?.message === 'string' ? payload.error.message : `HTTP ${response.status}`
              const details = hasObjectPayload ? payload?.error?.details : undefined
              if (response.ok && code === null) {
                // A 2xx response that cannot be recognized is not evidence that
                // the server made no change. Treat it like a lost confirmation.
                await failDelete(token, timedOut ? 'timeout' : 'invalidResponse', new Error(`Unconfirmed response (${detail})`))
                return
              }
              logFailure('[archived-session-cleaner] deletion rejected:', code || 'GENERIC', detail, details)
              publish({
                phase: 'review',
                errorCode: code || 'GENERIC',
                errorVariant: null,
                errorScope: 'delete',
                errorDetail: detail,
              })
              return
            }

            const removed = parseRemoved(payload.removed)
            const skipped = summarizeSkipped(payload.skipped)
            const pendingRestart = payload.pendingRestart === true
            const alreadyDeleted = payload.alreadyDeleted === true
            // Host warnings are deduplicated skipped-artifact codes. Derived
            // search reconciliation is informational and never a partial result.
            const partial = skipped.total > 0
            const refresh = await refreshSerially(token, 2)
            if (refresh.stale) return
            const warning = partial || refresh.failed
            showNotice({
              kind: warning ? 'warning' : 'success',
              alreadyDeleted,
              pendingRestart,
              partial,
              refreshFailed: refresh.failed,
              removed,
              skipped,
              warningCount: 0,
              reconciliationInfo: payload.reconciliation !== undefined && payload.reconciliation !== null,
            })
          } finally {
            clearTimeout(timeout)
            if (activeAbort === abort) activeAbort = null
          }
        },
        dismissNotice() {
          if (disposed || state.notice === null) return
          clearNoticeTimer()
          publish({ notice: null })
        },
        dispose() {
          disposed = true
          generation += 1
          abortActive()
          clearNoticeTimer()
          listeners.clear()
        },
      }
    }

    function createBulkController(refreshSessions) {
      let state = {
        target: null,
        phase: 'idle',
        sessions: [],
        total: 0,
        query: '',
        ageDays: 0,
        flag: 'all',
        selectedSessionIds: new Set(),
        previewInventory: null,
        selectedIds: new Set(),
        job: null,
        jobHistory: [],
        jobError: false,
        indexStatus: null,
        settings: null,
        secureStorageAvailable: false,
        settingsBusy: false,
        settingsMessage: null,
        maintenance: null,
        maintenanceBusy: false,
        maintenanceMessage: null,
        jobControlBusy: false,
        errorCode: null,
        errorDetail: '',
        errorScope: null,
        errorVariant: null,
        closeReason: null,
        notice: null,
      }
      let generation = 0
      let activeAbort = null
      let disposed = false
      let noticeSequence = 0
      let noticeTimer
      let indexTimer
      let jobTimer
      let maintenanceTimer
      const listeners = new Set()

      const publish = (patch) => {
        if (disposed) return
        state = { ...state, ...patch }
        for (const listener of [...listeners]) {
          try { listener() } catch (error) { console.error('[archived-session-cleaner] bulk listener failed:', error) }
        }
      }

      const abortActive = () => {
        const abort = activeAbort
        activeAbort = null
        if (abort !== null) {
          try { abort.abort() } catch (error) { console.warn('[archived-session-cleaner] could not abort bulk request:', error) }
        }
      }

      const clearNoticeTimer = () => {
        if (noticeTimer !== undefined) {
          clearTimeout(noticeTimer)
          noticeTimer = undefined
        }
      }

      const clearPolling = () => {
        if (indexTimer !== undefined) { clearTimeout(indexTimer); indexTimer = undefined }
        if (jobTimer !== undefined) { clearTimeout(jobTimer); jobTimer = undefined }
        if (maintenanceTimer !== undefined) { clearTimeout(maintenanceTimer); maintenanceTimer = undefined }
      }

      const isCurrent = (token) => !disposed && token === generation

      const logFailure = (label, code, detail, extra) => {
        if (extra !== undefined) console.warn(label, code, detail, extra)
        else console.warn(label, code, detail)
      }

      const showNotice = (notice) => {
        clearNoticeTimer()
        clearPolling()
        noticeSequence += 1
        const stored = { ...notice, id: noticeSequence }
        publish({
          target: null,
          phase: 'idle',
          sessions: [],
          total: 0,
          query: '',
          ageDays: 0,
          flag: 'all',
          selectedSessionIds: new Set(),
          previewInventory: null,
          selectedIds: new Set(),
          job: null,
          jobError: false,
          settingsBusy: false,
          settingsMessage: null,
          errorCode: null,
          errorDetail: '',
          errorScope: null,
          errorVariant: null,
          closeReason: 'success',
          notice: stored,
        })
        if (stored.kind === 'success') {
          noticeTimer = setTimeout(() => {
            noticeTimer = undefined
            if (disposed) return
            if (state.notice !== null && state.notice.id === stored.id) publish({ notice: null })
          }, SUCCESS_NOTICE_MS)
        }
      }

      const failPreview = (code, variant, detail) => {
        publish({
          phase: 'review',
          previewInventory: null,
          selectedIds: new Set(),
          errorCode: code,
          errorVariant: variant || null,
          errorScope: 'preview',
          errorDetail: detail || '',
        })
      }

      const postAux = async (route, body, timeout = 30000) => {
        const abort = new AbortController()
        const timer = setTimeout(() => abort.abort(), timeout)
        try {
          const response = await fetch(route, { method: 'POST', credentials: 'same-origin', headers: { accept: 'application/json', 'content-type': 'application/json' }, body: JSON.stringify(body), signal: abort.signal })
          let payload = null
          try { payload = await response.json() } catch { payload = null }
          if (!response.ok || payload === null || typeof payload !== 'object' || payload.ok !== true) throw new Error(payload?.error?.code || `HTTP ${response.status}`)
          return payload
        } finally { clearTimeout(timer) }
      }

      const terminalJob = job => ['completed', 'completed_with_warnings', 'failed', 'cancelled'].includes(job?.status)

      const summarizeJob = job => summarizeBulkResults({
        results: job.targets.map(target => target.status === 'completed'
          ? { ok: true, ...(target.result || {}) }
          : target.status === 'cancelled' ? { status: 'cancelled' } : { ok: false, error: target.error || { code: 'JOB_INCOMPLETE' } }),
        summary: job.summary || {},
      })

      const refreshMaintenance = async (token) => {
        if (!isCurrent(token)) return
        try {
          const payload = await postAux(MAINTENANCE_ROUTE, {}, 20000)
          if (isCurrent(token)) {
            publish({ maintenance: payload.maintenance })
            if (maintenanceTimer !== undefined) { clearTimeout(maintenanceTimer); maintenanceTimer = undefined }
            if (payload.maintenance?.outstandingJobs > 0 && state.target !== null) {
              maintenanceTimer = setTimeout(() => { maintenanceTimer = undefined; void refreshMaintenance(token) }, 1200)
            }
          }
        } catch { /* maintenance status is advisory and retryable */ }
      }

      const finishJob = async (token, job) => {
        const summary = summarizeJob(job)
        const refresh = await refreshSerially(token, 2)
        if (refresh.stale || !isCurrent(token)) return
        const warning = summary.failed > 0 || summary.sessionsWithWarnings > 0 || summary.skipped.total > 0 || refresh.failed
        showNotice({ bulk: true, kind: warning ? 'warning' : 'success', ...summary, reconciliationInfo: job.summary?.completed > 0, refreshFailed: refresh.failed })
      }

      const pollJob = async (token, jobId) => {
        if (!isCurrent(token) || state.target === null || state.job === null) return
        try {
          const payload = await postAux(JOBS_STATUS_ROUTE, { jobId }, 30000)
          if (!isCurrent(token)) return
          publish({ job: payload.job, jobError: false })
          if (terminalJob(payload.job)) { await finishJob(token, payload.job); return }
        } catch {
          if (!isCurrent(token)) return
          publish({ jobError: true })
        }
        if (!isCurrent(token) || state.target === null) return
        jobTimer = setTimeout(() => { jobTimer = undefined; void pollJob(token, jobId) }, state.jobError ? 2000 : 650)
      }

      const refreshIndex = async (token) => {
        if (!isCurrent(token) || state.target === null) return
        try {
          const payload = await postAux(INDEX_STATUS_ROUTE, {}, 15000)
          if (!isCurrent(token)) return
          publish({ indexStatus: payload.status })
        } catch { /* indexing status is advisory; a transient failure is retried */ }
        if (!isCurrent(token) || state.target === null) return
        indexTimer = setTimeout(() => { indexTimer = undefined; void refreshIndex(token) }, state.indexStatus?.state === 'scanning' ? 900 : 2500)
      }

      const loadAuxiliary = async (token) => {
        const workspaceId = state.target?.workspaceId
        try { publish({ settingsBusy: false, settingsMessage: null, indexStatus: state.indexStatus || { state: 'idle', completed: 0, pending: 0, total: 0 } }) } catch { /* disposed */ }
        void refreshIndex(token)
        try {
          const payload = await postAux(SETTINGS_ROUTE, { action: 'get' }, 15000)
          if (isCurrent(token)) publish({ settings: payload.settings, secureStorageAvailable: payload.secureStorageAvailable === true })
        } catch { /* settings remain unavailable; core cleanup still works */ }
        void refreshMaintenance(token)
        try {
          const payload = await postAux(JOBS_LIST_ROUTE, {}, 15000)
          if (!isCurrent(token) || state.target === null) return
          const history = Array.isArray(payload.jobs) ? payload.jobs.filter(job => job.workspaceId === workspaceId) : []
          const active = history.find(job => !terminalJob(job))
          if (active !== undefined) {
            publish({ job: active, jobHistory: history, phase: 'job', jobError: false, previewInventory: null, selectedIds: new Set() })
            indexTimer !== undefined && clearTimeout(indexTimer)
            indexTimer = undefined
            await pollJob(token, active.id)
          } else publish({ jobHistory: history })
        } catch { /* job progress is discoverable again on reopen */ }
      }

      const loadList = async (token) => {
        const abort = new AbortController()
        activeAbort = abort
        let timedOut = false
        const timeout = setTimeout(() => {
          timedOut = true
          try { abort.abort() } catch (error) { console.warn('[archived-session-cleaner] archived list abort failed:', error) }
        }, ARCHIVE_LIST_TIMEOUT_MS)
        try {
          let response
          try {
            response = await fetch(ARCHIVED_ROUTE, {
              method: 'POST',
              credentials: 'same-origin',
              headers: { accept: 'application/json', 'content-type': 'application/json' },
              body: JSON.stringify({ locale: requestLocale(), workspaceId: state.target?.workspaceId }),
              signal: abort.signal,
            })
          } catch (error) {
            if (!isCurrent(token)) return
            console.warn('[archived-session-cleaner] archived list request failed:', error)
            publish({
              phase: 'list-error',
              sessions: [],
              total: 0,
              selectedSessionIds: new Set(),
              errorCode: 'NETWORK_ERROR',
              errorVariant: timedOut ? 'timeout' : 'network',
              errorScope: 'list',
              errorDetail: error instanceof Error ? error.message : String(error),
            })
            return
          }
          if (!isCurrent(token)) return
          let payload = null
          try { payload = await response.json() } catch { payload = null }
          if (!isCurrent(token)) return
          if (!response.ok || payload === null || typeof payload !== 'object' || payload.ok !== true) {
            const explicitCode = typeof payload?.error?.code === 'string'
            const code = explicitCode ? payload.error.code : (response.ok ? (timedOut ? 'NETWORK_ERROR' : 'ARCHIVE_LIST_FAILED') : 'GENERIC')
            const detail = typeof payload?.error?.message === 'string' ? payload.error.message : `HTTP ${response.status}`
            logFailure('[archived-session-cleaner] archived list rejected:', code, detail, payload?.error?.details)
            publish({
              phase: 'list-error',
              sessions: [],
              total: 0,
              selectedSessionIds: new Set(),
              errorCode: timedOut && !explicitCode ? 'NETWORK_ERROR' : code,
              errorVariant: timedOut && !explicitCode ? 'timeout' : null,
              errorScope: 'list',
              errorDetail: detail,
            })
            return
          }
          const list = normalizeArchivedList(payload)
          if (list === null) {
            console.warn('[archived-session-cleaner] archived list response was not usable')
            publish({
              phase: 'list-error',
              sessions: [],
              total: 0,
              selectedSessionIds: new Set(),
              errorCode: 'ARCHIVE_LIST_FAILED',
              errorVariant: null,
              errorScope: 'list',
              errorDetail: 'Invalid archived list envelope',
            })
            return
          }
          publish({
            phase: 'picker',
            sessions: list.sessions,
            total: list.total,
            workspace: list.workspace || state.workspace,
            selectedSessionIds: new Set(),
            errorCode: null,
            errorVariant: null,
            errorScope: null,
            errorDetail: '',
          })
          void loadAuxiliary(token)
        } finally {
          clearTimeout(timeout)
          if (activeAbort === abort) activeAbort = null
        }
      }

      const loadPreview = async (token, sessionIds) => {
        const abort = new AbortController()
        activeAbort = abort
        let timedOut = false
        const timeout = setTimeout(() => {
          timedOut = true
          try { abort.abort() } catch (error) { console.warn('[archived-session-cleaner] bulk preview abort failed:', error) }
        }, BULK_INVENTORY_TIMEOUT_MS)
        try {
          let response
          try {
            response = await fetch(BULK_INVENTORY_ROUTE, {
              method: 'POST',
              credentials: 'same-origin',
              headers: { accept: 'application/json', 'content-type': 'application/json' },
              body: JSON.stringify({ sessionIds, locale: requestLocale(), workspaceId: state.target?.workspaceId }),
              signal: abort.signal,
            })
          } catch (error) {
            if (!isCurrent(token)) return
            console.warn('[archived-session-cleaner] bulk preview request failed:', error)
            failPreview('NETWORK_ERROR', timedOut ? 'timeout' : 'network', error instanceof Error ? error.message : String(error))
            return
          }
          if (!isCurrent(token)) return
          let payload = null
          try { payload = await response.json() } catch { payload = null }
          if (!isCurrent(token)) return
          if (!response.ok || payload === null || typeof payload !== 'object' || payload.ok !== true) {
            const explicitCode = typeof payload?.error?.code === 'string'
            const code = explicitCode ? payload.error.code : (response.ok ? (timedOut ? 'NETWORK_ERROR' : 'INVENTORY_FAILED') : 'GENERIC')
            const detail = typeof payload?.error?.message === 'string' ? payload.error.message : `HTTP ${response.status}`
            logFailure('[archived-session-cleaner] bulk preview rejected:', code, detail, payload?.error?.details)
            failPreview(timedOut && !explicitCode ? 'NETWORK_ERROR' : code, timedOut && !explicitCode ? 'timeout' : null, detail)
            return
          }
          const inventory = normalizeBulkInventory(payload.inventory, sessionIds)
          if (inventory === null) {
            console.warn('[archived-session-cleaner] bulk preview response was not usable for this selection')
            failPreview('INVENTORY_FAILED', null, 'Invalid bulk inventory envelope')
            return
          }
          publish({
            phase: 'review',
            previewInventory: inventory,
            selectedIds: defaultSelection(inventory),
            errorCode: null,
            errorVariant: null,
            errorScope: null,
            errorDetail: '',
          })
          void refreshIndex(token)
        } finally {
          clearTimeout(timeout)
          if (activeAbort === abort) activeAbort = null
        }
      }

      const refreshSerially = async (token, attempts) => {
        let lastFailed = false
        for (let attempt = 0; attempt < attempts; attempt += 1) {
          if (!isCurrent(token)) return { stale: true, failed: lastFailed }
          try {
            await refreshSessions()
            lastFailed = false
          } catch (error) {
            lastFailed = true
            console.warn(`[archived-session-cleaner] bulk session list refresh ${attempt + 1} failed:`, error)
          }
          if (!isCurrent(token)) return { stale: true, failed: lastFailed }
        }
        return { stale: false, failed: lastFailed }
      }

      const failBulkDelete = async (token, variant, error) => {
        const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error || '')
        console.warn('[archived-session-cleaner] bulk deletion could not be confirmed:', detail)
        await refreshSerially(token, 1)
        if (!isCurrent(token)) return
        publish({
          phase: 'review',
          errorCode: 'RESULT_UNCONFIRMED',
          errorVariant: variant || null,
          errorScope: 'delete',
          errorDetail: detail,
        })
      }

      const toggleSelectedIds = (ids) => {
        if (ids.length === 0) return
        const next = new Set(state.selectedIds)
        const allSelected = ids.every(id => next.has(id))
        for (const id of ids) {
          if (allSelected) next.delete(id)
          else next.add(id)
        }
        publish({ selectedIds: next })
      }

      return {
        getState: () => state,
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        open(target) {
          if (disposed || target === null || typeof target !== 'object') return
          if (typeof target.workspaceId !== 'string' || target.workspaceId.length === 0) return
          generation += 1
          const token = generation
          abortActive()
          clearPolling()
          const returnFocus = target.returnFocus !== null && typeof target.returnFocus === 'object' && typeof target.returnFocus.focus === 'function'
            ? target.returnFocus
            : null
          publish({
            target: { returnFocus, workspaceId: target.workspaceId, workspaceTitle: typeof target.workspaceTitle === 'string' ? target.workspaceTitle : '' },
            workspace: { id: target.workspaceId, title: target.workspaceTitle || '' },
            phase: 'loading-list',
            sessions: [],
            total: 0,
            query: '',
            ageDays: 0,
            flag: 'all',
            selectedSessionIds: new Set(),
            previewInventory: null,
            selectedIds: new Set(),
            job: null,
            jobHistory: [],
            jobError: false,
            indexStatus: null,
            settings: null,
            settingsBusy: false,
            settingsMessage: null,
            errorCode: null,
            errorDetail: '',
            errorScope: null,
            errorVariant: null,
            closeReason: null,
          })
          void loadList(token)
        },
        cancel() {
          if (disposed) return
          generation += 1
          abortActive()
          clearPolling()
          publish({
            target: null,
            phase: 'idle',
            sessions: [],
            total: 0,
            query: '',
            ageDays: 0,
            flag: 'all',
            selectedSessionIds: new Set(),
            previewInventory: null,
            selectedIds: new Set(),
            job: null,
            jobError: false,
            errorCode: null,
            errorDetail: '',
            errorScope: null,
            errorVariant: null,
            closeReason: 'cancel',
          })
        },
        retryList() {
          if (disposed || state.target === null || state.phase !== 'list-error') return
          generation += 1
          const token = generation
          abortActive()
          publish({
            phase: 'loading-list',
            sessions: [],
            total: 0,
            selectedSessionIds: new Set(),
            errorCode: null,
            errorDetail: '',
            errorScope: null,
            errorVariant: null,
          })
          void loadList(token)
        },
        setQuery(query) {
          if (disposed || state.phase !== 'picker' || typeof query !== 'string') return
          if (query !== state.query) publish({ query })
        },
        setFilter(patch) {
          if (disposed || state.phase !== 'picker' || patch === null || typeof patch !== 'object') return
          const next = {}
          if ([0, 7, 30, 90].includes(patch.ageDays)) next.ageDays = patch.ageDays
          if (['all', 'tracked', 'warnings'].includes(patch.flag)) next.flag = patch.flag
          if (Object.keys(next).length > 0) publish(next)
        },
        selectRange(start, end) {
          if (disposed || state.phase !== 'picker') return
          const list = filterArchivedSessions(state.sessions, state.query, { ageDays: state.ageDays, flag: state.flag })
          let from = Number(start)
          let to = Number(end)
          if (!Number.isInteger(from) || !Number.isInteger(to)) return
          if (from > to) [from, to] = [to, from]
          from = Math.max(1, from)
          to = Math.min(list.length, to)
          if (from > to) return
          const next = new Set(state.selectedSessionIds)
          for (const session of list.slice(from - 1, to)) next.add(session.sessionId)
          publish({ selectedSessionIds: next })
        },
        toggleSession(sessionId, checked) {
          if (disposed || state.phase !== 'picker') return
          if (!state.sessions.some(session => session.sessionId === sessionId)) return
          const want = checked === true
          if (state.selectedSessionIds.has(sessionId) === want) return
          const next = new Set(state.selectedSessionIds)
          if (want) next.add(sessionId)
          else next.delete(sessionId)
          publish({ selectedSessionIds: next })
        },
        toggleAllShown() {
          if (disposed || state.phase !== 'picker') return
          const ids = filterArchivedSessions(state.sessions, state.query, { ageDays: state.ageDays, flag: state.flag }).map(session => session.sessionId)
          if (ids.length === 0) return
          const next = new Set(state.selectedSessionIds)
          const allSelected = ids.every(id => next.has(id))
          for (const id of ids) {
            if (allSelected) next.delete(id)
            else next.add(id)
          }
          publish({ selectedSessionIds: next })
        },
        clearSessionSelection() {
          if (disposed || state.phase !== 'picker' || state.selectedSessionIds.size === 0) return
          publish({ selectedSessionIds: new Set() })
        },
        confirmPicker() {
          if (disposed || state.target === null || state.phase !== 'picker' || state.selectedSessionIds.size === 0) return
          const sessionIds = state.sessions.filter(session => state.selectedSessionIds.has(session.sessionId)).map(session => session.sessionId)
          if (sessionIds.length === 0) return
          generation += 1
          const token = generation
          abortActive()
          publish({
            phase: 'loading-preview',
            previewInventory: null,
            selectedIds: new Set(),
            errorCode: null,
            errorDetail: '',
            errorScope: null,
            errorVariant: null,
          })
          void loadPreview(token, sessionIds)
        },
        retryPreview() {
          if (disposed || state.target === null || state.phase !== 'review' || state.previewInventory !== null || state.errorScope !== 'preview') return
          const sessionIds = state.sessions.filter(session => state.selectedSessionIds.has(session.sessionId)).map(session => session.sessionId)
          if (sessionIds.length === 0) return
          generation += 1
          const token = generation
          abortActive()
          publish({
            phase: 'loading-preview',
            selectedIds: new Set(),
            errorCode: null,
            errorDetail: '',
            errorScope: null,
            errorVariant: null,
          })
          void loadPreview(token, sessionIds)
        },
        backToPicker() {
          if (disposed || state.target === null || state.phase !== 'review' || state.errorScope === 'delete') return
          generation += 1
          abortActive()
          publish({
            phase: 'picker',
            previewInventory: null,
            selectedIds: new Set(),
            errorCode: null,
            errorDetail: '',
            errorScope: null,
            errorVariant: null,
          })
        },
        toggleItem(id, checked) {
          if (disposed || state.phase !== 'review' || state.previewInventory === null) return
          const found = findItem(state.previewInventory, id)
          if (found === null || !isSelectable(found.item, found.group)) return
          const want = checked === true
          if (state.selectedIds.has(id) === want) return
          const next = new Set(state.selectedIds)
          if (want) next.add(id)
          else next.delete(id)
          publish({ selectedIds: next })
        },
        toggleGroup(groupId) {
          if (disposed || state.phase !== 'review' || state.previewInventory === null) return
          const group = state.previewInventory.groups.find(candidate => candidate.id === groupId)
          if (group === undefined || group.id === 'plugins') return
          toggleSelectedIds(group.items.filter(item => isAutoEligible(item, group)).map(item => item.id))
        },
        toggleAll() {
          if (disposed || state.phase !== 'review' || state.previewInventory === null) return
          const ids = []
          for (const group of state.previewInventory.groups) {
            for (const item of group.items) {
              if (isAutoEligible(item, group)) ids.push(item.id)
            }
          }
          toggleSelectedIds(ids)
        },
        clearSelection() {
          if (disposed || state.phase !== 'review' || state.previewInventory === null || state.selectedIds.size === 0) return
          publish({ selectedIds: new Set() })
        },
        async confirmDeleteLegacy() {
          if (disposed || state.target === null || state.previewInventory === null || state.phase !== 'review') return
          const inventory = state.previewInventory
          const request = buildBulkSelections(inventory, state.selectedIds)
          if (request.sessionIds.length === 0) return
          generation += 1
          const token = generation
          abortActive()
          publish({
            phase: 'deleting',
            errorCode: null,
            errorDetail: '',
            errorScope: null,
            errorVariant: null,
          })

          const abort = new AbortController()
          activeAbort = abort
          let timedOut = false
          const timeout = setTimeout(() => {
            timedOut = true
            try { abort.abort() } catch (error) { console.warn('[archived-session-cleaner] bulk deletion abort failed:', error) }
          }, BULK_DELETE_TIMEOUT_MS)
          try {
            let response
            try {
              response = await fetch(BULK_DELETE_ROUTE, {
                method: 'POST',
                credentials: 'same-origin',
                headers: { accept: 'application/json', 'content-type': 'application/json' },
                body: JSON.stringify({ sessionIds: request.sessionIds, selections: request.selections }),
                signal: abort.signal,
              })
            } catch (error) {
              if (!isCurrent(token)) return
              await failBulkDelete(token, timedOut ? 'timeout' : 'network', error)
              return
            }
            if (!isCurrent(token)) return
            let payload = null
            try { payload = await response.json() } catch { payload = null }
            if (!isCurrent(token)) return
            const hasObjectPayload = payload !== null && typeof payload === 'object'
            const validSuccess = response.ok && hasObjectPayload && payload.ok === true && Array.isArray(payload.results)
            if (!validSuccess) {
              const code = hasObjectPayload && typeof payload?.error?.code === 'string' ? payload.error.code : null
              const detail = hasObjectPayload && typeof payload?.error?.message === 'string' ? payload.error.message : `HTTP ${response.status}`
              const details = hasObjectPayload ? payload?.error?.details : undefined
              if (response.ok && (code === null || payload.ok === true)) {
                await failBulkDelete(token, timedOut ? 'timeout' : 'invalidResponse', new Error(`Unconfirmed bulk response (${detail})`))
                return
              }
              logFailure('[archived-session-cleaner] bulk deletion rejected:', code || 'GENERIC', detail, details)
              publish({
                phase: 'review',
                errorCode: code || 'GENERIC',
                errorVariant: null,
                errorScope: 'delete',
                errorDetail: detail,
              })
              return
            }
            const summary = summarizeBulkResults(payload)
            const refresh = await refreshSerially(token, 2)
            if (refresh.stale) return
            const warning = summary.failed > 0 || summary.sessionsWithWarnings > 0 || summary.skipped.total > 0 || refresh.failed
            showNotice({
              bulk: true,
              kind: warning ? 'warning' : 'success',
              ...summary,
              refreshFailed: refresh.failed,
            })
          } finally {
            clearTimeout(timeout)
            if (activeAbort === abort) activeAbort = null
          }
        },
        async confirmDelete() {
          if (disposed || state.target === null || state.previewInventory === null || state.phase !== 'review') return
          const inventory = state.previewInventory
          const request = buildBulkSelections(inventory, state.selectedIds)
          const workspaceId = state.target.workspaceId
          if (request.sessionIds.length === 0 || typeof workspaceId !== 'string') return
          generation += 1
          abortActive()
          publish({ phase: 'starting-job', errorCode: null, errorDetail: '', errorScope: null, errorVariant: null, jobError: false })
          try {
            const payload = await postAux(JOBS_START_ROUTE, { workspaceId, sessionIds: request.sessionIds, selections: request.selections, locale: requestLocale() }, BULK_INVENTORY_TIMEOUT_MS)
            if (!isCurrent(generation) || state.target === null) return
            publish({ phase: 'job', job: payload.job, jobError: false, previewInventory: state.previewInventory })
            clearPolling()
            await pollJob(generation, payload.job.id)
          } catch (error) {
            if (!isCurrent(generation) || state.target === null) return
            const code = error instanceof Error && /^[A-Z][A-Z0-9_]+$/.test(error.message) ? error.message : 'JOB_START_FAILED'
            logFailure('[archived-session-cleaner] durable job was not started:', code, error instanceof Error ? error.message : String(error))
            publish({ phase: 'review', errorCode: code, errorScope: 'delete', errorVariant: null, errorDetail: error instanceof Error ? error.message : String(error) })
          }
        },
        async controlIndex(action) {
          if (disposed || state.target === null || !['pause', 'resume'].includes(action)) return
          try {
            const payload = await postAux(INDEX_CONTROL_ROUTE, { action }, 15000)
            if (state.target !== null) publish({ indexStatus: payload.status })
          } catch { /* the next status poll reports the real state */ }
        },
        async saveSettings(draft) {
          if (disposed || state.target === null || draft === null || typeof draft !== 'object') return
          publish({ settingsBusy: true, settingsMessage: null })
          try {
            const payload = await postAux(SETTINGS_ROUTE, { action: 'update', settings: draft }, 30000)
            if (state.target !== null) publish({ settings: payload.settings, secureStorageAvailable: payload.secureStorageAvailable === true, settingsBusy: false, settingsMessage: 'saved' })
            void refreshMaintenance(generation)
          } catch {
            if (state.target !== null) publish({ settingsBusy: false, settingsMessage: 'failed' })
          }
        },
        async controlJob(action, targetIds) {
          if (disposed || state.target === null || state.job === null || state.jobControlBusy === true || !['retry', 'cancel'].includes(action)) return
          const jobId = state.job.id
          publish({ jobControlBusy: true, jobError: false })
          try {
            const payload = await postAux(JOBS_CONTROL_ROUTE, { jobId, action, ...(Array.isArray(targetIds) ? { targetIds } : {}) }, 30000)
            if (!isCurrent(generation) || state.target === null) return
            publish({ job: payload.job, jobControlBusy: false, jobError: false })
            if (!terminalJob(payload.job)) {
              clearPolling()
              await pollJob(generation, payload.job.id)
            }
            void refreshMaintenance(generation)
          } catch {
            if (isCurrent(generation) && state.target !== null) publish({ jobControlBusy: false, jobError: true })
          }
        },
        async maintenanceAction(action, sessionId) {
          if (disposed || state.target === null || state.maintenanceBusy === true) return
          publish({ maintenanceBusy: true, maintenanceMessage: null })
          try {
            const payload = await postAux(MAINTENANCE_ACTION_ROUTE, { action, ...(typeof sessionId === 'string' ? { sessionId } : {}) }, 10 * 60 * 1000)
            if (!isCurrent(generation) || state.target === null) return
            publish({ maintenance: payload.maintenance, maintenanceBusy: false, maintenanceMessage: 'done' })
          } catch {
            if (isCurrent(generation) && state.target !== null) publish({ maintenanceBusy: false, maintenanceMessage: 'failed' })
            void refreshMaintenance(generation)
          }
        },
        async refreshMaintenance() {
          if (disposed || state.target === null) return
          await refreshMaintenance(generation)
        },
        async controlMaintenanceJob(jobId, action) {
          if (disposed || state.target === null || state.maintenanceBusy === true || typeof jobId !== 'string' || !['retry', 'cancel'].includes(action)) return
          publish({ maintenanceBusy: true, maintenanceMessage: null })
          try {
            await postAux(JOBS_CONTROL_ROUTE, { jobId, action }, 30000)
            if (!isCurrent(generation) || state.target === null) return
            const payload = await postAux(MAINTENANCE_ROUTE, {}, 20000)
            if (isCurrent(generation) && state.target !== null) publish({ maintenance: payload.maintenance, maintenanceBusy: false, maintenanceMessage: 'done' })
          } catch {
            if (isCurrent(generation) && state.target !== null) publish({ maintenanceBusy: false, maintenanceMessage: 'failed' })
          }
        },
        dismissNotice() {
          if (disposed || state.notice === null) return
          clearNoticeTimer()
          publish({ notice: null })
        },
        dispose() {
          disposed = true
          generation += 1
          abortActive()
          clearNoticeTimer()
          clearPolling()
          listeners.clear()
        },
      }
    }

    function useControllerState(controller) {
      const [state, setState] = React.useState(() => controller.getState())
      React.useEffect(() => {
        let active = true
        const update = () => { if (active) setState(controller.getState()) }
        update()
        const unsubscribe = controller.subscribe(update)
        return () => { active = false; unsubscribe() }
      }, [controller])
      return state
    }

    function isVisible(element) {
      if (!(element instanceof HTMLElement) || !element.isConnected) return false
      if (element === document.body || element === document.documentElement) return false
      if (element.closest('[inert], [aria-hidden="true"]') !== null) return false
      const style = window.getComputedStyle(element)
      if (style.visibility === 'hidden' || style.display === 'none') return false
      const rect = element.getBoundingClientRect()
      return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.right > 0 && rect.top < window.innerHeight && rect.left < window.innerWidth
    }

    function focusElement(element, allowScroll) {
      if (!isVisible(element) || typeof element.focus !== 'function') return false
      try {
        element.focus({ preventScroll: true })
        if (document.activeElement !== element) element.focus()
      } catch { return false }
      if (document.activeElement !== element) return false
      if (allowScroll) {
        const rect = element.getBoundingClientRect()
        if (rect.top < 0 || rect.bottom > window.innerHeight || rect.left < 0 || rect.right > window.innerWidth) {
          try { element.scrollIntoView({ block: 'nearest', inline: 'nearest' }) } catch { /* focus already succeeded */ }
        }
      }
      return true
    }

    function addVisibleMatches(candidates, selector) {
      let matches = []
      try { matches = Array.from(document.querySelectorAll(selector)) } catch { return }
      for (const match of matches) {
        if (isVisible(match) && !candidates.includes(match)) candidates.push(match)
      }
    }

    // Pick and focus a sensible survivor. The menu/invoker or archived row can
    // disappear while the modal is open, so candidates are evaluated only now.
    function restoreFocus({ mode, returnFocus, previous }) {
      let cancelled = false
      const timers = new Set()

      const focusFirst = (candidates) => {
        for (const candidate of candidates) {
          if (focusElement(candidate, candidate !== returnFocus)) return true
        }
        return false
      }

      const treeCandidates = () => {
        const candidates = []
        if (mode === 'success') {
          // The archived row was removed (or is being removed). Prefer the
          // sidebar's current/selected tree item, then its roving tab stop.
          addVisibleMatches(candidates, '[role="treeitem"][aria-selected="true"]')
          addVisibleMatches(candidates, '[role="treeitem"][aria-current="true"]')
          addVisibleMatches(candidates, '[role="treeitem"][data-selected="true"]')
          addVisibleMatches(candidates, '[role="treeitem"][tabindex="0"]')
          addVisibleMatches(candidates, '[role="treeitem"]')
          if (previous !== null && isVisible(previous)) candidates.push(previous)
        } else {
          if (returnFocus !== null && isVisible(returnFocus)) candidates.push(returnFocus)
          if (previous !== null && isVisible(previous)) candidates.push(previous)
        }
        if (candidates.length > 0) return candidates
        // Both the original target and previous focus may be gone after a
        // timeout refresh. Fall back to the navigation tree rather than body.
        addVisibleMatches(candidates, '[role="treeitem"][aria-selected="true"]')
        addVisibleMatches(candidates, '[role="treeitem"][tabindex="0"]')
        addVisibleMatches(candidates, '[role="treeitem"]')
        return candidates
      }

      const navCandidates = () => {
        const candidates = []
        addVisibleMatches(candidates, 'nav a[href]')
        addVisibleMatches(candidates, 'nav button:not([disabled])')
        addVisibleMatches(candidates, '[role="navigation"] a[href]')
        addVisibleMatches(candidates, '[role="navigation"] button:not([disabled])')
        addVisibleMatches(candidates, 'aside a[href]')
        addVisibleMatches(candidates, 'aside button:not([disabled])')
        if (previous !== null && isVisible(previous)) candidates.push(previous)
        return candidates
      }

      const attempt = () => {
        if (cancelled) return true
        const active = document.activeElement
        const focusIsFree = active === null || active === document.body || active === document.documentElement || !active.isConnected
        // Never pull focus away from something the user (or a newer dialog)
        // deliberately focused while we waited for the sidebar to settle.
        if (!focusIsFree) return true
        if (focusFirst(treeCandidates())) return true
        if (mode === 'success' && focusFirst(navCandidates())) return true
        if (mode !== 'success' && focusFirst(navCandidates())) return true
        return false
      }

      const cancel = () => {
        cancelled = true
        for (const timer of timers) clearTimeout(timer)
        timers.clear()
      }

      if (attempt()) return cancel
      for (const delay of [0, 70, 180, 360, 700]) {
        const timer = setTimeout(() => {
          timers.delete(timer)
          if (cancelled) return
          if (attempt()) cancel()
        }, delay)
        timers.add(timer)
      }
      return cancel
    }

    function useDialogLifecycle(dialogRef, open, busy, controller, restoreCancelRef) {
      const busyRef = React.useRef(busy)
      busyRef.current = busy
      React.useEffect(() => {
        if (!open) return undefined
        const node = dialogRef.current
        if (node === null) return undefined
        if (restoreCancelRef.current !== null) {
          restoreCancelRef.current()
          restoreCancelRef.current = null
        }
        const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
        const capturedTarget = controller.getState().target
        const returnFocus = capturedTarget !== null && capturedTarget.returnFocus !== null && capturedTarget.returnFocus !== undefined
          ? capturedTarget.returnFocus
          : null
        const previousOverflow = document.body.style.overflow
        document.body.style.overflow = 'hidden'

        const focusable = () => Array.from(node.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
          .filter(element => isVisible(element))

        const onKeyDown = (event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            if (!busyRef.current) controller.cancel()
            return
          }
          if (event.key !== 'Tab') return
          const items = focusable()
          if (items.length === 0) {
            event.preventDefault()
            node.focus()
            return
          }
          const activeIndex = items.indexOf(document.activeElement)
          const first = items[0]
          const last = items[items.length - 1]
          if (event.shiftKey) {
            if (activeIndex <= 0) {
              event.preventDefault()
              last.focus()
            }
          } else if (activeIndex === -1 || activeIndex === items.length - 1) {
            event.preventDefault()
            first.focus()
          }
        }
        document.addEventListener('keydown', onKeyDown, true)
        return () => {
          document.removeEventListener('keydown', onKeyDown, true)
          document.body.style.overflow = previousOverflow
          const live = controller.getState()
          // A replacement target owns the focus; an ordinary close or
          // successful deletion has target === null and restores below.
          if (live.target !== null) return
          const mode = live.closeReason === 'success' ? 'success' : 'cancel'
          restoreCancelRef.current = restoreFocus({ mode, returnFocus, previous })
        }
      }, [open, controller, dialogRef, restoreCancelRef])
    }

    function TriCheckbox({ checked, indeterminate, disabled, onChange, className, ...rest }) {
      const ref = React.useRef(null)
      React.useEffect(() => {
        if (ref.current !== null) ref.current.indeterminate = indeterminate === true
      }, [indeterminate])
      return h('input', {
        ...rest,
        ref,
        type: 'checkbox',
        className: className || 'dsh-asc-checkbox',
        checked: checked === true,
        disabled: disabled === true,
        onChange,
      })
    }

    function DialogHeader({ title, busy, onClose, t }) {
      return h('header', { className: 'dsh-asc-header' },
        h('div', { className: 'dsh-asc-heading' },
          h('span', { className: 'dsh-asc-icon-tile', 'aria-hidden': 'true' }, h(WarningIcon, { className: 'dsh-asc-warning-icon' })),
          h('h2', { id: 'dsh-asc-dialog-title', className: 'dsh-asc-title' }, title),
        ),
        h('button', {
          type: 'button',
          className: 'dsh-asc-close',
          'aria-label': t('dialog.close'),
          'aria-disabled': busy ? 'true' : undefined,
          onClick: () => { if (!busy) onClose() },
        }, h(CloseIcon)),
      )
    }

    function TargetBanner({ title, t }) {
      return h('div', { className: 'dsh-asc-target' },
        h('span', { className: 'dsh-asc-target-label' }, t('dialog.targetLabel')),
        h('strong', { className: 'dsh-asc-target-title', title }, title),
      )
    }

    function AlwaysDeletedCard({ t }) {
      return h('section', { className: 'dsh-asc-always', 'aria-labelledby': 'dsh-asc-always-title' },
        h('h3', { id: 'dsh-asc-always-title', className: 'dsh-asc-always-title' },
          h('span', { className: 'dsh-asc-always-mark', 'aria-hidden': 'true' }),
          t('always.title'),
        ),
        h('ul', { className: 'dsh-asc-always-list' },
          ['always.log', 'always.metadata', 'always.assignment'].map(key => h('li', { key, className: 'dsh-asc-always-chip' }, t(key))),
        ),
        h('p', { className: 'dsh-asc-always-note' }, t('always.note')),
      )
    }

    function ErrorAlert({ code, scope, variant, t, message }) {
      return h('div', { className: 'dsh-asc-alert', role: 'alert' },
        h(WarningIcon, { className: 'dsh-asc-alert-icon' }),
        h('p', { className: 'dsh-asc-alert-text', id: 'dsh-asc-dialog-error' }, message || t(errorKeyFor(code, scope, variant))),
      )
    }

    function NoticeView({ notice, t, onDismiss }) {
      const warning = notice.kind === 'warning'
      const title = warning
        ? t('notice.warningTitle')
        : t(notice.alreadyDeleted ? 'notice.alreadyDeleted' : 'notice.deleted')
      const paragraphs = []
      if (warning && notice.partial) paragraphs.push({ key: 'partial', text: t('notice.partial') })
      if (warning && notice.refreshFailed) paragraphs.push({ key: 'refresh', text: t('notice.refreshFailed') })

      const completed = []
      for (const key of REMOVED_KEYS) {
        const count = notice.removed[key]
        if (typeof count === 'number' && count > 0) completed.push(t('notice.countItem', { label: t(`count.${key}`), count }))
      }
      if (completed.length > 0) {
        paragraphs.push({ key: 'completed', text: `${t('notice.completed')} — ${completed.join(' · ')}`, meta: true })
      }
      if (warning && notice.skipped.total > 0) {
        const codes = notice.skipped.codes.map(([code, count]) => `${code === 'UNKNOWN' ? t('notice.unknownCode') : code} × ${count}`)
        if (notice.skipped.omitted > 0) codes.push(`+${notice.skipped.omitted}`)
        paragraphs.push({ key: 'skipped', text: `${t('notice.notRemoved')} — ${codes.join(', ')}`, meta: true })
      }
      if (notice.reconciliationInfo) paragraphs.push({ key: 'reconcile', text: t('notice.reconciliationInfo'), meta: true })
      if (notice.pendingRestart) paragraphs.push({ key: 'restart', text: t('notice.pendingRestart') })

      return h('div', {
        className: `dsh-asc-notice dsh-asc-notice-${notice.kind}`,
        role: warning ? 'alert' : 'status',
        'aria-live': warning ? 'assertive' : 'polite',
        'aria-atomic': 'true',
      },
        h(warning ? WarningIcon : SuccessIcon, { className: 'dsh-asc-notice-icon' }),
        h('div', { className: 'dsh-asc-notice-body' },
          h('p', { className: 'dsh-asc-notice-title' }, title),
          paragraphs.map(paragraph => h('p', {
            key: paragraph.key,
            className: paragraph.meta ? 'dsh-asc-notice-meta' : 'dsh-asc-notice-text',
          }, paragraph.text)),
        ),
        h('button', {
          type: 'button',
          className: 'dsh-asc-notice-dismiss',
          'aria-label': t('notice.dismiss'),
          title: t('notice.dismiss'),
          onClick: onDismiss,
        }, h(CloseIcon)),
      )
    }

    function BulkNoticeView({ notice, t, onDismiss }) {
      const warning = notice.kind === 'warning'
      let title
      if (warning) title = t('bulk.notice.warningTitle')
      else if (notice.succeeded === 0 && (notice.cancelled || 0) > 0) title = t('bulk.notice.cancelled')
      else if (notice.succeeded > 0 && notice.alreadyDeleted === notice.succeeded) {
        title = t(notice.succeeded === 1 ? 'bulk.notice.alreadyDeletedOne' : 'bulk.notice.alreadyDeletedMany', { count: notice.succeeded })
      } else {
        title = t(notice.succeeded === 1 ? 'bulk.notice.deletedOne' : 'bulk.notice.deletedMany', { count: notice.succeeded })
      }
      const paragraphs = []
      if (warning) {
        const counts = [
          t('notice.countItem', { label: t('bulk.count.completed'), count: notice.succeeded }),
          t('notice.countItem', { label: t('bulk.count.failed'), count: notice.failed }),
          t('notice.countItem', { label: t('bulk.count.warningSessions'), count: notice.sessionsWithWarnings }),
          ...((notice.cancelled || 0) > 0 ? [t('notice.countItem', { label: t('bulk.jobCancelled'), count: notice.cancelled })] : []),
        ]
        paragraphs.push({ key: 'summary', text: counts.join(' · ') })
      }
      if (notice.alreadyDeleted > 0 && !(notice.succeeded === notice.alreadyDeleted && !warning)) {
        paragraphs.push({ key: 'already', text: t('bulk.notice.includingAlreadyDeleted', { count: notice.alreadyDeleted }), meta: true })
      }
      if (notice.refreshFailed) paragraphs.push({ key: 'refresh', text: t('bulk.notice.refreshFailed') })

      const completed = []
      for (const key of REMOVED_KEYS) {
        const count = notice.removed[key]
        if (typeof count === 'number' && count > 0) completed.push(t('notice.countItem', { label: t(`count.${key}`), count }))
      }
      if (completed.length > 0) {
        paragraphs.push({ key: 'completed', text: `${t('notice.completed')} — ${completed.join(' · ')}`, meta: true })
      }
      if (warning && notice.skipped.total > 0) {
        const codes = notice.skipped.codes.map(([code, count]) => `${code === 'UNKNOWN' ? t('notice.unknownCode') : code} × ${count}`)
        if (notice.skipped.omitted > 0) codes.push(`+${notice.skipped.omitted}`)
        paragraphs.push({ key: 'skipped', text: `${t('notice.notRemoved')} — ${codes.join(', ')}`, meta: true })
      }
      if (warning && notice.failedCodes.length > 0) {
        const codes = notice.failedCodes.map(([code, count]) => `${code === 'UNKNOWN' ? t('notice.unknownCode') : code} × ${count}`)
        if (notice.failedOmitted > 0) codes.push(`+${notice.failedOmitted}`)
        paragraphs.push({ key: 'failed', text: `${t('bulk.count.failed')} — ${codes.join(', ')}`, meta: true })
      }
      if (notice.reconciliationInfo) paragraphs.push({ key: 'reconcile', text: t('notice.reconciliationInfo'), meta: true })
      if (notice.pendingRestart) paragraphs.push({ key: 'restart', text: t('notice.pendingRestart') })
      return h('div', {
        className: `dsh-asc-notice dsh-asc-notice-${notice.kind}`,
        role: warning ? 'alert' : 'status',
        'aria-live': warning ? 'assertive' : 'polite',
        'aria-atomic': 'true',
      },
        h(warning ? WarningIcon : SuccessIcon, { className: 'dsh-asc-notice-icon' }),
        h('div', { className: 'dsh-asc-notice-body' },
          h('p', { className: 'dsh-asc-notice-title' }, title),
          paragraphs.map(paragraph => h('p', {
            key: paragraph.key,
            className: paragraph.meta ? 'dsh-asc-notice-meta' : 'dsh-asc-notice-text',
          }, paragraph.text)),
        ),
        h('button', {
          type: 'button',
          className: 'dsh-asc-notice-dismiss',
          'aria-label': t('notice.dismiss'),
          title: t('notice.dismiss'),
          onClick: onDismiss,
        }, h(CloseIcon)),
      )
    }

    function BulkTargetBanner({ sessions, t }) {
      const shown = sessions.slice(0, 3)
      const titleOf = session => session.title || t('dialog.untitled')
      return h('div', { className: 'dsh-asc-target dsh-asc-bulk-target' },
        h('div', { className: 'dsh-asc-bulk-target-head' },
          h('span', { className: 'dsh-asc-target-label' }, t('bulk.targetLabel')),
          h('strong', { className: 'dsh-asc-bulk-target-count' }, t(sessions.length === 1 ? 'bulk.targetCountOne' : 'bulk.targetCount', { count: sessions.length })),
        ),
        h('div', { className: 'dsh-asc-bulk-target-titles' },
          shown.map(session => h('span', { key: session.sessionId, className: 'dsh-asc-bulk-target-chip', title: titleOf(session) }, titleOf(session))),
        ),
        sessions.length > 3 && h('details', { className: 'dsh-asc-bulk-more' },
          h('summary', null, t('bulk.showAll', { count: sessions.length })),
          h('ul', { className: 'dsh-asc-bulk-more-list' },
            sessions.map(session => h('li', { key: session.sessionId }, titleOf(session))),
          ),
        ),
      )
    }

    function BulkAlwaysDeletedCard({ t }) {
      return h('section', { className: 'dsh-asc-always', 'aria-labelledby': 'dsh-asc-always-title' },
        h('h3', { id: 'dsh-asc-always-title', className: 'dsh-asc-always-title' },
          h('span', { className: 'dsh-asc-always-mark', 'aria-hidden': 'true' }),
          t('bulk.alwaysTitle'),
        ),
        h('ul', { className: 'dsh-asc-always-list' },
          ['always.log', 'always.metadata', 'always.assignment'].map(key => h('li', { key, className: 'dsh-asc-always-chip' }, t(key))),
        ),
        h('p', { className: 'dsh-asc-always-note' }, t('bulk.alwaysNote')),
      )
    }

    function BulkSessionRow({ session, selected, t, onToggle }) {
      const title = session.title || t('dialog.untitled')
      const workspace = session.workspace || t('bulk.workspaceUnknown')
      const date = session.updatedAt > 0 ? new Date(session.updatedAt).toLocaleDateString() : t('bulk.dateUnknown')
      return h('label', { className: 'dsh-asc-item dsh-asc-bulk-row' },
        h('input', {
          type: 'checkbox',
          className: 'dsh-asc-checkbox dsh-asc-item-checkbox',
          checked: selected,
          onChange: event => onToggle(session.sessionId, event.target.checked),
        }),
        h('span', { className: 'dsh-asc-item-content' },
          h('span', { className: 'dsh-asc-item-title', title }, title),
          h('span', { className: 'dsh-asc-subtitle', title: session.sessionId },
            `${shortSessionId(session.sessionId)} · ${date}`,
            h('span', { className: 'dsh-asc-v13-tags' },
              session.hasTracked && h('span', null, t('bulk.trackedTag')),
              session.hasWarnings && h('span', null, t('bulk.warningTag')),
            ),
          ),
        ),
      )
    }

    function RangeSelector({ count, controller, t }) {
      const [from, setFrom] = React.useState('1')
      const [to, setTo] = React.useState(String(Math.max(1, count)))
      React.useEffect(() => { setTo(value => value === '' ? String(Math.max(1, count)) : value) }, [count])
      return h('div', { className: 'dsh-asc-v13-row' },
        h('label', null, t('bulk.rangeFrom'), h('input', { type: 'number', min: 1, max: Math.max(1, count), value: from, onChange: event => setFrom(event.target.value) })),
        h('label', null, t('bulk.rangeTo'), h('input', { type: 'number', min: 1, max: Math.max(1, count), value: to, onChange: event => setTo(event.target.value) })),
        h('button', { type: 'button', className: 'dsh-asc-button dsh-asc-v13-small', disabled: count === 0, onClick: () => controller.selectRange(from, to) }, t('bulk.selectRange')),
      )
    }

    function IndexStatusBar({ state, controller, t }) {
      const status = state.indexStatus
      if (status === null || status === undefined) return null
      const total = Math.max(0, Number(status.total) || 0)
      const completed = Math.max(0, Number(status.completed) || 0)
      const percent = total > 0 ? Math.max(0, Math.min(100, Math.round(completed / total * 100))) : (status.state === 'idle' ? 100 : 0)
      let message
      if (status.state === 'scanning') message = t('bulk.indexScanning', { current: completed + 1, total: Math.max(total, completed + 1), percent })
      else if (status.state === 'paused' || status.paused) message = t('bulk.indexPaused', { completed, pending: Number(status.pending) || 0 })
      else if (status.state === 'deferred' || status.deferred) message = t('bulk.indexDeferred')
      else message = t('bulk.indexIdle', { completed })
      return h('div', { className: 'dsh-asc-v13-panel' },
        h('div', { className: 'dsh-asc-v13-actions' },
          h('strong', null, t('bulk.indexTitle')),
          h('span', { role: 'status', 'aria-live': 'polite' }, message),
          (status.state === 'scanning' || status.state === 'deferred' || status.state === 'paused' || status.paused || status.deferred) && h('button', {
            type: 'button', className: 'dsh-asc-button dsh-asc-v13-small',
            onClick: () => controller.controlIndex(status.paused ? 'resume' : 'pause'),
          }, t(status.paused ? 'bulk.resumeIndex' : 'bulk.pauseIndex')),
        ),
        h('div', { className: 'dsh-asc-v13-progress', 'aria-hidden': 'true' }, h('span', { style: { width: `${percent}%` } })),
        Number(status.incomplete) > 0 && h('div', null, t('bulk.indexIncomplete', { count: status.incomplete })),
      )
    }

    function SnapshotSettingsPanel({ state, controller, t }) {
      const [draft, setDraft] = React.useState(null)
      React.useEffect(() => {
        if (state.settings !== null) setDraft({ ...state.settings, excludePatterns: Array.isArray(state.settings.excludePatterns) ? state.settings.excludePatterns.join('\n') : '' })
      }, [state.settings])
      if (draft === null) return null
      const set = patch => setDraft(current => ({ ...current, ...patch }))
      const workspaceId = state.target?.workspaceId || ''
      const workspaceDays = draft.workspaceRetentionDays?.[workspaceId]
      const setWorkspaceDays = value => setDraft(current => {
        const map = { ...(current.workspaceRetentionDays || {}) }
        if (String(value).trim() === '') delete map[workspaceId]
        else map[workspaceId] = Number(value)
        return { ...current, workspaceRetentionDays: map }
      })
      const save = () => controller.saveSettings({
        snapshotsEnabled: draft.snapshotsEnabled === true,
        secureStorage: draft.secureStorage === true && state.secureStorageAvailable === true,
        maxFileMiB: Number(draft.maxFileMiB), maxSessionMiB: Number(draft.maxSessionMiB), expiryDays: Number(draft.expiryDays),
        jobRetentionDays: Number(draft.jobRetentionDays),
        workspaceRetentionDays: draft.workspaceRetentionDays || {},
        excludePatterns: String(draft.excludePatterns || '').split(/\r?\n/).map(value => value.trim()).filter(Boolean),
      })
      return h('details', { className: 'dsh-asc-v13-settings' },
        h('summary', null, t('bulk.settingsTitle')),
        h('div', { className: 'dsh-asc-v13-grid' },
          h('label', { className: 'dsh-asc-v13-wide' }, h('span', null, h('input', { type: 'checkbox', checked: draft.snapshotsEnabled === true, onChange: event => set({ snapshotsEnabled: event.target.checked }) }), ' ', t('bulk.snapshotsEnabled'))),
          h('label', { className: 'dsh-asc-v13-wide' }, h('span', null, h('input', { type: 'checkbox', disabled: !state.secureStorageAvailable, checked: state.secureStorageAvailable && draft.secureStorage === true, onChange: event => set({ secureStorage: event.target.checked }) }), ' ', t('bulk.secureStorage'))),
          !state.secureStorageAvailable && h('p', { className: 'dsh-asc-v13-wide' }, t('bulk.secureUnavailable')),
          h('label', null, t('bulk.maxFile'), h('input', { type: 'number', min: 1, max: 1024, value: draft.maxFileMiB, onChange: event => set({ maxFileMiB: event.target.value }) })),
          h('label', null, t('bulk.maxSession'), h('input', { type: 'number', min: 1, max: 8192, value: draft.maxSessionMiB, onChange: event => set({ maxSessionMiB: event.target.value }) })),
          h('label', null, t('bulk.expiryDays'), h('input', { type: 'number', min: 1, max: 3650, value: draft.expiryDays, onChange: event => set({ expiryDays: event.target.value }) })),
          h('label', null, t('bulk.settingsWorkspaceExpiry'), h('input', { type: 'number', min: 1, max: 3650, placeholder: String(draft.expiryDays), value: workspaceDays ?? '', onChange: event => setWorkspaceDays(event.target.value) })),
          h('label', null, t('bulk.settingsJobRetention'), h('input', { type: 'number', min: 1, max: 3650, value: draft.jobRetentionDays ?? 7, onChange: event => set({ jobRetentionDays: event.target.value }) })),
          h('label', { className: 'dsh-asc-v13-wide' }, t('bulk.excludePatterns'), h('textarea', { value: draft.excludePatterns, spellCheck: false, onChange: event => set({ excludePatterns: event.target.value }) })),
        ),
        h('div', { className: 'dsh-asc-v13-actions' },
          h('button', { type: 'button', className: 'dsh-asc-button dsh-asc-v13-small', disabled: state.settingsBusy, onClick: save }, t(state.settingsBusy ? 'bulk.savingSettings' : 'bulk.saveSettings')),
          state.settingsMessage === 'saved' && h('span', { role: 'status' }, t('bulk.settingsSaved')),
          state.settingsMessage === 'failed' && h('span', { role: 'alert' }, t('bulk.settingsFailed')),
        ),
      )
    }

    function jobStatusLabel(t, status) {
      return t(`bulk.job${status.split('_').map(part => part.charAt(0).toUpperCase() + part.slice(1)).join('')}`)
    }

    function JobProgress({ state, controller, t }) {
      const job = state.job
      if (job === null) return null
      let processing = 0
      let queued = 0
      let failed = 0
      let completed = 0
      let cancelled = 0
      for (const target of job.targets) {
        if (target.status === 'processing') processing += 1
        else if (target.status === 'queued') queued += 1
        else if (target.status === 'failed') failed += 1
        else if (target.status === 'cancelled') cancelled += 1
        else completed += 1
      }
      const percent = job.targets.length > 0 ? Math.round((completed + failed + cancelled) / job.targets.length * 100) : 0
      const terminal = ['completed', 'completed_with_warnings', 'failed', 'cancelled'].includes(job.status)
      const failedTargets = job.targets.filter(target => target.status === 'failed').map(target => target.sessionId)
      return h(React.Fragment, null,
        h('p', { className: 'dsh-asc-bulk-intro' }, t('bulk.jobWorkspace', { workspace: job.workspaceTitle || state.target?.workspaceTitle || '—' })),
        h('div', { className: 'dsh-asc-v13-panel' },
          h('strong', { role: 'status', 'aria-live': 'polite' }, t('bulk.jobOverall', { status: jobStatusLabel(t, job.status) })),
          h('div', null, `${t('bulk.jobCounts', { completed, processing, queued, failed })}${cancelled > 0 ? ` · ${t('bulk.jobCancelled')} ${cancelled}` : ''}`),
          h('div', { className: 'dsh-asc-v13-progress', 'aria-hidden': 'true' }, h('span', { style: { width: `${percent}%` } })),
          state.jobError && h('div', { role: 'alert' }, t('bulk.jobUnconfirmed')),
          job.cancelRequested && !terminal && h('div', { role: 'note' }, t('bulk.jobCancelRequested')),
          h('div', { className: 'dsh-asc-v13-actions' },
            !terminal && queued > 0 && h('button', { type: 'button', className: 'dsh-asc-button dsh-asc-v13-small', disabled: state.jobControlBusy === true, onClick: () => controller.controlJob('cancel') }, t('bulk.jobCancelQueued', { count: queued })),
            terminal && failed > 0 && h('button', { type: 'button', className: 'dsh-asc-button dsh-asc-v13-small', disabled: state.jobControlBusy === true, onClick: () => controller.controlJob('retry') }, t('bulk.jobRetryFailed', { count: failed })),
          ),
        ),
        h('ul', { className: 'dsh-asc-v13-job-list' },
          job.targets.map(target => h('li', { key: target.sessionId },
            h('span', null, h('strong', null, target.title || t('dialog.untitled')), h('br'), t('bulk.jobSelected', { count: target.selectedCount || 0 }), target.attempts > 1 ? ` · ${t('bulk.jobAttempts', { count: target.attempts })}` : ''),
            h('span', { 'aria-label': `${target.status}: ${target.title || target.sessionId}` }, jobStatusLabel(t, target.status), target.error?.code ? ` · ${target.error.code}` : '', target.result?.skipped?.length ? ` · ${t('notice.notRemoved')} ${target.result.skipped.length}` : '', target.result?.reconciliation ? ` · ${t('bulk.jobOutcome')}: ${target.result.reconciliation.projection} / ${target.result.reconciliation.search}` : ''),
          )),
        ),
      )
    }

    function LatestJobSummary({ state, t }) {
      const latest = state.jobHistory?.[0]
      if (latest === undefined || !['completed', 'completed_with_warnings', 'failed', 'cancelled'].includes(latest.status)) return null
      let completed = 0
      let failed = 0
      for (const target of latest.targets) { if (target.status === 'completed') completed += 1; else if (target.status === 'failed') failed += 1 }
      return h('div', { className: 'dsh-asc-v13-panel', role: 'status', 'aria-live': 'polite' },
        h('strong', null, t('bulk.jobTitle')), ' · ', jobStatusLabel(t, latest.status), ' · ',
        t('bulk.jobCounts', { completed, processing: 0, queued: 0, failed }),
      )
    }

    function MaintenanceCenter({ state, controller, t }) {
      const maintenance = state.maintenance
      if (maintenance === null || maintenance === undefined) return null
      const jobs = Array.isArray(maintenance.jobs) ? maintenance.jobs.slice(0, 12) : []
      const snapshots = maintenance.snapshots || {}
      const security = maintenance.securityAvailable === true
      const busy = state.maintenanceBusy === true
      const pendingProjection = Number(maintenance.reconciliation?.pendingSessions) || 0
      const terminal = status => ['completed', 'completed_with_warnings', 'failed', 'cancelled'].includes(status)
      return h('details', { className: 'dsh-asc-v13-settings' },
        h('summary', null, t('maintenance.title')),
        h('div', { className: 'dsh-asc-v13-panel' },
          h('strong', null, t('maintenance.jobs')),
          jobs.length === 0 ? h('p', null, t('maintenance.noJobs')) : h('ul', { className: 'dsh-asc-v13-job-list' }, jobs.map(job => {
            const queued = job.targets.filter(target => target.status === 'queued').length
            const failed = job.targets.filter(target => target.status === 'failed').length
            const completed = job.targets.filter(target => target.status === 'completed').length
            return h('li', { key: job.id },
              h('span', null, h('strong', null, job.workspaceTitle || job.title || job.id), h('br'), `${jobStatusLabel(t, job.status)} · ${t('bulk.jobCounts', { completed, processing: job.targets.filter(target => target.status === 'processing').length, queued, failed })}`),
              h('span', { className: 'dsh-asc-v13-actions' },
                !terminal(job.status) && queued > 0 && h('button', { type: 'button', className: 'dsh-asc-button dsh-asc-v13-small', disabled: busy, onClick: () => controller.controlMaintenanceJob(job.id, 'cancel') }, t('bulk.jobCancelQueued', { count: queued })),
                terminal(job.status) && failed > 0 && h('button', { type: 'button', className: 'dsh-asc-button dsh-asc-v13-small', disabled: busy, onClick: () => controller.controlMaintenanceJob(job.id, 'retry') }, t('bulk.jobRetryFailed', { count: failed })),
              ),
            )
          })),
        ),
        h('div', { className: 'dsh-asc-v13-panel' },
          h('strong', null, t('maintenance.index')),
          h(IndexStatusBar, { state: { ...state, indexStatus: maintenance.index }, controller, t }),
        ),
        h('div', { className: 'dsh-asc-v13-panel' },
          h('strong', null, t('maintenance.snapshots')),
          h('p', null, t('maintenance.snapshotCounts', { sessions: snapshots.sessions || 0, plaintext: snapshots.plaintext || 0, encrypted: snapshots.encrypted || 0, bytes: formatBytes(snapshots.bytes || 0) || '0 B' })),
          (snapshots.expired || 0) > 0 && h('p', null, t('maintenance.snapshotExpired', { count: snapshots.expired })),
          !security && h('p', { role: 'note' }, t('maintenance.securityUnavailable')),
          h('div', { className: 'dsh-asc-v13-actions' },
            (snapshots.plaintext || 0) > 0 && h('button', { type: 'button', className: 'dsh-asc-button dsh-asc-v13-small', disabled: busy || !security, onClick: () => controller.maintenanceAction('migrate-snapshots') }, t('maintenance.migrate')),
            (snapshots.encrypted || 0) > 0 && h('button', { type: 'button', className: 'dsh-asc-button dsh-asc-v13-small', disabled: busy || !security, onClick: () => controller.maintenanceAction('rotate-key') }, t('maintenance.rotate')),
            (snapshots.sessions || 0) > 0 && h('button', { type: 'button', className: 'dsh-asc-button dsh-asc-v13-small', disabled: busy, onClick: () => { if (typeof window.confirm !== 'function' || window.confirm(t('maintenance.purgeConfirm'))) controller.maintenanceAction('purge-snapshots') } }, t('maintenance.purge')),
            (snapshots.expired || 0) > 0 && h('button', { type: 'button', className: 'dsh-asc-button dsh-asc-v13-small', disabled: busy, onClick: () => controller.maintenanceAction('expire-snapshots') }, t('maintenance.expire')),
          ),
        ),
        h('div', { className: 'dsh-asc-v13-panel' },
          h('strong', null, t('maintenance.reconciliation')),
          pendingProjection === 0 ? h('p', null, t('maintenance.projectionVerified')) : h('p', null, t('maintenance.projectionPending', { count: pendingProjection })),
          h('p', null, maintenance.reconciliation?.search === 'disabled' ? t('maintenance.searchDisabled') : t('maintenance.searchAutomatic')),
          pendingProjection > 0 && h('button', { type: 'button', className: 'dsh-asc-button dsh-asc-v13-small', disabled: busy, onClick: () => controller.maintenanceAction('retry-maintenance') }, t('maintenance.retry')),
        ),
        h('div', { className: 'dsh-asc-v13-actions' },
          h('button', { type: 'button', className: 'dsh-asc-button dsh-asc-v13-small', disabled: busy, onClick: () => controller.refreshMaintenance() }, t('maintenance.refresh')),
          busy && h('span', { role: 'status' }, t('maintenance.busy')),
          !busy && state.maintenanceMessage === 'done' && h('span', { role: 'status' }, t('maintenance.done')),
          !busy && state.maintenanceMessage === 'failed' && h('span', { role: 'alert' }, t('maintenance.failed')),
        ),
      )
    }

    function BulkPickerLegacy({ state, controller, t }) {
      const sessions = state.sessions
      const visible = filterArchivedSessions(sessions, state.query)
      if (sessions.length === 0) {
        return h(React.Fragment, null,
          h('p', { id: 'dsh-asc-bulk-intro', className: 'dsh-asc-bulk-intro' }, t('bulk.description')),
          h('div', { className: 'dsh-asc-empty' },
            h('span', { className: 'dsh-asc-empty-icon', 'aria-hidden': 'true' }, h(SuccessIcon)),
            h('h3', { className: 'dsh-asc-empty-title' }, t('bulk.noArchivedTitle')),
            h('p', { className: 'dsh-asc-empty-body' }, t('bulk.noArchivedBody')),
          ),
        )
      }
      const selectedCount = state.selectedSessionIds.size
      const shownSelected = visible.filter(session => state.selectedSessionIds.has(session.sessionId)).length
      const checked = visible.length > 0 && shownSelected === visible.length
      const indeterminate = shownSelected > 0 && shownSelected < visible.length
      const filtered = state.query.trim().length > 0
      return h(React.Fragment, null,
        h('p', { id: 'dsh-asc-bulk-intro', className: 'dsh-asc-bulk-intro' }, t('bulk.description')),
        h('div', { className: 'dsh-asc-bulk-search' },
          h('input', {
            type: 'search',
            className: 'dsh-asc-bulk-input',
            value: state.query,
            placeholder: t('bulk.searchPlaceholder'),
            'aria-label': t('bulk.searchLabel'),
            autoComplete: 'off',
            spellCheck: false,
            onChange: event => controller.setQuery(event.target.value),
          }),
          state.query.length > 0 && h('button', {
            type: 'button',
            className: 'dsh-asc-bulk-search-clear',
            'aria-label': t('bulk.clearSearch'),
            title: t('bulk.clearSearch'),
            onClick: () => controller.setQuery(''),
          }, h(CloseIcon)),
        ),
        h('div', { className: 'dsh-asc-bulk-meta' },
          h('span', null, t('bulk.total', { count: state.total })),
          filtered && h('span', { className: 'dsh-asc-bulk-meta-dot', 'aria-hidden': 'true' }),
          filtered && h('span', null, t('bulk.shown', { count: visible.length })),
        ),
        h('div', { className: 'dsh-asc-selection' },
          h('label', { className: 'dsh-asc-master', title: t('bulk.selectAllShown') },
            h(TriCheckbox, {
              checked,
              indeterminate,
              disabled: visible.length === 0,
              onChange: () => controller.toggleAllShown(),
            }),
            h('span', null, t('bulk.selectAllShown')),
          ),
          h('span', { className: 'dsh-asc-selection-count' }, t('bulk.selectedSummary', { selected: selectedCount, total: sessions.length })),
          h('button', {
            type: 'button',
            className: 'dsh-asc-clear',
            'aria-disabled': selectedCount === 0 ? 'true' : undefined,
            onClick: () => { if (selectedCount > 0) controller.clearSessionSelection() },
          }, t('bulk.clearSelection')),
        ),
        visible.length === 0
          ? h('p', { className: 'dsh-asc-bulk-nomatch' }, t('bulk.noMatches'))
          : h('div', { className: 'dsh-asc-bulk-list', role: 'group', 'aria-label': t('bulk.title') },
              visible.map(session => h(BulkSessionRow, {
                key: session.sessionId,
                session,
                selected: state.selectedSessionIds.has(session.sessionId),
                t,
                onToggle: controller.toggleSession,
              })),
            ),
      )
    }

    function BulkPicker({ state, controller, t }) {
      const workspace = state.workspace?.title || state.target?.workspaceTitle || t('bulk.workspaceUnknown')
      if (state.sessions.length === 0) {
        return h(React.Fragment, null,
          h('p', { id: 'dsh-asc-bulk-intro', className: 'dsh-asc-bulk-intro' }, t('bulk.scopedDescription')),
          h('div', { className: 'dsh-asc-v13-panel' }, t('bulk.scopeLabel', { workspace })),
          h(IndexStatusBar, { state, controller, t }),
          h(LatestJobSummary, { state, t }),
          h(MaintenanceCenter, { state, controller, t }),
          h('div', { className: 'dsh-asc-empty' },
            h('span', { className: 'dsh-asc-empty-icon', 'aria-hidden': 'true' }, h(SuccessIcon)),
            h('h3', { className: 'dsh-asc-empty-title' }, t('bulk.noArchivedTitle')),
            h('p', { className: 'dsh-asc-empty-body' }, t('bulk.noArchivedBody')),
          ),
        )
      }
      const visible = filterArchivedSessions(state.sessions, state.query, { ageDays: state.ageDays, flag: state.flag })
      const selectedCount = state.selectedSessionIds.size
      const shownSelected = visible.filter(session => state.selectedSessionIds.has(session.sessionId)).length
      const checked = visible.length > 0 && shownSelected === visible.length
      const indeterminate = shownSelected > 0 && shownSelected < visible.length
      const filtered = state.query.trim().length > 0 || state.ageDays > 0 || state.flag !== 'all'
      return h(React.Fragment, null,
        h('p', { id: 'dsh-asc-bulk-intro', className: 'dsh-asc-bulk-intro' }, t('bulk.scopedDescription')),
        h('div', { className: 'dsh-asc-v13-panel' }, t('bulk.scopeLabel', { workspace })),
        h(IndexStatusBar, { state, controller, t }),
        h(LatestJobSummary, { state, t }),
        h(SnapshotSettingsPanel, { state, controller, t }),
        h(MaintenanceCenter, { state, controller, t }),
        h('div', { className: 'dsh-asc-bulk-search' },
          h('input', {
            type: 'search', className: 'dsh-asc-bulk-input', value: state.query,
            placeholder: t('bulk.searchPlaceholder'), 'aria-label': t('bulk.searchLabel'), autoComplete: 'off', spellCheck: false,
            onChange: event => controller.setQuery(event.target.value),
          }),
          state.query.length > 0 && h('button', { type: 'button', className: 'dsh-asc-bulk-search-clear', 'aria-label': t('bulk.clearSearch'), title: t('bulk.clearSearch'), onClick: () => controller.setQuery('') }, h(CloseIcon)),
        ),
        h('div', { className: 'dsh-asc-v13-row' },
          h('label', null, t('bulk.ageLabel'), h('select', { value: String(state.ageDays), onChange: event => controller.setFilter({ ageDays: Number(event.target.value) }) },
            h('option', { value: '0' }, t('bulk.ageAll')), h('option', { value: '7' }, t('bulk.age7')), h('option', { value: '30' }, t('bulk.age30')), h('option', { value: '90' }, t('bulk.age90')),
          )),
          h('label', null, t('bulk.flagLabel'), h('select', { value: state.flag, onChange: event => controller.setFilter({ flag: event.target.value }) },
            h('option', { value: 'all' }, t('bulk.flagAll')), h('option', { value: 'tracked' }, t('bulk.flagTracked')), h('option', { value: 'warnings' }, t('bulk.flagWarnings')),
          )),
        ),
        h('div', { className: 'dsh-asc-bulk-meta' },
          h('span', null, t('bulk.total', { count: state.total })),
          filtered && h('span', { className: 'dsh-asc-bulk-meta-dot', 'aria-hidden': 'true' }),
          filtered && h('span', null, t('bulk.shown', { count: visible.length })),
        ),
        h('div', { className: 'dsh-asc-selection' },
          h('label', { className: 'dsh-asc-master', title: t('bulk.selectAllShown') },
            h(TriCheckbox, { checked, indeterminate, disabled: visible.length === 0, onChange: () => controller.toggleAllShown() }),
            h('span', null, t('bulk.selectAllShown')),
          ),
          h('span', { className: 'dsh-asc-selection-count' }, t('bulk.selectedSummary', { selected: selectedCount, total: state.sessions.length })),
          h('button', { type: 'button', className: 'dsh-asc-clear', 'aria-disabled': selectedCount === 0 ? 'true' : undefined, onClick: () => { if (selectedCount > 0) controller.clearSessionSelection() } }, t('bulk.clearSelection')),
        ),
        h(RangeSelector, { count: visible.length, controller, t }),
        visible.length === 0
          ? h('p', { className: 'dsh-asc-bulk-nomatch' }, t('bulk.noMatches'))
          : h('div', { className: 'dsh-asc-bulk-list', role: 'group', 'aria-label': t('bulk.title') },
              visible.map(session => h(BulkSessionRow, { key: session.sessionId, session, selected: state.selectedSessionIds.has(session.sessionId), t, onToggle: controller.toggleSession })),
            ),
      )
    }

    function BulkReviewFooter({ busy, deleteError, sessionCount, selectedCount, t, onCancel, onConfirm }) {
      let label
      if (deleteError) {
        label = sessionCount === 1
          ? t('bulk.retryOne', { items: selectedCount })
          : t('bulk.retryMany', { sessions: sessionCount, items: selectedCount })
      } else {
        label = sessionCount === 1
          ? t('bulk.confirmOne', { items: selectedCount })
          : t('bulk.confirmMany', { sessions: sessionCount, items: selectedCount })
      }
      const note = deleteError
        ? t('bulk.footerRetry')
        : selectedCount > 0
          ? t('bulk.footerSelected', { sessions: sessionCount, items: selectedCount })
          : t('bulk.footerNone', { sessions: sessionCount })
      return h('footer', { className: 'dsh-asc-footer' },
        h('p', { className: 'dsh-asc-footer-note' }, note),
        h('div', { className: 'dsh-asc-actions' },
          h('button', {
            type: 'button',
            className: 'dsh-asc-button',
            'data-autofocus': 'true',
            'aria-disabled': busy ? 'true' : undefined,
            onClick: () => { if (!busy) onCancel() },
          }, t('dialog.cancel')),
          h('button', {
            type: 'button',
            className: `dsh-asc-button ${deleteError ? 'dsh-asc-button-primary' : 'dsh-asc-button-danger'}`,
            'aria-disabled': busy ? 'true' : undefined,
            onClick: () => { if (!busy) void onConfirm() },
          },
            busy && h('span', { className: 'dsh-asc-spinner', 'aria-hidden': 'true' }),
            h('span', null, label),
          ),
        ),
      )
    }

    function ItemRow({ item, group, selectedIds, busy, t, onToggle }) {
      const selectable = isSelectable(item, group)
      const selected = selectable && selectedIds.has(item.id)
      const title = item.title || t('item.untitled')
      const fullPath = item.path || item.displayPath || ''
      const shownPath = item.displayPath || item.path || ''
      const subtitle = item.subtitle && item.subtitle !== title && item.subtitle !== shownPath ? item.subtitle : ''
      const sizeText = formatBytes(item.size)
      const badges = []
      let actionKey
      if (selectable) {
        actionKey = ACTION_BADGES[item.action] || 'badge.protected'
        badges.push({ text: t(actionKey), tone: item.action })
      } else if (item.action === 'none') {
        actionKey = 'badge.protected'
        badges.push({ text: t(actionKey), tone: 'protected' })
      } else {
        actionKey = 'badge.unavailable'
        badges.push({ text: t(actionKey), tone: 'unavailable' })
      }
      if (item.self) badges.push({ text: t('badge.cleaner'), tone: 'cleaner' })
      let hostBadge = item.badge.trim()
      if (hostBadge) {
        const comparable = hostBadge.toLocaleLowerCase()
        const duplicates = badges.some(badge => badge.text.toLocaleLowerCase() === comparable)
          || dictionaries.en[actionKey].toLocaleLowerCase() === comparable
          || dictionaries.zh[actionKey].toLocaleLowerCase() === comparable
          || (item.self && (dictionaries.en['badge.cleaner'].toLocaleLowerCase() === comparable || dictionaries.zh['badge.cleaner'].toLocaleLowerCase() === comparable))
        if (!duplicates) badges.push({ text: hostBadge, tone: 'host' })
      }

      return h('label', { className: `dsh-asc-item${selectable ? '' : ' dsh-asc-item-disabled'}` },
        h('input', {
          type: 'checkbox',
          className: 'dsh-asc-checkbox dsh-asc-item-checkbox',
          checked: selected,
          disabled: busy || !selectable,
          onChange: (event) => {
            if (!busy && selectable) onToggle(item.id, event.target.checked)
          },
        }),
        h('span', { className: 'dsh-asc-item-content' },
          h('span', { className: 'dsh-asc-item-top' },
            h('span', { className: 'dsh-asc-item-title', title: fullPath || title }, title),
            badges.map((badge, index) => h('span', {
              key: `${badge.tone}-${index}`,
              className: `dsh-asc-badge dsh-asc-badge-${badge.tone}`,
            }, badge.text)),
            sizeText && h('span', { className: 'dsh-asc-size' }, sizeText),
          ),
          subtitle && h('span', { className: 'dsh-asc-subtitle' }, subtitle),
          shownPath && shownPath !== title && h('span', { className: 'dsh-asc-path', title: fullPath }, shownPath),
          item.reason && h('span', { className: 'dsh-asc-reason' }, item.reason),
          selected && item.self && h('span', { className: 'dsh-asc-self-note' }, t('item.selfSelected')),
        ),
      )
    }

    function GroupCard({ group, index, selectedIds, busy, t, onToggleGroup, onToggleItem }) {
      const [expanded, setExpanded] = React.useState(true)
      const isPlugins = group.id === 'plugins'
      const title = group.title || t('group.untitled')
      const titleId = `dsh-asc-group-title-${index}`
      const bodyId = `dsh-asc-group-body-${index}`
      const noticeId = `dsh-asc-plugin-notice-${index}`
      let selectableCount = 0
      let selectedCount = 0
      let autoCount = 0
      let autoSelected = 0
      for (const item of group.items) {
        if (isSelectable(item, group)) {
          selectableCount += 1
          if (selectedIds.has(item.id)) selectedCount += 1
        }
        if (isAutoEligible(item, group)) {
          autoCount += 1
          if (selectedIds.has(item.id)) autoSelected += 1
        }
      }
      let checked = autoCount > 0 && autoSelected === autoCount
      let indeterminate = autoSelected > 0 && autoSelected < autoCount
      // The plugins group checkbox is an indicator only. Manual per-plugin
      // checks update it, but it is never a path to checking plugins in bulk.
      if (isPlugins) {
        checked = selectableCount > 0 && selectedCount === selectableCount
        indeterminate = selectedCount > 0 && selectedCount < selectableCount
      }
      const disabled = busy || isPlugins || autoCount === 0
      const countText = selectableCount > 0
        ? t('selection.summary', { selected: selectedCount, total: selectableCount })
        : t('selection.groupProtected', { count: group.items.length })
      const tone = group.kind === 'restore' ? 'restore' : (isPlugins ? 'plugins' : 'delete')

      return h('section', { className: `dsh-asc-group dsh-asc-group-${tone}`, 'aria-labelledby': titleId },
        h('div', { className: 'dsh-asc-group-head' },
          h('label', {
            className: 'dsh-asc-group-check',
            title: isPlugins ? t('selection.pluginsNotice') : t('selection.groupAria', { title }),
          }, h(TriCheckbox, {
            checked,
            indeterminate,
            disabled,
            'aria-label': isPlugins ? t('selection.pluginsGroupAria') : t('selection.groupAria', { title }),
            onChange: () => { if (!disabled) onToggleGroup(group.id) },
          })),
          h('button', {
            type: 'button',
            className: 'dsh-asc-toggle',
            'aria-expanded': expanded ? 'true' : 'false',
            'aria-controls': bodyId,
            'aria-disabled': busy ? 'true' : undefined,
            onClick: () => { if (!busy) setExpanded(value => !value) },
          },
            h('span', { className: 'dsh-asc-group-accent', 'aria-hidden': 'true' }),
            h('span', { id: titleId, className: 'dsh-asc-group-title' }, title),
            h('span', { className: 'dsh-asc-group-count' }, countText),
            h(ChevronIcon, { className: `dsh-asc-chevron${expanded ? ' dsh-asc-chevron-open' : ''}` }),
          ),
        ),
        expanded && h('div', { id: bodyId, className: 'dsh-asc-group-body' },
          group.description && h('p', { className: 'dsh-asc-group-desc' }, group.description),
          isPlugins && h('p', { className: 'dsh-asc-plugin-note', id: noticeId }, t('selection.pluginsNotice')),
          h('div', { className: 'dsh-asc-items' },
            group.items.map(item => h(ItemRow, {
              key: item.id,
              item,
              group,
              selectedIds,
              busy,
              t,
              onToggle: onToggleItem,
            })),
          ),
        ),
      )
    }

    function SelectionBar({ inventory, selectedIds, busy, t, onToggleAll, onClear }) {
      let selectable = 0
      let selected = 0
      let auto = 0
      let autoSelected = 0
      for (const group of inventory.groups) {
        for (const item of group.items) {
          if (isSelectable(item, group)) {
            selectable += 1
            if (selectedIds.has(item.id)) selected += 1
          }
          if (isAutoEligible(item, group)) {
            auto += 1
            if (selectedIds.has(item.id)) autoSelected += 1
          }
        }
      }
      const checked = auto > 0 && autoSelected === auto
      const indeterminate = autoSelected > 0 && autoSelected < auto
      const disabled = busy || auto === 0
      return h('div', { className: 'dsh-asc-selection' },
        h('label', { className: 'dsh-asc-master', title: t('selection.masterTitle') },
          h(TriCheckbox, {
            checked,
            indeterminate,
            disabled,
            onChange: () => { if (!disabled) onToggleAll() },
          }),
          h('span', null, t('selection.selectAll')),
        ),
        h('span', { className: 'dsh-asc-selection-count' }, selectable > 0 ? t('selection.summary', { selected, total: selectable }) : t('selection.noneSelectable')),
        h('button', {
          type: 'button',
          className: 'dsh-asc-clear',
          'aria-disabled': busy || selected === 0 ? 'true' : undefined,
          onClick: () => { if (!busy && selected > 0) onClear() },
        }, t('selection.clear')),
      )
    }

    function ReviewFooter({ busy, deleteError, selectedCount, t, onCancel, onConfirm }) {
      let label
      if (deleteError) {
        label = selectedCount > 0 ? t('dialog.retrySelected', { count: selectedCount }) : t('dialog.retrySessionOnly')
      } else {
        label = selectedCount > 0 ? t('dialog.confirmSelected', { count: selectedCount }) : t('dialog.confirmSessionOnly')
      }
      return h('footer', { className: 'dsh-asc-footer' },
        h('p', { className: 'dsh-asc-footer-note' }, selectedCount > 0 ? t('footer.selectedNote', { count: selectedCount }) : t('footer.sessionOnly')),
        h('div', { className: 'dsh-asc-actions' },
          h('button', {
            type: 'button',
            className: 'dsh-asc-button',
            'data-autofocus': 'true',
            'aria-disabled': busy ? 'true' : undefined,
            onClick: () => { if (!busy) onCancel() },
          }, t('dialog.cancel')),
          h('button', {
            type: 'button',
            className: `dsh-asc-button ${deleteError ? 'dsh-asc-button-primary' : 'dsh-asc-button-danger'}`,
            'aria-disabled': busy ? 'true' : undefined,
            onClick: () => { if (!busy) void onConfirm() },
          },
            busy && h('span', { className: 'dsh-asc-spinner', 'aria-hidden': 'true' }),
            h('span', null, label),
          ),
        ),
      )
    }

    function ArchivedSessionOverlay({ controller, t }) {
      const state = useControllerState(controller)
      const open = state.target !== null
      const busy = state.phase === 'deleting'
      const dialogRef = React.useRef(null)
      const restoreCancelRef = React.useRef(null)
      const lastFocusEpoch = React.useRef('closed')
      useDialogLifecycle(dialogRef, open, busy, controller, restoreCancelRef)

      const focusEpoch = !open
        ? 'closed'
        : state.phase === 'loading'
          ? 'loading'
          : state.phase === 'deleting'
            ? 'deleting'
            : state.inventory === null ? 'inventory-error' : 'ready'

      React.useEffect(() => {
        const previousEpoch = lastFocusEpoch.current
        lastFocusEpoch.current = focusEpoch
        if (!open || focusEpoch === 'deleting') return
        // A delete error keeps the failed action's focus (now the Retry
        // button) instead of jumping back to Cancel.
        if (focusEpoch === 'ready' && previousEpoch === 'deleting') return
        const node = dialogRef.current
        if (node === null) return
        const initial = node.querySelector('[data-autofocus="true"]')
        if (initial instanceof HTMLElement) focusElement(initial, false)
      }, [focusEpoch, open])

      React.useEffect(() => () => {
        if (restoreCancelRef.current !== null) {
          restoreCancelRef.current()
          restoreCancelRef.current = null
        }
      }, [])

      let dialogRoot = null
      if (open) {
        const target = state.target
        const inventory = state.inventory
        const displayTitle = (inventory !== null && inventory.title) || target.displayTitle || t('dialog.untitled')
        const phaseLoading = state.phase === 'loading'
        const inventoryError = !phaseLoading && inventory === null
        let title = t('dialog.title')
        let describedBy = 'dsh-asc-dialog-warning'
        if (inventoryError) {
          title = t('dialog.titleFailed')
          describedBy = 'dsh-asc-dialog-error'
        } else if (phaseLoading) {
          describedBy = 'dsh-asc-dialog-status'
        }

        let body = null
        let footer = null
        if (phaseLoading) {
          body = h(React.Fragment, null,
            h(TargetBanner, { title: displayTitle, t }),
            h('div', { className: 'dsh-asc-state' },
              h('span', { className: 'dsh-asc-spinner dsh-asc-spinner-large', 'aria-hidden': 'true' }),
              h('p', { id: 'dsh-asc-dialog-status', className: 'dsh-asc-state-title', role: 'status', 'aria-live': 'polite' }, t('loading.preparing')),
            ),
          )
          footer = h('footer', { className: 'dsh-asc-footer' },
            h('div', { className: 'dsh-asc-actions' },
              h('button', {
                type: 'button',
                className: 'dsh-asc-button',
                'data-autofocus': 'true',
                onClick: () => controller.cancel(),
              }, t('dialog.cancel')),
            ),
          )
        } else if (inventoryError) {
          body = h(React.Fragment, null,
            h(TargetBanner, { title: displayTitle, t }),
            h('div', { className: 'dsh-asc-state' },
              h(ErrorAlert, { code: state.errorCode || 'GENERIC', scope: 'inventory', variant: state.errorVariant, t }),
            ),
          )
          footer = h('footer', { className: 'dsh-asc-footer' },
            h('div', { className: 'dsh-asc-actions' },
              h('button', {
                type: 'button',
                className: 'dsh-asc-button',
                'aria-disabled': undefined,
                onClick: () => controller.cancel(),
              }, t('dialog.cancel')),
              h('button', {
                type: 'button',
                className: 'dsh-asc-button dsh-asc-button-primary',
                'data-autofocus': 'true',
                onClick: () => controller.retryInventory(),
              }, t('loading.retry')),
            ),
          )
        } else {
          const selectedCount = sanitizedSelection(inventory, state.selectedIds).length
          const hasRestore = inventory.groups.some(group => group.id === 'modified' || group.kind === 'restore' || group.items.some(item => item.action === 'restore'))
          const deleteError = state.errorScope === 'delete' && state.errorCode !== null
          body = h(React.Fragment, null,
            h(TargetBanner, { title: displayTitle, t }),
            h('div', { className: 'dsh-asc-danger', role: 'note' },
              h('h3', { className: 'dsh-asc-danger-title' }, t('warning.title')),
              h('p', { id: 'dsh-asc-dialog-warning', className: 'dsh-asc-danger-text' }, t('warning.body')),
            ),
            h(AlwaysDeletedCard, { t }),
            h('section', { className: 'dsh-asc-optional', 'aria-labelledby': 'dsh-asc-optional-title' },
              h('div', { className: 'dsh-asc-optional-head' },
                h('h3', { id: 'dsh-asc-optional-title', className: 'dsh-asc-optional-title' }, t('optional.title')),
                h('p', { id: 'dsh-asc-dialog-optional', className: 'dsh-asc-optional-desc' }, t('optional.description')),
              ),
              hasRestore && h('p', { className: 'dsh-asc-optional-note' }, t('optional.restoreNote')),
              inventory.warnings.length > 0 && h('p', { className: 'dsh-asc-optional-note dsh-asc-optional-note-warn', role: 'note' }, t('optional.inventoryWarnings')),
              busy && h('div', { className: 'dsh-asc-work-status', role: 'status', 'aria-live': 'polite' },
                h('span', { className: 'dsh-asc-spinner', 'aria-hidden': 'true' }),
                h('span', null, t('dialog.deleting')),
              ),
              deleteError && h(ErrorAlert, { code: state.errorCode, scope: 'delete', variant: state.errorVariant, t }),
              inventory.groups.length === 0
                ? h('div', { className: 'dsh-asc-empty' },
                    h('span', { className: 'dsh-asc-empty-icon', 'aria-hidden': 'true' }, h(SuccessIcon)),
                    h('h3', { className: 'dsh-asc-empty-title' }, t('empty.title')),
                    h('p', { className: 'dsh-asc-empty-body' }, t('empty.body')),
                  )
                : h(React.Fragment, null,
                    h(SelectionBar, {
                      inventory,
                      selectedIds: state.selectedIds,
                      busy,
                      t,
                      onToggleAll: () => controller.toggleAll(),
                      onClear: () => controller.clearSelection(),
                    }),
                    h('div', { className: 'dsh-asc-groups' },
                      inventory.groups.map((group, index) => h(GroupCard, {
                        key: `${group.id}-${index}`,
                        group,
                        index,
                        selectedIds: state.selectedIds,
                        busy,
                        t,
                        onToggleGroup: (id) => controller.toggleGroup(id),
                        onToggleItem: (id, checked) => controller.toggleItem(id, checked),
                      })),
                    ),
                  ),
            ),
          )
          footer = h(ReviewFooter, {
            busy,
            deleteError,
            selectedCount,
            t,
            onCancel: () => controller.cancel(),
            onConfirm: () => controller.confirm(),
          })
        }

        dialogRoot = h('div', { className: 'dsh-asc-root', role: 'presentation' },
          h('div', {
            className: 'dsh-asc-mask',
            'aria-hidden': 'true',
            onClick: () => { if (!busy) controller.cancel() },
          }),
          h('div', {
            ref: dialogRef,
            className: 'dsh-asc-dialog',
            role: 'dialog',
            'aria-modal': 'true',
            'aria-labelledby': 'dsh-asc-dialog-title',
            'aria-describedby': describedBy,
            'aria-busy': busy || phaseLoading ? 'true' : undefined,
            tabIndex: -1,
            onMouseDown: (event) => { event.stopPropagation() },
          },
            h(DialogHeader, { title, busy, onClose: () => controller.cancel(), t }),
            h('div', { className: 'dsh-asc-scroll' }, body),
            footer,
          ),
        )
      }

      return h(React.Fragment, null,
        h('style', { id: 'dsh-asc-styles' }, CSS + BULK_CSS),
        dialogRoot,
        state.notice !== null && h(NoticeView, { notice: state.notice, t, onDismiss: () => controller.dismissNotice() }),
      )
    }

    function ArchivedBulkOverlay({ controller, t }) {
      const state = useControllerState(controller)
      const open = state.target !== null
      const busy = state.phase === 'starting-job'
      const dialogRef = React.useRef(null)
      const restoreCancelRef = React.useRef(null)
      const lastFocusEpoch = React.useRef('closed')
      useDialogLifecycle(dialogRef, open, busy, controller, restoreCancelRef)

      const focusEpoch = !open
        ? 'closed'
        : state.phase === 'starting-job'
          ? 'deleting'
          : state.phase === 'job'
            ? 'job'
          : state.phase === 'review'
            ? state.previewInventory === null ? 'preview-error' : state.previewInventory.sessions.length === 0 ? 'preview-empty' : 'review'
            : state.phase

      React.useEffect(() => {
        const previousEpoch = lastFocusEpoch.current
        lastFocusEpoch.current = focusEpoch
        if (!open || focusEpoch === 'deleting') return
        if (focusEpoch === 'review' && previousEpoch === 'deleting') return
        const node = dialogRef.current
        if (node === null) return
        const initial = node.querySelector('[data-autofocus="true"]')
        if (initial instanceof HTMLElement) focusElement(initial, false)
      }, [focusEpoch, open])

      React.useEffect(() => () => {
        if (restoreCancelRef.current !== null) {
          restoreCancelRef.current()
          restoreCancelRef.current = null
        }
      }, [])

      let dialogRoot = null
      if (open) {
        const phase = state.phase
        let title = t('bulk.title')
        let describedBy = 'dsh-asc-bulk-intro'
        let body = null
        let footer = null
        const cancelOnlyFooter = () => h('footer', { className: 'dsh-asc-footer' },
          h('div', { className: 'dsh-asc-actions' },
            h('button', {
              type: 'button',
              className: 'dsh-asc-button',
              'data-autofocus': 'true',
              onClick: () => controller.cancel(),
            }, t('dialog.cancel')),
          ),
        )

        if (phase === 'loading-list') {
          describedBy = 'dsh-asc-dialog-status'
          body = h('div', { className: 'dsh-asc-state' },
            h('span', { className: 'dsh-asc-spinner dsh-asc-spinner-large', 'aria-hidden': 'true' }),
            h('p', { id: 'dsh-asc-dialog-status', className: 'dsh-asc-state-title', role: 'status', 'aria-live': 'polite' }, t('bulk.loadingList')),
          )
          footer = cancelOnlyFooter()
        } else if (phase === 'list-error') {
          title = t('bulk.listErrorTitle')
          describedBy = 'dsh-asc-dialog-error'
          body = h('div', { className: 'dsh-asc-state' },
            h(ErrorAlert, { message: t(bulkErrorKeyFor(state.errorCode || 'ARCHIVE_LIST_FAILED', 'list', state.errorVariant)) }),
          )
          footer = h('footer', { className: 'dsh-asc-footer' },
            h('div', { className: 'dsh-asc-actions' },
              h('button', { type: 'button', className: 'dsh-asc-button', onClick: () => controller.cancel() }, t('dialog.cancel')),
              h('button', {
                type: 'button',
                className: 'dsh-asc-button dsh-asc-button-primary',
                'data-autofocus': 'true',
                onClick: () => controller.retryList(),
              }, t('loading.retry')),
            ),
          )
        } else if (phase === 'picker') {
          const selected = state.selectedSessionIds.size
          body = h(BulkPicker, { state, controller, t })
          footer = h('footer', { className: 'dsh-asc-footer' },
            h('p', { className: 'dsh-asc-footer-note' }, t('bulk.pickerNote')),
            h('div', { className: 'dsh-asc-actions' },
              h('button', {
                type: 'button',
                className: 'dsh-asc-button',
                'data-autofocus': 'true',
                onClick: () => controller.cancel(),
              }, t('dialog.cancel')),
              h('button', {
                type: 'button',
                className: 'dsh-asc-button dsh-asc-button-primary',
                'aria-disabled': selected === 0 ? 'true' : undefined,
                onClick: () => { if (state.selectedSessionIds.size > 0) controller.confirmPicker() },
              }, t(selected === 1 ? 'bulk.reviewOne' : 'bulk.reviewMany', { count: selected })),
            ),
          )
        } else if (phase === 'loading-preview') {
          const count = state.selectedSessionIds.size
          describedBy = 'dsh-asc-dialog-status'
          body = h(React.Fragment, null,
            h(TargetBanner, { title: t(count === 1 ? 'bulk.targetCountOne' : 'bulk.targetCount', { count }), t }),
            h('div', { className: 'dsh-asc-state' },
              h('span', { className: 'dsh-asc-spinner dsh-asc-spinner-large', 'aria-hidden': 'true' }),
              h('p', { id: 'dsh-asc-dialog-status', className: 'dsh-asc-state-title', role: 'status', 'aria-live': 'polite' }, t('bulk.loadingPreview', { count })),
            ),
          )
          footer = cancelOnlyFooter()
        } else if (phase === 'starting-job') {
          describedBy = 'dsh-asc-dialog-status'
          body = h('div', { className: 'dsh-asc-state' },
            h('span', { className: 'dsh-asc-spinner dsh-asc-spinner-large', 'aria-hidden': 'true' }),
            h('p', { id: 'dsh-asc-dialog-status', className: 'dsh-asc-state-title', role: 'status', 'aria-live': 'polite' }, t('bulk.deleting', { count: state.selectedSessionIds.size })),
          )
          footer = cancelOnlyFooter()
        } else if (phase === 'job') {
          title = t('bulk.jobTitle')
          describedBy = 'dsh-asc-bulk-intro'
          body = h(JobProgress, { state, controller, t })
          footer = h('footer', { className: 'dsh-asc-footer' },
            h('div', { className: 'dsh-asc-actions' },
              h('button', { type: 'button', className: 'dsh-asc-button dsh-asc-button-primary', 'data-autofocus': 'true', onClick: () => controller.cancel() }, t('bulk.jobHide')),
            ),
          )
        } else if (phase === 'review' && state.previewInventory === null) {
          const count = state.selectedSessionIds.size
          title = t('bulk.previewErrorTitle')
          describedBy = 'dsh-asc-dialog-error'
          body = h(React.Fragment, null,
            h(TargetBanner, { title: t(count === 1 ? 'bulk.targetCountOne' : 'bulk.targetCount', { count }), t }),
            h('div', { className: 'dsh-asc-state' },
              h(ErrorAlert, { message: t(bulkErrorKeyFor(state.errorCode || 'INVENTORY_FAILED', 'preview', state.errorVariant)) }),
            ),
          )
          footer = h('footer', { className: 'dsh-asc-footer' },
            h('div', { className: 'dsh-asc-actions' },
              h('button', { type: 'button', className: 'dsh-asc-button', onClick: () => controller.cancel() }, t('dialog.cancel')),
              h('button', { type: 'button', className: 'dsh-asc-button', onClick: () => controller.backToPicker() }, t('bulk.back')),
              h('button', {
                type: 'button',
                className: 'dsh-asc-button dsh-asc-button-primary',
                'data-autofocus': 'true',
                onClick: () => controller.retryPreview(),
              }, t('bulk.retryPreview')),
            ),
          )
        } else {
          const inventory = state.previewInventory
          const sessionCount = inventory.sessions.length
          const skipped = summarizeSkipped(inventory.skippedSessions)
          if (sessionCount === 0) {
            title = t('bulk.emptyPreviewTitle')
            describedBy = 'dsh-asc-bulk-empty-desc'
            body = h(React.Fragment, null,
              skipped.total > 0 && h('div', { className: 'dsh-asc-bulk-warning', role: 'note' },
                h('p', { className: 'dsh-asc-bulk-warning-title' }, t(skipped.total === 1 ? 'bulk.skippedOne' : 'bulk.skippedMany', { count: skipped.total })),
              ),
              h('div', { className: 'dsh-asc-empty' },
                h('span', { className: 'dsh-asc-empty-icon', 'aria-hidden': 'true' }, h(SuccessIcon)),
                h('h3', { className: 'dsh-asc-empty-title' }, t('bulk.emptyPreviewTitle')),
                h('p', { id: 'dsh-asc-bulk-empty-desc', className: 'dsh-asc-empty-body' }, t('bulk.emptyPreviewBody')),
              ),
            )
            footer = h('footer', { className: 'dsh-asc-footer' },
              h('div', { className: 'dsh-asc-actions' },
                h('button', { type: 'button', className: 'dsh-asc-button', onClick: () => controller.cancel() }, t('dialog.cancel')),
                h('button', {
                  type: 'button',
                  className: 'dsh-asc-button dsh-asc-button-primary',
                  'data-autofocus': 'true',
                  onClick: () => controller.backToPicker(),
                }, t('bulk.back')),
              ),
            )
          } else {
            title = t(sessionCount === 1 ? 'bulk.reviewTitleOne' : 'bulk.reviewTitle', { count: sessionCount })
            describedBy = 'dsh-asc-dialog-warning'
            const hasRestore = inventory.groups.some(group => group.id === 'modified' || group.kind === 'restore' || group.items.some(item => item.action === 'restore'))
            const deleteError = state.errorScope === 'delete' && state.errorCode !== null
            const selectedCount = sanitizedSelection(inventory, state.selectedIds).length
            const skippedCodes = skipped.codes.map(([code, count]) => `${code === 'UNKNOWN' ? t('notice.unknownCode') : code} × ${count}`)
            if (skipped.omitted > 0) skippedCodes.push(`+${skipped.omitted}`)
            body = h(React.Fragment, null,
              h(BulkTargetBanner, { sessions: inventory.sessions, t }),
              h(IndexStatusBar, { state, controller, t }),
              skipped.total > 0 && h('div', { className: 'dsh-asc-bulk-warning', role: 'note' },
                h('p', { className: 'dsh-asc-bulk-warning-title' }, t(skipped.total === 1 ? 'bulk.skippedOne' : 'bulk.skippedMany', { count: skipped.total })),
                skippedCodes.length > 0 && h('p', { className: 'dsh-asc-bulk-warning-codes' }, `${t('notice.notRemoved')} — ${skippedCodes.join(', ')}`),
              ),
              h('div', { className: 'dsh-asc-danger', role: 'note' },
                h('h3', { className: 'dsh-asc-danger-title' }, t('warning.title')),
                h('p', { id: 'dsh-asc-dialog-warning', className: 'dsh-asc-danger-text' }, t('warning.body')),
              ),
              h(BulkAlwaysDeletedCard, { t }),
              h('section', { className: 'dsh-asc-optional', 'aria-labelledby': 'dsh-asc-optional-title' },
                h('div', { className: 'dsh-asc-optional-head' },
                  h('h3', { id: 'dsh-asc-optional-title', className: 'dsh-asc-optional-title' }, t('optional.title')),
                  h('p', { id: 'dsh-asc-dialog-optional', className: 'dsh-asc-optional-desc' }, t('bulk.optionalDescription')),
                ),
                hasRestore && h('p', { className: 'dsh-asc-optional-note' }, t('optional.restoreNote')),
                inventory.warnings.length > 0 && h('p', { className: 'dsh-asc-optional-note dsh-asc-optional-note-warn', role: 'note' }, t('optional.inventoryWarnings')),
                busy && h('div', { className: 'dsh-asc-work-status', role: 'status', 'aria-live': 'polite' },
                  h('span', { className: 'dsh-asc-spinner', 'aria-hidden': 'true' }),
                  h('span', null, t('bulk.deleting', { count: sessionCount })),
                ),
                deleteError && h(ErrorAlert, { message: t(bulkErrorKeyFor(state.errorCode, 'delete', state.errorVariant)) }),
                inventory.groups.length === 0
                  ? h('div', { className: 'dsh-asc-empty' },
                      h('span', { className: 'dsh-asc-empty-icon', 'aria-hidden': 'true' }, h(SuccessIcon)),
                      h('h3', { className: 'dsh-asc-empty-title' }, t('empty.title')),
                      h('p', { className: 'dsh-asc-empty-body' }, t('bulk.emptyArtifactsBody')),
                    )
                  : h(React.Fragment, null,
                      h(SelectionBar, {
                        inventory,
                        selectedIds: state.selectedIds,
                        busy,
                        t,
                        onToggleAll: () => controller.toggleAll(),
                        onClear: () => controller.clearSelection(),
                      }),
                      h('div', { className: 'dsh-asc-groups' },
                        inventory.groups.map((group, index) => h(GroupCard, {
                          key: `${group.id}-${index}`,
                          group,
                          index,
                          selectedIds: state.selectedIds,
                          busy,
                          t,
                          onToggleGroup: id => controller.toggleGroup(id),
                          onToggleItem: (id, checked) => controller.toggleItem(id, checked),
                        })),
                      ),
                    ),
              ),
            )
            footer = h(BulkReviewFooter, {
              busy,
              deleteError,
              sessionCount,
              selectedCount,
              t,
              onCancel: () => controller.cancel(),
              onConfirm: () => controller.confirmDelete(),
            })
          }
        }

        dialogRoot = h('div', { className: 'dsh-asc-root', role: 'presentation' },
          h('div', {
            className: 'dsh-asc-mask',
            'aria-hidden': 'true',
            onClick: () => { if (!busy) controller.cancel() },
          }),
          h('div', {
            ref: dialogRef,
            className: 'dsh-asc-dialog dsh-asc-bulk-dialog',
            role: 'dialog',
            'aria-modal': 'true',
            'aria-labelledby': 'dsh-asc-dialog-title',
            'aria-describedby': describedBy,
            'aria-busy': busy || phase === 'loading-list' || phase === 'loading-preview' ? 'true' : undefined,
            tabIndex: -1,
            onMouseDown: event => { event.stopPropagation() },
          },
            h(DialogHeader, { title, busy, onClose: () => controller.cancel(), t }),
            h('div', { className: 'dsh-asc-scroll' }, body),
            footer,
          ),
        )
      }

      return h(React.Fragment, null,
        dialogRoot,
        state.notice !== null && h(BulkNoticeView, { notice: state.notice, t, onDismiss: () => controller.dismissNotice() }),
      )
    }

    return {
      inject: ['slots', 'locale', 'sessions'],
      apply(ctx) {
        const controller = createController(async () => {
          await ctx.sessions.refresh()
        })
        const bulkController = createBulkController(async () => {
          await ctx.sessions.refresh()
        })

        ctx.effect(() => ctx.locale.register(NS, dictionaries), 'archived-session-cleaner.locales')
        ctx.effect(() => () => { controller.dispose() }, 'archived-session-cleaner.controller')
        ctx.effect(() => () => { bulkController.dispose() }, 'archived-session-cleaner.bulk-controller')

        function ArchivedSessionDeleteMenuItem({ sessionId, displayTitle, useWorkspaces, useMenuOpenState, t }) {
          const archived = useWorkspaces(snapshot => snapshot.archivedSessionIds.includes(sessionId))
          const [, setOpen] = useMenuOpenState()
          if (!archived) return null
          const title = displayTitle || t('dialog.untitled')
          return h('button', {
            type: 'button',
            role: 'menuitem',
            className: 'dsh-asc-menu-item',
            onClick: (event) => {
              const invoker = event.currentTarget instanceof HTMLElement ? event.currentTarget : null
              const active = document.activeElement instanceof HTMLElement ? document.activeElement : null
              const row = invoker !== null ? invoker.closest('[role="treeitem"]') : null
              const activeRow = active !== null && typeof active.closest === 'function' ? active.closest('[role="treeitem"]') : null
              const returnFocus = row || activeRow || active || invoker
              event.preventDefault()
              event.stopPropagation()
              setOpen(false)
              // Let the host dismiss its popup before the overlay moves focus.
              setTimeout(() => {
                controller.open({ sessionId, displayTitle: title, returnFocus })
              }, 0)
            },
          },
            h(TrashIcon, { className: 'dsh-asc-menu-icon' }),
            h('span', { className: 'dsh-asc-menu-label' }, t('menu.delete')),
          )
        }

        function ArchivedSessionBulkMenuItem({ sessionId, useWorkspaces, useMenuOpenState, t }) {
          const archived = useWorkspaces(snapshot => snapshot.archivedSessionIds.includes(sessionId))
          const workspace = useWorkspaces(snapshot => snapshot.items.find(item => Array.isArray(item.sessionIds) && item.sessionIds.includes(sessionId)) ?? null)
          const [, setOpen] = useMenuOpenState()
          if (!archived || workspace === null) return null
          return h('button', {
            type: 'button',
            role: 'menuitem',
            className: 'dsh-asc-menu-item',
            onClick: (event) => {
              const invoker = event.currentTarget instanceof HTMLElement ? event.currentTarget : null
              const active = document.activeElement instanceof HTMLElement ? document.activeElement : null
              const row = invoker !== null ? invoker.closest('[role="treeitem"]') : null
              const activeRow = active !== null && typeof active.closest === 'function' ? active.closest('[role="treeitem"]') : null
              const returnFocus = row || activeRow || active || invoker
              event.preventDefault()
              event.stopPropagation()
              setOpen(false)
              setTimeout(() => { bulkController.open({ returnFocus, workspaceId: workspace.workspaceId, workspaceTitle: workspace.title || workspace.path || '' }) }, 0)
            },
          },
            h(BulkTrashIcon, { className: 'dsh-asc-menu-icon' }),
            h('span', { className: 'dsh-asc-menu-label' }, t('menu.bulkDelete')),
          )
        }

        function Overlay(props) {
          return h(React.Fragment, null,
            h(ArchivedSessionOverlay, { controller, t: props.t }),
            h(ArchivedBulkOverlay, { controller: bulkController, t: props.t }),
          )
        }

        ctx.slots.inject('sidebar.workspaces.session.menu.item', () => ctx.slots.register({
          name: 'sidebar.workspaces.session.menu.item',
          id: 'archived-session-delete',
          order: 550,
          locale: NS,
        }, ArchivedSessionDeleteMenuItem))

        ctx.slots.inject('sidebar.workspaces.session.menu.item', () => ctx.slots.register({
          name: 'sidebar.workspaces.session.menu.item',
          id: 'archived-session-bulk-delete',
          order: 560,
          locale: NS,
        }, ArchivedSessionBulkMenuItem))

        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'archived-session-cleaner-overlay',
          order: 20,
          locale: NS,
        }, Overlay))
      },
    }
  },
})
