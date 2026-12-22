import type { ModeConfig } from "@roo-code/types"

export function switchTargets(source: ModeConfig | undefined, modes: readonly ModeConfig[]): ModeConfig[] {
	if (!source?.switchModeSlugs?.length || source.workgroup || source.kind === "workflow") return []
	const selected = new Set(source.switchModeSlugs)
	return modes.filter(
		(target) =>
			selected.has(target.slug) &&
			target.slug !== source.slug &&
			!target.hidden &&
			!target.workgroup &&
			target.kind !== "workflow",
	)
}
