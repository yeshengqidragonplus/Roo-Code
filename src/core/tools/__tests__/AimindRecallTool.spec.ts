import { AimindRecallTool } from "../AimindRecallTool"
import * as sources from "../../knowledge/aimindSources"
import * as modes from "../../../shared/modes"
import * as validation from "../validateToolUse"

vi.mock("fs/promises", () => ({ default: { realpath: vi.fn(async (value: string) => value) } }))
vi.mock("../../knowledge/aimindSources", () => ({ listAimindSources: vi.fn(), runAimindRecall: vi.fn() }))
vi.mock("../../../shared/modes", () => ({ getExecutionModeConfig: vi.fn() }))
vi.mock("../validateToolUse", () => ({ isToolAllowedForMode: vi.fn() }))

describe("AimindRecallTool", () => {
	const source = {
		id: "library",
		projectPath: "/project",
		kbPath: "/kb",
		executablePath: "/aimind",
		executableSha256: "hash",
		modeSlug: "kb-researcher",
	}
	let task: any
	let callbacks: any
	const params = { source_id: "library", tag: "unity", keyword: null, collection: null, limit: 10 }
	beforeEach(() => {
		vi.clearAllMocks()
		vi.mocked(sources.listAimindSources).mockReturnValue([source])
		vi.mocked(sources.runAimindRecall).mockResolvedValue('{"results":[]}')
		vi.mocked(modes.getExecutionModeConfig).mockReturnValue({ nativeToolNames: ["aimind_recall"] } as any)
		vi.mocked(validation.isToolAllowedForMode).mockReturnValue(true)
		const provider = {
			context: { globalState: {} },
			getState: vi.fn().mockResolvedValue({ customModes: [], disabledTools: [] }),
		}
		task = {
			cwd: "/project",
			abort: false,
			providerRef: { deref: () => provider },
			getTaskMode: vi.fn().mockResolvedValue("kb-researcher"),
			once: vi.fn(),
			off: vi.fn(),
		}
		callbacks = { askApproval: vi.fn().mockResolvedValue(true), pushToolResult: vi.fn(), handleError: vi.fn() }
	})

	it("requires an explicit authorized source and passes through approval", async () => {
		await new AimindRecallTool().execute(params, task, callbacks)
		expect(callbacks.askApproval).toHaveBeenCalledWith("tool", expect.stringContaining('"tool":"aimindRecall"'))
		expect(sources.runAimindRecall).toHaveBeenCalledOnce()
		expect(callbacks.pushToolResult).toHaveBeenCalledWith(expect.stringContaining('"results"'))
	})

	it("does not launch on denied approval, wrong mode or revoked authorization", async () => {
		callbacks.askApproval.mockResolvedValueOnce(false)
		await new AimindRecallTool().execute(params, task, callbacks)
		expect(sources.runAimindRecall).not.toHaveBeenCalled()
		task.getTaskMode.mockResolvedValueOnce("code")
		await new AimindRecallTool().execute(params, task, callbacks)
		expect(sources.runAimindRecall).not.toHaveBeenCalled()
		callbacks.askApproval.mockImplementationOnce(async () => {
			vi.mocked(sources.listAimindSources).mockReturnValue([])
			return true
		})
		await new AimindRecallTool().execute(params, task, callbacks)
		expect(sources.runAimindRecall).not.toHaveBeenCalled()
	})

	it("does not launch when the mode has not explicitly enabled the tool", async () => {
		vi.mocked(modes.getExecutionModeConfig).mockReturnValue({ nativeToolNames: [] } as any)
		await new AimindRecallTool().execute(params, task, callbacks)
		expect(callbacks.askApproval).not.toHaveBeenCalled()
		expect(sources.runAimindRecall).not.toHaveBeenCalled()
	})

	it("does not launch if automatic approval is disabled while waiting", async () => {
		callbacks.askApproval.mockImplementationOnce(async () => {
			task.providerRef
				.deref()
				.getState.mockResolvedValue({ customModes: [], disabledTools: [], autoApprovalTierEnabled: false })
			return true
		})
		await new AimindRecallTool().execute(params, task, callbacks)
		expect(sources.runAimindRecall).not.toHaveBeenCalled()
	})

	it("does not guess when more than one source is authorized", async () => {
		vi.mocked(sources.listAimindSources).mockReturnValue([source, { ...source, id: "other" }])
		await new AimindRecallTool().execute({ ...params, source_id: null }, task, callbacks)
		expect(callbacks.askApproval).not.toHaveBeenCalled()
		expect(sources.runAimindRecall).not.toHaveBeenCalled()
	})

	it("aborts an in-flight query when the task is stopped", async () => {
		let onAbort!: () => void
		task.once.mockImplementation((_event: string, listener: () => void) => {
			onAbort = listener
		})
		vi.mocked(sources.runAimindRecall).mockImplementation(
			async (_source, _query, _runner, _guard, signal) =>
				new Promise((_resolve, reject) =>
					signal?.addEventListener("abort", () => reject(new Error("aborted"))),
				),
		)
		const pending = new AimindRecallTool().execute(params, task, callbacks)
		await vi.waitFor(() => expect(sources.runAimindRecall).toHaveBeenCalledOnce())
		task.abort = true
		onAbort()
		await pending
		expect(task.off).toHaveBeenCalled()
		expect(callbacks.pushToolResult).not.toHaveBeenCalled()
	})
})
