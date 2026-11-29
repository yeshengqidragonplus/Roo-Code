import { createHash } from "crypto"
import fs from "fs/promises"
import { createReadStream } from "fs"
import path from "path"
import { execFile } from "child_process"
import { promisify } from "util"

import type { Memento } from "vscode"
import { t } from "../../i18n"

const key = "qcode.trustedAimindSources.v1"
const execFileAsync = promisify(execFile)
const recallQueues = new Map<string, Promise<void>>()

export interface AimindSource {
	id: string
	projectPath: string
	kbPath: string
	executablePath: string
	executableSha256: string
	modeSlug: string
}

export interface AimindQuery {
	collection?: string | null
	tag?: string | null
	keyword?: string | null
	limit?: number | null
}

type AimindRunner = (
	file: string,
	args: string[],
	options: {
		cwd: string
		env: NodeJS.ProcessEnv
		timeout: number
		maxBuffer: number
		windowsHide: boolean
		shell: false
		encoding: "utf8"
		signal?: AbortSignal
	},
) => Promise<{ stdout: string }>
const defaultRunner: AimindRunner = (file, args, options) => execFileAsync(file, args, options)

async function executableHash(file: string): Promise<string> {
	const stat = await fs.stat(file)
	if (!stat.isFile() || stat.size > 128 * 1024 * 1024) throw new Error(t("tools:aimind.badExecutable"))
	if (process.platform === "win32" && !file.toLowerCase().endsWith(".exe"))
		throw new Error(t("tools:aimind.windowsExe"))
	if (process.platform !== "win32") await fs.access(file, fs.constants.X_OK)
	const hash = createHash("sha256")
	let bytes = 0
	const stream = createReadStream(file)
	try {
		for await (const chunk of stream) {
			bytes += chunk.length
			if (bytes > 128 * 1024 * 1024) throw new Error(t("tools:aimind.badExecutable"))
			hash.update(chunk)
		}
	} finally {
		stream.destroy()
	}
	return hash.digest("hex")
}

export async function prepareAimindSource(
	project: string,
	input: { id: string; kbPath: string; executablePath: string; modeSlug: string },
): Promise<AimindSource> {
	if (!/^[a-z0-9][a-z0-9_-]{0,63}$/i.test(input.id) || !/^[a-z0-9][a-z0-9_-]{0,63}$/i.test(input.modeSlug))
		throw new Error(t("tools:aimind.badId"))
	if (!path.isAbsolute(input.kbPath) || !path.isAbsolute(input.executablePath))
		throw new Error(t("tools:aimind.absolutePath"))
	const [projectPath, kbPath, executablePath] = await Promise.all([
		fs.realpath(project),
		fs.realpath(input.kbPath),
		fs.realpath(input.executablePath),
	])
	if (!(await fs.stat(kbPath)).isDirectory()) throw new Error(t("tools:aimind.badKb"))
	return {
		id: input.id,
		projectPath,
		kbPath,
		executablePath,
		executableSha256: await executableHash(executablePath),
		modeSlug: input.modeSlug,
	}
}

export function listAimindSources(storage: Memento, project: string): AimindSource[] {
	const entries = storage.get<unknown>(key)
	if (!Array.isArray(entries)) return []
	return entries.filter(
		(entry): entry is AimindSource =>
			!!entry &&
			typeof entry === "object" &&
			typeof entry.id === "string" &&
			typeof entry.projectPath === "string" &&
			path.resolve(entry.projectPath) === path.resolve(project) &&
			typeof entry.kbPath === "string" &&
			typeof entry.executablePath === "string" &&
			typeof entry.executableSha256 === "string" &&
			typeof entry.modeSlug === "string",
	)
}

export async function saveAimindSource(storage: Memento, source: AimindSource): Promise<void> {
	const existing = storage.get<unknown>(key)
	const entries = Array.isArray(existing) ? existing : []
	await storage.update(key, [
		...entries.filter((entry) => !(entry?.projectPath === source.projectPath && entry?.id === source.id)),
		source,
	])
}

