import crypto from "crypto"
import fs from "fs/promises"
import path from "path"

import { parsePowerShellCommands } from "./powerShellCommands"
import type { CommandReviewSnapshot } from "./reviewer"

const scriptExtension = /\.(?:pyw?|js|mjs|cjs|ts|sh|ps1|bat|cmd|rb|pl|php|lua|vbs|vbe|wsf)$/i

const interpreter =
	/^(?:python(?:\d+(?:\.\d+)?)?|py|node|bash|sh|pwsh|powershell|cmd|ruby|perl|php|lua|deno|bun)(?:\.exe)?$/i

// Split only outside quoted arguments. Keep CMD's @ prefix separate from
// interpreter names and never parse a quoted PowerShell pipeline as outer CMD.
function shellWords(command: string): string[][] {
	const rows: string[][] = [[]]
	// Pair backslashes before a quote: an even run closes a Windows path;
	// an odd run escapes the quote in an inline PowerShell expression.
	for (const match of command.matchAll(
		/"((?:\\[\s\S]|[^"\\])*)"|'([^']*)'|([;&|(){}<>\r\n])|([^\s;&|(){}<>"']+)|(["'])/g,
	)) {
		if (match[5]) throw new Error("quote")
		// A standalone descriptor immediately followed by a redirection is
		// not an argument. Still scan the rest of the pipeline normally.
		if (match[4] && /^[0-9]$/.test(match[4]) && /^[<>]/.test(command.slice(match.index! + 1))) continue
		if (match[3]) rows.push([])
		else rows[rows.length - 1].push(match[1]?.replace(/\\"/g, '"') ?? match[2] ?? match[4])
	}
	return rows
		.filter((row) => row.length)
		.map((row) => {
			const start = /^do$/i.test(row[0]) && row.length > 1 ? 1 : 0
			const words = row.slice(start)
			words[0] = words[0].replace(/^@/, "")
			return words
		})
}

async function powerShellRows(source: string) {
	if (process.platform === "linux") return shellWords(source)
	try {
		return await parsePowerShellCommands(source)
	} catch (error) {
		throw new Error((error as NodeJS.ErrnoException).code === "ENOENT" ? "noParser" : "powershell")
	}
}

async function commandRows(command: string) {
	const ps = /^(?:powershell|pwsh)(?:\.exe)?$/i
	const outer = shellWords(command)
	if (
		!outer.some((row) => row.some((word) => ps.test(path.win32.basename(word)))) &&
		/\b(?:Start-Job|Start-ThreadJob|ForEach-Object|Start-Process)\b/i.test(command)
	) {
		return powerShellRows(command)
	}
	const rows: string[][] = []
	let launches = 0
	for (const row of outer) {
		const exe = row.findIndex((word) => ps.test(path.win32.basename(word)))
		const flag = row.findIndex((word, i) => i > exe && /^-(?:c|command)$/i.test(word))
		if (exe < 0 || flag < 0) {
			rows.push(row)
			continue
		}
		// Do not guess where an unquoted body ends or discard ambiguous operands.
		if (++launches > 4 || flag !== row.length - 2 || !row[flag + 1]) throw new Error("nested")
		for (let i = exe + 1; i < flag; i++) {
			if (/^-(?:NoProfile|NoLogo|NonInteractive)$/i.test(row[i])) continue
			if (/^-ExecutionPolicy$/i.test(row[i]) && i + 1 < flag && /^\w+$/.test(row[i + 1])) {
				i++
				continue
			}
			throw new Error("nested")
		}
		if (exe > 0) rows.push(row.slice(0, exe))
		rows.push(...(await powerShellRows(row[flag + 1])))
	}
	return rows
}

const parseReasons: Record<string, string> = {
	quote: "外层命令的引号未闭合",
	noParser: "未找到本机 PowerShell 解析器",
	powershell: "PowerShell 子命令语法解析失败或超时",
	nested: "嵌套命令参数不明确或嵌套过多",
	dynamic: "存在动态命令名",
	indirect: "无法确定 Start-Process 的可执行文件或脚本参数",
	encoded: "无法检查编码命令",
}

async function explicitScripts(command: string) {
	const rows = await commandRows(command)
	const scripts = new Set<string>()
	let changesDirectory = false
	for (const row of rows) {
		if (row[0] === "$dynamic") throw new Error("dynamic")
		if (/^(?:cd|pushd|popd|set-location|push-location|pop-location|chdir|sl)$/i.test(row[0]))
			changesDirectory = true
		if (/^(?:start-process|saps)$/i.test(row[0])) {
			// Only a literal executable and a single literal operand. PowerShell
			// joins complex ArgumentList values before launching the process.
			const args = row
				.slice(1)
				.filter((word) => !/^-(?:FilePath|ArgumentList|Wait|PassThru|NoNewWindow)$/i.test(word))
			if (
				args.length !== 2 ||
				args.some((word) => /[\s$`%*?]/.test(word) || word.startsWith("-")) ||
				!interpreter.test(path.win32.basename(args[0])) ||
				!scriptExtension.test(args[1])
			)
				throw new Error("indirect")
			scripts.add(args[1])
			continue
		}
		if (scriptExtension.test(row[0])) scripts.add(row[0])
		for (let i = 0; i < row.length; i++) {
			const exe = path.win32.basename(row[i])
			if (!interpreter.test(exe)) continue
			const cmd = /^cmd(?:\.exe)?$/i.test(exe)
			for (let j = i + 1; j < row.length; j++) {
				const token = row[j]
				const option = token.toLowerCase()
				if (option === "-executionpolicy" && /^(powershell|pwsh)/i.test(exe)) {
					j++
					continue
				}
				if (cmd && (option === "/c" || option === "/k")) continue
				if (["-enc", "-encodedcommand"].includes(option)) throw new Error("encoded")
				if (["-c", "-command", "-e"].includes(option)) {
					if (/^(?:ba)?sh$|^(?:powershell|pwsh)(?:\.exe)?$/i.test(exe)) throw new Error("nested")
					break
				}
				if (["-m", "--version", "-v", "--help", "-h"].includes(option)) break
				if (option.startsWith("-") || (option === "run" && /^(deno|bun)/i.test(exe))) continue
				if (!cmd || scriptExtension.test(token)) scripts.add(token)
				else if (/\s/.test(token)) throw new Error("nested")
				break
			}
		}
	}
	return { scripts: [...scripts], changesDirectory }
}

/** Capture only obvious scripts for the high-trust tier; does not run a shell. */
export async function prepareUnrestrictedEvidence(
	command: string,
	cwd: string,
): Promise<CommandReviewSnapshot | undefined> {
	if (!command.trim() || command.includes("\0") || Buffer.byteLength(command, "utf8") > 256 * 1024) return undefined
	let cwdRealPath: string
	try {
		cwdRealPath = await fs.realpath(cwd)
	} catch {
		return undefined
	}
	const snapshot: CommandReviewSnapshot = { command, cwd, cwdRealPath, scripts: [] }

	const block = (reason: string) => {
		snapshot.autoApprovalBlockedReason = reason
		return snapshot
	}
	let parsed
	try {
		parsed = await explicitScripts(command)
	} catch (error) {
		const reason = error instanceof Error ? parseReasons[error.message] : undefined
		return block(`命令解析：${reason ?? "无法识别脚本调用"}，请人工检查。`)
	}
	const { scripts, changesDirectory } = parsed
	if (scripts.length > 64) return block("引用的脚本超过 64 个，请拆分任务或人工审批。")
	let scriptCwd = cwdRealPath
	if (scripts.length && changesDirectory) {
		const simple = /^\s*cd\s+(?:"([^"]+)"|'([^']+)'|([^\s;&|]+))\s*&&/i.exec(command)
		if (
			!simple ||
			/\b(?:cd|pushd|popd|set-location|push-location|pop-location|chdir|sl)\b/i.test(
				command.slice(simple[0].length),
			) ||
			/[$%\x60*?]/.test(simple[1] ?? simple[2] ?? simple[3])
		)
			return block("命令切换了工作目录，无法确认脚本路径，请人工审批。")
		scriptCwd = path.resolve(cwdRealPath, simple[1] ?? simple[2] ?? simple[3])
	}
	const capture = async (name: string) => {
		if (!name || /[$%`*?]/.test(name)) return `无法确认脚本路径 ${name}，请人工审批。`
		try {
			const scriptInputPath = path.resolve(scriptCwd, name)
			const scriptPath = await fs.realpath(scriptInputPath)
			const stat = await fs.stat(scriptPath)
			if (!stat.isFile() || stat.size > 256 * 1024) return `脚本 ${name} 不是文件或超过 256 KiB，请人工审批。`
			const bytes = await fs.readFile(scriptPath)
			if (bytes.length > 256 * 1024) return `脚本 ${name} 超过 256 KiB，请人工审批。`
			const source = bytes.toString("utf8")
			if (source.includes("\0") || !Buffer.from(source, "utf8").equals(bytes))
				return `脚本 ${name} 不是有效的 UTF-8 文本，请人工审批。`
			return {
				scriptPath,
				scriptInputPath,
				source,
				sha256: crypto.createHash("sha256").update(bytes).digest("hex"),
			}
		} catch (error) {
			const code = (error as NodeJS.ErrnoException).code
			const reason =
				code === "ENOENT" ? "文件不存在" : code === "EACCES" || code === "EPERM" ? "没有读取权限" : "读取失败"
			return `无法读取脚本 ${name}：${reason}（${code ?? "未知错误"}，工作目录：${scriptCwd}），请人工审批。`
		}
	}

	// Bound concurrent disk reads. Preserve input order and explain all failed captures.
	const errors: string[] = []
	for (let i = 0; i < scripts.length; i += 4) {
		for (const result of await Promise.all(scripts.slice(i, i + 4).map(capture))) {
			if (typeof result === "string") errors.push(result)
			else snapshot.scripts!.push(result)
		}
	}
	return errors.length ? block(errors.join("\n")) : snapshot
}
