import crypto from "crypto"
import fs from "fs/promises"
import path from "path"

import { parsePowerShellCommands } from "./powerShellCommands"
import type { CommandReviewSnapshot } from "./reviewer"

const scriptExtension = /\.(?:pyw?|js|mjs|cjs|ts|sh|ps1|bat|cmd|rb|pl|php|lua|vbs|vbe|wsf)$/i

const interpreter =
	/^(?:python(?:\d+(?:\.\d+)?)?|py|node|bash|sh|pwsh|powershell|cmd|ruby|perl|php|lua|deno|bun)(?:\.exe)?$/i

// Preserve Windows path separators and quoted spaces; separate shell operators
// before looking for an interpreter's positional operand.
function shellWords(command: string): string[][] {
	const rows: string[][] = [[]]
	for (const match of command.matchAll(/"([^"]*)"|'([^']*)'|([;&|(){}<>\r\n])|([^\s;&|(){}<>"']+)|(["'])/g)) {
		if (match[5]) throw new Error("quote")
		if (match[3]) rows.push([])
		else rows[rows.length - 1].push(match[1] ?? match[2] ?? match[4])
	}
	return rows.filter((row) => row.length)
}

async function explicitScripts(command: string) {
	const wrapper =
		/^\s*(?:powershell|pwsh)(?:\.exe)?\s+(?:(?:-NoProfile|-NoLogo|-NonInteractive|-ExecutionPolicy\s+\w+)\s+)*(?:-Command|-c)\s+(["'])([\s\S]*)\1\s*$/i.exec(
			command,
		)
	const source = wrapper ? wrapper[2].replace(/\\"/g, '"') : command
	const useAst = wrapper || /\b(?:Start-Job|Start-ThreadJob|ForEach-Object|Start-Process)\b/i.test(command)
	const rows = useAst && process.platform !== "linux" ? await parsePowerShellCommands(source) : shellWords(source)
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
	} catch {
		return block("无法静态解析脚本调用或 PowerShell 语法，请人工检查。")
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
		} catch {
			return `无法读取脚本 ${name}，请人工审批。`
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
