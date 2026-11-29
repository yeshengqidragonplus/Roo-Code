import os from "os"
import path from "path"
import fs from "fs/promises"
import type { Memento } from "vscode"

import {
	authorizeAimindSource,
	listAimindSources,
	prepareAimindSource,
	removeAimindSource,
	runAimindRecall,
	saveAimindSource,
} from "../aimindSources"

describe("authorized AIMind knowledge sources", () => {
	let root: string
	let project: string
	let kb: string
	let exe: string
	let state: Map<string, unknown>
	let storage: Memento

	beforeEach(async () => {
		root = await fs.mkdtemp(path.join(os.tmpdir(), "qcode-aimind-test-"))
		project = path.join(root, "project")
		kb = path.join(root, "kb")
		exe = path.join(root, process.platform === "win32" ? "aimind.exe" : "aimind")
		await fs.mkdir(project)
		await fs.mkdir(kb)
		await fs.writeFile(exe, "trusted test executable", { mode: 0o700 })
		state = new Map()
		storage = {
			get: (key: string) => state.get(key),
			update: async (key: string, value: unknown) => {
				state.set(key, value)
			},
			keys: () => [...state.keys()],
		} as Memento
	})

	afterEach(async () => {
		await fs.unlink(exe)
		await fs.rmdir(kb)
		await fs.rmdir(project)
		await fs.rmdir(root)
	})

	it("binds explicit trust to the project, mode, real paths and executable hash", async () => {
		const source = await prepareAimindSource(project, {
			id: "library",
			kbPath: kb,
			executablePath: exe,
			modeSlug: "kb-researcher",
		})
		await saveAimindSource(storage, source)
		expect(listAimindSources(storage, source.projectPath)).toEqual([source])
		expect(listAimindSources(storage, root)).toEqual([])
		await removeAimindSource(storage, source.projectPath, source.id)
		expect(listAimindSources(storage, source.projectPath)).toEqual([])
	})

	it("does not save without confirmation or when the binary changes during confirmation", async () => {
		const input = { id: "library", kbPath: kb, executablePath: exe, modeSlug: "kb-researcher" }
		expect(
			await authorizeAimindSource(
				storage,
				project,
				input,
				async () => false,
				async () => project,
			),
		).toBeUndefined()
		expect(listAimindSources(storage, await fs.realpath(project))).toEqual([])
		await expect(
			authorizeAimindSource(
				storage,
				project,
				input,
				async () => {
					await fs.writeFile(exe, "changed")
					return true
				},
				async () => project,
			),
		).rejects.toThrow()
		expect(listAimindSources(storage, await fs.realpath(project))).toEqual([])
	})

	it("does not save an approval if the active project changes", async () => {
		const input = { id: "library", kbPath: kb, executablePath: exe, modeSlug: "kb-researcher" }
		await expect(
			authorizeAimindSource(
				storage,
				project,
				input,
				async () => true,
				async () => kb,
			),
		).rejects.toThrow()
		expect(listAimindSources(storage, await fs.realpath(project))).toEqual([])
	})

	it("constructs only recall arguments without invoking a shell or passing credentials", async () => {
		const source = await prepareAimindSource(project, {
			id: "library",
			kbPath: kb,
			executablePath: exe,
			modeSlug: "kb-researcher",
		})
		const runner = vi.fn().mockResolvedValue({ stdout: '{"results":[]}' })
		expect(await runAimindRecall(source, { tag: "--scan", keyword: "a;echo injected", limit: 3 }, runner)).toBe(
			'{"results":[]}',
		)
		const [file, args, options] = runner.mock.calls[0]
		expect(file).toBe(source.executablePath)
		expect(args).toEqual([
			"--kb",
			source.kbPath,
			"recall",
			"--tag=--scan",
			"--keyword=a;echo injected",
			"--k",
			"3",
			"--json",
		])
		expect(options.shell).toBe(false)
		expect(options.env).not.toHaveProperty("OPENAI_API_KEY")
	})

	it("fails closed on changed binaries, invalid parameters and invalid JSON", async () => {
		const source = await prepareAimindSource(project, {
			id: "library",
			kbPath: kb,
			executablePath: exe,
			modeSlug: "kb-researcher",
		})
		const runner = vi.fn().mockResolvedValue({ stdout: "not json" })
		await expect(runAimindRecall(source, {}, runner)).rejects.toThrow()
		await expect(runAimindRecall(source, { tag: "test", limit: 101 }, runner)).rejects.toThrow()
		await expect(runAimindRecall(source, { tag: "test" }, runner)).rejects.toThrow()
		await fs.writeFile(exe, "changed")
		await expect(runAimindRecall(source, { tag: "test" }, runner)).rejects.toThrow()
		expect(runner).toHaveBeenCalledTimes(1)
	})

	it("serializes same-KB recalls and checks revocation after waiting", async () => {
		const source = await prepareAimindSource(project, {
			id: "library",
			kbPath: kb,
			executablePath: exe,
			modeSlug: "kb-researcher",
		})
		let finish!: (result: { stdout: string }) => void
		const runner = vi
			.fn()
			.mockImplementationOnce(
				() =>
					new Promise((resolve) => {
						finish = resolve
					}),
			)
			.mockResolvedValue({ stdout: '{"results":[]}' })
		const first = runAimindRecall(source, { tag: "one" }, runner)
		await vi.waitFor(() => expect(runner).toHaveBeenCalledTimes(1))
		const second = runAimindRecall(source, { tag: "two" }, runner, async () => false)
		await new Promise((resolve) => setTimeout(resolve, 10))
		expect(runner).toHaveBeenCalledTimes(1)
		finish({ stdout: '{"results":[]}' })
		await first
		await expect(second).rejects.toThrow()
		expect(runner).toHaveBeenCalledTimes(1)
	})
})
