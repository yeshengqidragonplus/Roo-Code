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
	if (snapshot.autoApprovalBlockedReason) return { allowed: false, reason: snapshot.autoApprovalBlockedReason }
	return { allowed: true, reason: "第四档：本地文本检查未发现 rm 或 Git 强推；这不是系统隔离。" }
}
