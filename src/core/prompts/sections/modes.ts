import * as vscode from "vscode"

import type { ModeConfig } from "@roo-code/types"

import { getAllModesWithPrompts, getModeBySlug } from "../../../shared/modes"
import { switchTargets } from "../../../shared/modeSwitching"
import { ensureSettingsDirectoryExists } from "../../../utils/globalContext"

export async function getModesSection(
	context: vscode.ExtensionContext,
	runtimeModeSlug?: string,
	customModes?: ModeConfig[],
): Promise<string> {
	// Make sure path gets created
	await ensureSettingsDirectoryExists(context)

	// Get all modes with their overrides from extension state
	const allModes = await getAllModesWithPrompts(context)
	const runtimeMode = runtimeModeSlug ? getModeBySlug(runtimeModeSlug, customModes) : undefined

	// A workgroup must expose only its own colleagues. The global mode registry
	// is intentionally shared by a project, but loading every specialist into a
	// lead's prompt defeats progressive capability expansion and misleads it into
	// attempting invalid delegations.
	if (runtimeMode?.workgroup) {
		const leadModeSlug = runtimeMode.workgroup.leadModeSlug
		const colleagueSlugs = new Set(runtimeMode.workgroup.colleagueSlugs)
		if (runtimeMode.workgroup.reviewerModeSlug) colleagueSlugs.delete(runtimeMode.workgroup.reviewerModeSlug)
		// The lead executes the workgroup itself; listing it as a colleague would
		// invite self-delegation. Hidden modes stay delegable via new_task but are
		// never advertised.
		const colleagues = allModes.filter(
			(mode) => colleagueSlugs.has(mode.slug) && mode.slug !== leadModeSlug && !mode.hidden,
		)
		// The lead is a replaceable placeholder: the workgroup binds whichever
		// Mode its leadModeSlug points at, so display that Mode's name.
		const leadMode = leadModeSlug ? allModes.find((m) => m.slug === leadModeSlug) : undefined
		const leadName = leadMode?.name ?? leadModeSlug ?? runtimeMode.name
		const instructions = runtimeMode.workgroup.instructions?.trim()

		return `====

WORKGROUP COLLEAGUES

You are working as ${leadName} in the "${runtimeMode.name}" workgroup.
Command approval is handled by the host. Never delegate approval to a colleague or present a review decision as the final task result. Continue the user's task after each approved command.
Delegate specialized work only with \`new_task\` and only to the colleagues below. Their professional tools, MCP servers and Skills are loaded only inside their delegated task; do not attempt to use or reproduce those tools yourself.
Before each execute_command tool call, output exactly one JSON object as the entire immediately preceding text message: {"command":"the exact command passed to the tool","items":[{"id":"command-1","safetyScore":2,"decision":"allow","reason":"specific explanation"}]}. Number each shell command command-1, command-2, etc. and each referenced script script-1, script-2, etc.; include every item exactly once. Scores are integers 0 (dangerous), 1 (uncertain or moderate risk), 2 (low risk). Use decision "wait" if unsafe or uncertain; never invent script contents. This self-assessment does not override approval rules. If you cannot assess a script or its dependencies, use "wait" and explain why. The JSON must appear before the tool call, not in a prior request.
${colleagues
	.map((mode: ModeConfig) => {
		const description = mode.whenToUse?.trim() || mode.description || mode.roleDefinition.split(".")[0]
		return `  * "${mode.name}" (${mode.slug}) - ${description.replace(/\n/g, "\n    ")}`
	})
	.join("\n")}${instructions ? `\n\nWORKGROUP RULES\n\n${instructions}` : ""}`
	}

	const targets = switchTargets(runtimeMode, allModes)
	if (!targets.length) return ""

	const modesContent = `====

MODES

- Only these destinations are available for switch_mode:
${targets
	.map((mode: ModeConfig) => {
		let description: string
		if (mode.whenToUse && mode.whenToUse.trim() !== "") {
			// Use whenToUse as the primary description, indenting subsequent lines for readability
			description = mode.whenToUse.replace(/\n/g, "\n    ")
		} else {
			// Fallback to the first sentence of roleDefinition if whenToUse is not available
			description = mode.roleDefinition.split(".")[0]
		}
		return `  * "${mode.name}" mode (${mode.slug}) - ${description}`
	})
	.join("\n")}`

	return modesContent
}
