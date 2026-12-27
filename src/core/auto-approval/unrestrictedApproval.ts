import { looksLikeForcePush } from "./index"
import type { CommandReviewSnapshot } from "./reviewer"

function risk(text: string): string | undefined {
	if (/(?:^|[\s;&|(){}'"\x60/\\])rm(?:\.exe)?(?=$|[\s;&|(){}'"\x60])/i.test(text)) return "rm"
	if (looksLikeForcePush(text) || looksLikeForcePush(text.replace(/[\[\]{},"']/g, " "))) return "Git 强制推送"
	return undefined
}

// Cache only static text findings, never approval, path identity or user choices.
const findings = new Map<string, string | undefined>()

/** Best-effort text inspection only. This is not an OS security boundary. */
export function assessUnrestrictedCommand(snapshot: CommandReviewSnapshot | undefined): {
	allowed: boolean
	reason: string
} {
	if (!snapshot) return { allowed: false, reason: "无法读取命令或工作目录，请人工检查。" }

	const problems: string[] = []
	const commandRisk = risk(snapshot.command + "\n" + (snapshot.inlineSource ?? ""))
	if (commandRisk) problems.push(`命令包含 ${commandRisk}，等待人工审批。`)
	for (const script of snapshot.scripts ?? []) {
		const key = script.sha256
		const cacheable = /^[a-f0-9]{64}$/.test(key)
		const finding = cacheable && findings.has(key) ? findings.get(key) : risk(script.source)
		if (cacheable && !findings.has(key)) {
			if (findings.size >= 256) findings.delete(findings.keys().next().value!)
			findings.set(key, finding)
		}
		if (finding) problems.push(`脚本 ${script.scriptInputPath} 包含 ${finding}，等待人工审批。`)
	}
	if (snapshot.autoApprovalBlockedReason) problems.push(snapshot.autoApprovalBlockedReason)
	if (problems.length) return { allowed: false, reason: problems.join("\n") }
	return {
		allowed: true,
		reason: `第四档：已检查命令及 ${snapshot.scripts?.length ?? 0} 个脚本，未发现 rm 或 Git 强推；这不是系统隔离。`,
	}
}