/** An approval only applies if the project and executable still match after confirmation. */
export async function authorizeAimindSource(
	storage: Memento,
	project: string,
	input: { id: string; kbPath: string; executablePath: string; modeSlug: string },
	confirm: (source: AimindSource) => Promise<boolean>,
	currentProject: () => Promise<string>,
): Promise<AimindSource | undefined> {
	const source = await prepareAimindSource(project, input)
	if (!(await confirm(source))) return undefined
	const latest = await prepareAimindSource(source.projectPath, source)
	if (
		JSON.stringify(source) !== JSON.stringify(latest) ||
		(await fs.realpath(await currentProject())) !== source.projectPath
	) {
		throw new Error(t("tools:aimind.changedDuringAuthorization"))
	}
	await saveAimindSource(storage, source)
	return source
}

export async function removeAimindSource(storage: Memento, project: string, id: string): Promise<void> {
	const entries = storage.get<unknown>(key)
	if (!Array.isArray(entries)) return
	await storage.update(
		key,
		entries.filter((entry) => !(entry?.projectPath === project && entry?.id === id)),
	)
}

/** Runs only an explicit recall with separate argv, never through a shell. */
export async function runAimindRecall(
	source: AimindSource,
	query: AimindQuery,
	runner: AimindRunner = defaultRunner,
	beforeLaunch?: () => Promise<boolean>,
	signal?: AbortSignal,
): Promise<string> {
	const terms = [query.collection, query.tag, query.keyword]
	if (!terms.some((term) => typeof term === "string" && term.trim())) throw new Error(t("tools:aimind.missingQuery"))
	if (
		terms.some(
			(term) =>
				term != null && (typeof term !== "string" || !term.trim() || term.length > 500 || term.includes("\0")),
		)
	)
		throw new Error(t("tools:aimind.invalidQuery"))
	const limit = query.limit ?? 10
	if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error(t("tools:aimind.invalidLimit"))
	const args = ["--kb", source.kbPath, "recall"]
	// Bind values to options so a value beginning with '-' cannot become a new flag.
	if (query.collection) args.push(`--collection=${query.collection}`)
	if (query.tag) args.push(`--tag=${query.tag}`)
	if (query.keyword) args.push(`--keyword=${query.keyword}`)
	args.push("--k", String(limit), "--json")
	const env: NodeJS.ProcessEnv = {
		PATH: process.env.PATH,
		HOME: process.env.HOME,
		USERPROFILE: process.env.USERPROFILE,
		SystemRoot: process.env.SystemRoot,
		TEMP: process.env.TEMP,
		TMP: process.env.TMP,
		LANG: process.env.LANG,
		PYTHONUTF8: "1",
	}
	// recall updates hotness with a read/modify/write cycle. Serialize calls made
	// by this extension host so its own parallel tasks do not clobber each other.
	const previous = recallQueues.get(source.kbPath) ?? Promise.resolve()
	const operation = previous.then(async () => {
		if (
			(await fs.realpath(source.kbPath)) !== source.kbPath ||
			(await fs.realpath(source.executablePath)) !== source.executablePath ||
			(await executableHash(source.executablePath)) !== source.executableSha256
		)
			throw new Error(t("tools:aimind.changedSource"))
		if (beforeLaunch && !(await beforeLaunch())) throw new Error(t("tools:aimind.revoked"))
		if (signal?.aborted) throw new Error(t("tools:aimind.revoked"))
		const { stdout } = await runner(source.executablePath, args, {
			cwd: source.projectPath,
			env,
			timeout: 30_000,
			maxBuffer: 2 * 1024 * 1024,
			windowsHide: true,
			shell: false,
			encoding: "utf8",
			signal,
		})
		const parsed: unknown = JSON.parse(stdout)
		if (
			!parsed ||
			typeof parsed !== "object" ||
			Array.isArray(parsed) ||
			!Array.isArray((parsed as Record<string, unknown>).results)
		)
			throw new Error(t("tools:aimind.invalidResult"))
		return stdout
	})
	const tail = operation.then(
		() => undefined,
		() => undefined,
	)
	recallQueues.set(source.kbPath, tail)
	try {
		return await operation
	} finally {
		if (recallQueues.get(source.kbPath) === tail) recallQueues.delete(source.kbPath)
	}
}
