import crypto from "crypto"
import fs from "fs/promises"
import path from "path"

import type { CommandReviewSnapshot } from "./reviewer"

const scriptExtension = /\.(?:pyw?|js|mjs|cjs|ts|sh|ps1|bat|cmd|rb|pl|php|lua|vbs|vbe|wsf)$/i

/** Best-effort extraction of explicit interpreter operands, not a shell parser. */
function explicitScripts(command: string): string[] {
	const scripts: string[] = []
	// Nested PowerShell examples often use escaped quotes. This normalization is
	// only for best-effort discovery; the original text is always checked too.
	command = command.replace(/\\(["'])/g, "$1")
	const interpreter =
		/\b(?:python(?:\d+(?:\.\d+)?)?|py|node|bash|sh|pwsh|powershell|cmd|ruby|perl|php|lua|deno|bun)(?:\.exe)?\b/gi
	for (const match of command.matchAll(interpreter)) {
		let rest = command.slice((match.index ?? 0) + match[0].length)
		for (;;) {
			const tokenMatch = /^\s+(?:"([^"]*)"|'([^']*)'|([^\s;&|()]+))/.exec(rest)
			if (!tokenMatch) break
			const token = tokenMatch[1] ?? tokenMatch[2] ?? tokenMatch[3]
			rest = rest.slice(tokenMatch[0].length)
			const option = token.toLowerCase()
			if (/^cmd(?:\.exe)?$/i.test(match[0]) && (option === "/c" || option === "/k")) continue
			if (
				["-c", "-e", "-command", "-m", "-encodedcommand", "-enc", "--version", "-v", "--help", "-h"].includes(
					option,
				)
			)
				break
			if (option.startsWith("-")) continue
			// cmd /c also accepts internal shell commands; capture only a literal
			// script filename and let the outer scan find nested interpreters.
			if (!/^cmd(?:\.exe)?$/i.test(match[0]) || scriptExtension.test(token)) scripts.push(token)
			break
		}
	}
	// Direct script execution, e.g. ./tools/build.sh or tools\\build.ps1.
	const direct = /(?:^|[;&|\r\n])\s*(?:"([^"]+)"|'([^']+)'|([^\s;&|()]+))/g
	for (const match of command.matchAll(direct)) {
		const candidate = match[1] ?? match[2] ?? match[3]
		if (scriptExtension.test(candidate)) scripts.push(candidate)
	}
	return [...new Set(scripts)]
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
	const scripts = explicitScripts(command)
	const block = (reason: string) => {
		snapshot.autoApprovalBlockedReason = reason
		return snapshot
	}
	if (scripts.length > 8) return block("明确引用的脚本超过 8 个，无法完整检查，请人工审批。")
	let scriptCwd = cwdRealPath
	const directoryChanges = [...command.matchAll(/(?:^|[;&|\r\n])\s*(?:cd|pushd|popd|set-location)\b/gi)]
	if (scripts.length && directoryChanges.length) {
		// Resolve the common, unambiguous `cd dir && python file.py` form.
		// Other directory transitions require manual confirmation.
		const simple = /^\s*cd\s+(?:"([^"]+)"|'([^']+)'|([^\s;&|]+))\s*&&/i.exec(command)
		if (!simple || directoryChanges.length !== 1 || /[$%`*?]/.test(simple[1] ?? simple[2] ?? simple[3]))
			return block("命令切换了工作目录，无法确认脚本路径，请人工审批。")
		scriptCwd = path.resolve(cwdRealPath, simple[1] ?? simple[2] ?? simple[3])
	}
	let total = 0
	for (const name of scripts) {
		if (/[$%`*?]/.test(name)) return block(`无法确认脚本路径 ${name}，请人工审批。`)
		try {
			const scriptInputPath = path.resolve(scriptCwd, name)
			const scriptPath = await fs.realpath(scriptInputPath)
			const stat = await fs.stat(scriptPath)
			if (!stat.isFile() || stat.size > 256 * 1024)
				return block(`脚本 ${name} 不是文件或超过 256 KiB，请人工审批。`)
			const bytes = await fs.readFile(scriptPath)
			total += bytes.length
			if (bytes.length > 256 * 1024 || total > 512 * 1024) return block("脚本内容超过检查大小限制，请人工审批。")
			const source = bytes.toString("utf8")
			if (source.includes("\0") || !Buffer.from(source, "utf8").equals(bytes))
				return block(`脚本 ${name} 不是有效的 UTF-8 文本，请人工审批。`)
			snapshot.scripts!.push({
				scriptPath,
				scriptInputPath,
				source,
				sha256: crypto.createHash("sha256").update(bytes).digest("hex"),
			})
		} catch {
			return block(`无法读取脚本 ${name}，请人工审批。`)
		}
	}
	return snapshot
}
