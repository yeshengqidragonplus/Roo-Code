import fs from "fs/promises"

import { listAimindSources, runAimindRecall } from "../knowledge/aimindSources"
import { BaseTool, type ToolCallbacks } from "./BaseTool"
import type { Task } from "../task/Task"
import type { NativeToolArgs } from "../../shared/tools"
import { getExecutionModeConfig } from "../../shared/modes"
import { isToolAllowedForMode } from "./validateToolUse"
import { t } from "../../i18n"
import { RooCodeEventName } from "@roo-code/types"

export class AimindRecallTool extends BaseTool<"aimind_recall"> {
	readonly name = "aimind_recall" as const

	async execute(
		params: NativeToolArgs["aimind_recall"],
		task: Task,
		{ askApproval, pushToolResult }: ToolCallbacks,
	): Promise<void> {
		try {
			const provider = task.providerRef.deref()
			if (!provider || task.abort) throw new Error(t("tools:aimind.sessionUnavailable"))
			const project = await fs.realpath(task.cwd)
			const mode = await task.getTaskMode()
			const policyFingerprint = (state: Awaited<ReturnType<typeof provider.getState>>) =>
				JSON.stringify([
					state.autoApprovalMode,
					state.autoApprovalTier,
					state.autoApprovalTierEnabled,
					state.autoApprovalEnabled,
				])
			const originalPolicy = policyFingerprint(await provider.getState())
			const modePermitsTool = async () => {
				const state = await provider.getState()
				const execution = getExecutionModeConfig(mode, state.customModes)
				return (
					!!execution?.nativeToolNames?.includes("aimind_recall") &&
					!state.disabledTools?.includes("aimind_recall") &&
					isToolAllowedForMode("aimind_recall", mode, state.customModes ?? [])
				)
			}
			if (!(await modePermitsTool())) throw new Error(t("tools:aimind.modeDisabled"))
			const sources = listAimindSources(provider.context.globalState, project).filter(
				(source) => source.modeSlug === mode,
			)
			const source = params.source_id
				? sources.find((item) => item.id === params.source_id)
				: sources.length === 1
					? sources[0]
					: undefined
			if (!params.source_id && sources.length > 1)
				throw new Error(t("tools:aimind.multipleSources", { ids: sources.map((item) => item.id).join(", ") }))
			if (!source) throw new Error(t("tools:aimind.sourceMissing"))
			const approved = await askApproval(
				"tool",
				JSON.stringify({
					tool: "aimindRecall",
					path: source.kbPath,
					content: JSON.stringify({
						source: source.id,
						mode,
						project: source.projectPath,
						executable: source.executablePath,
						executableSha256: source.executableSha256,
						collection: params.collection,
						tag: params.tag,
						keyword: params.keyword,
						limit: params.limit,
					}),
				}),
			)
			if (!approved) return
			// Recheck the user-owned authorization immediately before launching.
			const stillAuthorized = async () => {
				const current = listAimindSources(provider.context.globalState, project).find(
					(item) => item.id === source.id && item.modeSlug === mode,
				)
				return (
					!task.abort &&
					!!current &&
					JSON.stringify(current) === JSON.stringify(source) &&
					(await task.getTaskMode()) === mode &&
					policyFingerprint(await provider.getState()) === originalPolicy &&
					(await modePermitsTool())
				)
			}
			if (!(await stillAuthorized())) throw new Error(t("tools:aimind.revoked"))
			const controller = new AbortController()
			const onAbort = () => controller.abort()
			task.once(RooCodeEventName.TaskAborted, onAbort)
			if (task.abort) controller.abort()
			let output: string
			try {
				output = await runAimindRecall(source, params, undefined, stillAuthorized, controller.signal)
			} finally {
				task.off(RooCodeEventName.TaskAborted, onAbort)
			}
			if (task.abort) return
			pushToolResult(`${t("tools:aimind.resultPrefix")}\n${output}`)
		} catch (error) {
			if (task.abort) return
			pushToolResult(
				t("tools:aimind.failure", {
					message: error instanceof Error ? error.message : t("tools:aimind.unknown"),
				}),
			)
		}
	}
}

export const aimindRecallTool = new AimindRecallTool()
