import { RooCodeEventName, type CommandExecutionStatus } from "@roo-code/types"
import { ExecaTerminal } from "../../integrations/terminal/ExecaTerminal"
import { isCommandSnapshotUnchanged } from "../auto-approval/reviewer"
import { prepareUnrestrictedEvidence } from "../auto-approval/unrestrictedEvidence"
import type { Task } from "../task/Task"
import type { ToolCallbacks } from "./BaseTool"
import { formatResponse } from "../prompts/responses"

interface Job {
	command: string
	executionId: string
	timeoutMs: number
}

async function runJob(task: Task, cwd: string, job: Job, index: number) {
	const { command, executionId, timeoutMs } = job
	const send = (status: CommandExecutionStatus) =>
		task.providerRef.deref()?.postMessageToWebview({
			type: "commandExecutionStatus",
			text: JSON.stringify(status),
		})
	// Do not share Task.terminalProcess or interactive command_output prompts.
	const terminal = new ExecaTerminal(-1 - index, cwd)
	let output = ""
	let exitCode: number | undefined
	let timedOut = false
	const process = terminal.runCommand(command, {
		onLine: (line) => {
			output = (output + line).slice(-8192)
			send({ executionId, status: "output", output })
		},
		onCompleted: (text) => {
			if (text === undefined) return
			output = text.length > 8192 ? "[...truncated...]\n" + text.slice(-8192) : text
		},
		onShellExecutionStarted: (pid) => send({ executionId, status: "started", pid, command }),
		onShellExecutionComplete: (details) => {
			exitCode = details.exitCode
		},
	})
	const cancel = () => process.abort()
	task.once(RooCodeEventName.TaskAborted, cancel)
	const timer =
		timeoutMs > 0
			? setTimeout(() => {
					timedOut = true
					cancel()
				}, timeoutMs)
			: undefined
	try {
		await process
		return { command, exitCode: timedOut || task.abort ? null : (exitCode ?? null), timedOut, output }
	} finally {
		clearTimeout(timer)
		task.off(RooCodeEventName.TaskAborted, cancel)
		send(timedOut ? { executionId, status: "timeout" } : { executionId, status: "exited", exitCode })
	}
}

export async function executeCommandBatch(
	task: Task,
	callbacks: ToolCallbacks,
	commands: string[],
	cwd: string,
	timeoutFor: (command: string) => number,
) {
	const { pushToolResult, askApproval } = callbacks
	const fail = (reason: string) => pushToolResult(formatResponse.toolError("Batch not started: " + reason))
	const enabled = async () => {
		const state = await task.providerRef.deref()?.getState()
		return !task.abort && state?.autoApprovalTier === "unrestricted" && state.autoApprovalTierEnabled !== false
	}
	if (!(await enabled())) return fail("High Trust is not active.")
	if (commands.length < 2 || commands.length > 4 || commands.some((c) => !c.trim()))
		return fail("Expected 2–4 independent commands.")
	for (const command of commands) {
		const ignored = task.rooIgnoreController?.validateCommand(command)
		if (ignored) {
			await task.say("rooignore_error", ignored)
			return pushToolResult(formatResponse.rooIgnoreError(ignored))
		}
	}
	const snapshots = await Promise.all(commands.map((c) => prepareUnrestrictedEvidence(c, cwd)))
	const jobs: Job[] = []
	// Approval UI supports one pending ask. Never launch the first job while
	// another command still needs a decision.
	for (const [index, command] of commands.entries()) {
		const snapshot = snapshots[index]
		if (!snapshot || snapshot.autoApprovalBlockedReason) {
			return fail(
				`#${index + 1}: ${snapshot?.autoApprovalBlockedReason ?? "Missing evidence"}. Request individual manual review.`,
			)
		}
		if (!(await enabled())) return fail("Approval settings changed.")
		if (!(await askApproval("command", command, undefined, undefined, cwd))) return
		jobs.push({ command, executionId: String(task.lastMessageTs), timeoutMs: timeoutFor(command) })
	}
	const fresh = await Promise.all(snapshots.map((s) => s && isCommandSnapshotUnchanged(s)))
	const changed = fresh.findIndex((ok) => !ok)
	if (changed >= 0) return fail(`#${changed + 1}: working directory or script changed during review.`)
	if (!(await enabled())) return fail("Approval settings changed.")
	task.consecutiveMistakeCount = 0
	const results = await Promise.allSettled(jobs.map((job, i) => runJob(task, cwd, job, i)))
	const report = results.map((result, i) =>
		result.status === "fulfilled"
			? result.value
			: { command: commands[i], exitCode: null, error: String(result.reason) },
	)
	if (report.some((r) => r.exitCode !== 0)) task.didToolFailInCurrentTurn = true
	pushToolResult(JSON.stringify(report))
}
