import { looksLikeForcePush } from "./index"
import type { CommandReviewSnapshot } from "./reviewer"

/** Best-effort text inspection only. This is not an OS security boundary. */
export function assessUnrestrictedCommand(snapshot: CommandReviewSnapshot | undefined): {
	allowed: boolean
	reason: string
} {
	if (!snapshot) return { allowed: false, reason: "无法读取命令或工作目录，请人工检查。" }
	const text = [snapshot.command, snapshot.inlineSource ?? "", ...(snapshot.scripts ?? []).map((s) => s.source)].join(
		"\n",
	)
	// Covers the literal command, including absolute paths and rm.exe. This is
	// intentionally conservative: quoted examples may also require approval.
	const rm = /(?:^|[\s;&|()'"`/\\])rm(?:\.exe)?(?=$|[\s;&|()'"`])/i
	if (rm.test(text)) return { allowed: false, reason: "命令或脚本包含 rm，等待人工审批。" }
	// A common script form is subprocess.run(["git", "push", "--force"]).
	// Normalizing punctuation catches this literal form as well as shell text.
	if (looksLikeForcePush(text) || looksLikeForcePush(text.replace(/[\[\]{},"']/g, " ")))
		return { allowed: false, reason: "命令或脚本包含 Git 强制推送，等待人工审批。" }
	if (snapshot.autoApprovalBlockedReason) {
		// Unlike the scoring tier, high trust permits a complex inline shell
		// expression when syntax is the only capture issue and it has no obvious
		// script operand. This is deliberately best-effort, not proof that the
		// command cannot load a script dynamically.
		const onlySyntax =
			snapshot.autoApprovalBlockedReason === "命令包含无法可靠解析的 shell 展开、嵌套引号或语法。 必须人工检查。"
		const possibleScript =
			/\.(?:pyw?|js|mjs|cjs|ts|sh|ps1|bat|cmd|rb|pl|php|lua|vbs|vbe|wsf)\b|\b(?:python(?:\d+(?:\.\d+)?)?|py|node|bash|sh|ruby|perl|php|lua|deno|bun)\b|-(?:file|encodedcommand)\b/i.test(
				snapshot.command,
			)
		if (!onlySyntax || possibleScript) return { allowed: false, reason: snapshot.autoApprovalBlockedReason }
	}
	return { allowed: true, reason: "未在命令和已读取的脚本中发现 rm 或 Git 强推；文本检查并非系统隔离。" }
}
