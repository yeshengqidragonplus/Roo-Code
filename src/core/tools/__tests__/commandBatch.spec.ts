import { EventEmitter } from "node:events"
import { RooCodeEventName } from "@roo-code/types"
import { ExecaTerminal } from "../../../integrations/terminal/ExecaTerminal"
import type { Task } from "../../task/Task"
import { NativeToolCallParser } from "../../assistant-message/NativeToolCallParser"
import { isCommandSnapshotUnchanged } from "../../auto-approval/reviewer"
import { executeCommandBatch } from "../commandBatch"

vi.mock("../../auto-approval/reviewer", () => ({ isCommandSnapshotUnchanged: vi.fn() }))

describe("High Trust command batches", () => {
	const commands = ["echo first", "echo second"]
	const setup = () => {
		const callbacks = {
			askApproval: vi.fn().mockResolvedValue(true),
			pushToolResult: vi.fn(),
			handleError: vi.fn(),
		}
		const provider = {
			getState: vi.fn().mockResolvedValue({ autoApprovalTier: "unrestricted" }),
			postMessageToWebview: vi.fn(),
		}
		const task = Object.assign(new EventEmitter(), {
			providerRef: { deref: () => provider },
			lastMessageTs: 1,
			abort: false,
		}) as unknown as Task
		const finish: Array<() => void> = []
		const abort = vi.fn()
		const run = vi.spyOn(ExecaTerminal.prototype, "runCommand").mockImplementation((command, cb) => {
			const promise = new Promise<void>((resolve) => {
				finish.push(() => {
					cb.onShellExecutionComplete({ exitCode: 0 }, {} as never)
					cb.onCompleted(command, {} as never)
					resolve()
				})
			})
			return Object.assign(promise, { abort }) as unknown as ReturnType<ExecaTerminal["runCommand"]>
		})
		vi.mocked(isCommandSnapshotUnchanged).mockResolvedValue(true)
		const start = () => executeCommandBatch(task, callbacks, commands, process.cwd(), () => 0)
		return { task, callbacks, provider, finish, abort, run, start }
	}

	afterEach(() => {
		vi.restoreAllMocks()
	})

	it("keeps real terminal results separate", async () => {
		const { start, callbacks, run } = setup()
		run.mockRestore()
		await start()
		const report = JSON.parse(callbacks.pushToolResult.mock.calls[0][0])
		expect(report).toMatchObject([
			{ exitCode: 0, output: expect.stringContaining("first") },
			{ exitCode: 0, output: expect.stringContaining("second") },
		])
		expect(report[0].output).not.toContain("second")
		expect(report[1].output).not.toContain("first")
	}, 15000)

	it("only accepts bounded arrays in finalized JSON", () => {
		const parse = (command: string[]) =>
			NativeToolCallParser.parseToolCall({
				id: "batch",
				name: "execute_commands_parallel",
				arguments: JSON.stringify({ commands: command, cwd: null }),
			})
		expect(parse(commands)).toMatchObject({ nativeArgs: { commands } })
		expect(
			NativeToolCallParser.parseToolCall({
				id: "legacy",
				name: "execute_command",
				arguments: JSON.stringify({ command: commands }),
			}),
		).toBeNull()
		expect(parse(["echo first", " "])).toBeNull()
		expect(parse(Array(5).fill("echo"))).toBeNull()
		NativeToolCallParser.startStreamingToolCall("batch", "execute_commands_parallel")
		expect(
			NativeToolCallParser.processStreamingChunk("batch", '{"commands":["echo first",')?.nativeArgs,
		).toBeUndefined()
		expect(NativeToolCallParser.finalizeStreamingToolCall("batch")).toBeNull()
	})
	it("waits for both approvals, runs concurrently, and reports in request order", async () => {
		const { start, finish, callbacks } = setup()
		const pending = start()
		await vi.waitFor(() => expect(finish).toHaveLength(2))
		expect(callbacks.askApproval).toHaveBeenCalledTimes(2)
		finish[1]()
		finish[0]()
		await pending
		expect(JSON.parse(callbacks.pushToolResult.mock.calls[0][0]).map((r: { output: string }) => r.output)).toEqual(
			commands,
		)
	})
	it("starts nothing after rejection of the last command", async () => {
		const { start, callbacks, run } = setup()
		callbacks.askApproval.mockResolvedValueOnce(true).mockResolvedValueOnce(false)
		await start()
		expect(callbacks.askApproval).toHaveBeenCalledTimes(2)
		expect(run).not.toHaveBeenCalled()
	})
	it("does not start stale or disabled batches", async () => {
		const { start, run, provider, callbacks } = setup()
		vi.mocked(isCommandSnapshotUnchanged).mockResolvedValueOnce(false)
		await start()
		provider.getState.mockResolvedValue({ autoApprovalTier: "sandbox" })
		await start()
		expect(callbacks.pushToolResult).toHaveBeenCalledTimes(2)
		expect(run).not.toHaveBeenCalled()
	})
	it("cancels each process on task abort and removes listeners", async () => {
		const { start, task, finish, abort } = setup()
		const pending = start()
		await vi.waitFor(() => expect(finish).toHaveLength(2))
		task.abort = true
		task.emit(RooCodeEventName.TaskAborted)
		expect(abort).toHaveBeenCalledTimes(2)
		finish.forEach((done) => done())
		await pending
		expect(task.listenerCount(RooCodeEventName.TaskAborted)).toBe(0)
	})
})
