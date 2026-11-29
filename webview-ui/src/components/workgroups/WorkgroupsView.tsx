import { useEffect, useMemo, useRef, useState } from "react"

import { useTranslation } from "react-i18next"

import { ModeConfig } from "@roo-code/types"

import { useExtensionState } from "@src/context/ExtensionStateContext"
import {
	Button,
	Input,
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
	Textarea,
} from "@src/components/ui"
import { vscode } from "@src/utils/vscode"

type AimindSource = {
	id: string
	projectPath: string
	kbPath: string
	executablePath: string
	executableSha256: string
	modeSlug: string
}

const createSlug = (name: string, modes: ModeConfig[]) => {
	const base =
		name
			.toLowerCase()
			.replace(/[^a-z0-9-]+/g, "-")
			.replace(/^-+|-+$/g, "") || "workgroup"
	let slug = base
	let index = 2
	while (modes.some((mode) => mode.slug === slug)) slug = `${base}-${index++}`
	return slug
}

const WorkgroupsView = () => {
	const { t } = useTranslation()
	const { customModes, cwd, currentTaskId } = useExtensionState()
	const modes = useMemo(() => customModes ?? [], [customModes])
	const coordinators = useMemo(() => modes.filter((mode) => mode.workgroup !== undefined), [modes])
	const [selectedSlug, setSelectedSlug] = useState("")
	const [name, setName] = useState("")
	const [description, setDescription] = useState("")
	const [leadModeSlug, setLeadModeSlug] = useState("")
	const [groupInstructions, setGroupInstructions] = useState("")
	const [reviewerModeSlug, setReviewerModeSlug] = useState("")
	const [systemPrompt, setSystemPrompt] = useState("")
	const [isPromptPreviewOpen, setIsPromptPreviewOpen] = useState(false)
	const [aimindSources, setAimindSources] = useState<AimindSource[]>([])
	const [aimindId, setAimindId] = useState("aimind")
	const [aimindKb, setAimindKb] = useState("")
	const [aimindExecutable, setAimindExecutable] = useState("")
	const [aimindMode, setAimindMode] = useState("")
	const aimindRequestId = useRef(0)

	const coordinator = coordinators.find((mode) => mode.slug === selectedSlug)
	const colleagues = coordinator?.workgroup?.colleagueSlugs ?? []
	const leadCandidates = useMemo(
		() => modes.filter((mode) => mode.slug !== coordinator?.slug && mode.workgroup === undefined),
		[modes, coordinator?.slug],
	)

	useEffect(() => {
		if (!coordinator && coordinators[0]) setSelectedSlug(coordinators[0].slug)
	}, [coordinator, coordinators])

	useEffect(() => {
		setName(coordinator?.name ?? "")
		setDescription(coordinator?.description ?? "")
		setLeadModeSlug(coordinator?.workgroup?.leadModeSlug ?? "")
		setGroupInstructions(coordinator?.workgroup?.instructions ?? "")
		setReviewerModeSlug(coordinator?.workgroup?.reviewerModeSlug ?? "")
	}, [coordinator])

	useEffect(() => {
		setAimindSources([])
		vscode.postMessage({ type: "listAimindSources", requestId: String(++aimindRequestId.current) })
	}, [cwd, currentTaskId])

	useEffect(() => {
		const handler = (event: MessageEvent) => {
			if (event.data?.type === "systemPrompt" && event.data.text) {
				setSystemPrompt(event.data.text)
				setIsPromptPreviewOpen(true)
			}
			if (event.data?.type === "aimindSources" && event.data.requestId === String(aimindRequestId.current)) {
				try {
					const parsed: unknown = JSON.parse(event.data.text ?? "[]")
					setAimindSources(Array.isArray(parsed) ? parsed : [])
				} catch {
					setAimindSources([])
				}
			}
		}
		window.addEventListener("message", handler)
		return () => window.removeEventListener("message", handler)
	}, [])

	const save = (update: Partial<ModeConfig> = {}) => {
		if (!coordinator) return
		vscode.postMessage({
			type: "updateCustomMode",
			slug: coordinator.slug,
			modeConfig: { ...coordinator, ...update },
		})
	}

	const saveWorkgroup = (
		colleagueSlugs: string[] = colleagues,
		nextLeadModeSlug = leadModeSlug,
		nextInstructions = groupInstructions,
		nextReviewerModeSlug = reviewerModeSlug,
	) =>
		save({
			workgroup: {
				colleagueSlugs,
				...(nextLeadModeSlug ? { leadModeSlug: nextLeadModeSlug } : {}),
				...(nextInstructions.trim() ? { instructions: nextInstructions.trim() } : {}),
				...(nextReviewerModeSlug &&
				nextReviewerModeSlug !== nextLeadModeSlug &&
				colleagueSlugs.includes(nextReviewerModeSlug)
					? { reviewerModeSlug: nextReviewerModeSlug }
					: {}),
			},
		})

	const create = () => {
		const groupName = "新工作群组"
		const slug = createSlug(groupName, modes)
		const mode: ModeConfig = {
			slug,
			name: groupName,
			description: "协调项目中的专业同事完成任务。",
			roleDefinition:
				"You are a workgroup coordinator. Delegate specialized work to configured colleagues and synthesize their concise reports.",
			whenToUse: "Use this mode to coordinate project specialists.",
			groups: ["read", "edit", "command", "mcp"],
			source: "project",
			kind: "autonomous",
			delegation: { canDelegate: true, concurrency: "serial", maxDepth: 3, maxRetries: 3, reportMode: "summary" },
			workgroup: { colleagueSlugs: [] },
		}
		vscode.postMessage({ type: "updateCustomMode", slug, modeConfig: mode })
		setSelectedSlug(slug)
	}

	const remove = () => {
		if (!coordinator) return
		vscode.postMessage({
			type: "deleteCustomMode",
			slug: coordinator.slug,
			source: coordinator.source ?? "project",
		})
		setSelectedSlug("")
	}

	return (
		<div className="p-5 max-w-3xl">
			<div className="flex items-center justify-between mb-2">
				<h2 className="m-0">工作群组</h2>
				<Button variant="primary" onClick={create}>
					新建工作群组
				</Button>
			</div>
			<p className="text-vscode-descriptionForeground mb-5">工作群组是一个协调者 Mode 与一组可委派同事的配置。</p>
			{coordinators.length === 0 ? (
				<p className="text-vscode-descriptionForeground">还没有工作群组。点击右上角创建第一个群组。</p>
			) : (
				<>
					<div className="mb-5">
						<div className="font-medium mb-2">当前群组</div>
						<Select value={selectedSlug} onValueChange={setSelectedSlug}>
							<SelectTrigger className="w-full">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{coordinators.map((mode) => (
									<SelectItem key={mode.slug} value={mode.slug}>
										{mode.name}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>
					<div className="space-y-3 mb-5">
						<div>
							<div className="font-medium mb-1">名称</div>
							<Input
								value={name}
								onChange={(event) => setName(event.target.value)}
								onBlur={() => name.trim() && save({ name: name.trim() })}
							/>
						</div>
						<div>
							<div className="font-medium mb-1">说明</div>
							<Input
								value={description}
								onChange={(event) => setDescription(event.target.value)}
								onBlur={() => save({ description: description.trim() || undefined })}
							/>
						</div>
						<div>
							<div className="font-medium mb-1">主程 Mode</div>
							<Select
								value={leadModeSlug || "__none__"}
								onValueChange={(value) => {
									const nextLeadModeSlug = value === "__none__" ? "" : value
									setLeadModeSlug(nextLeadModeSlug)
									saveWorkgroup(colleagues, nextLeadModeSlug)
								}}>
								<SelectTrigger className="w-full">
									<SelectValue placeholder="选择负责本群组的主程 Mode" />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="__none__">未设置（兼容旧群组）</SelectItem>
									{leadCandidates.map((mode) => (
										<SelectItem key={mode.slug} value={mode.slug}>
											{mode.name}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
							<p className="text-vscode-descriptionForeground text-sm mt-1 mb-0">
								群组运行时使用主程的系统提示词、基础工具和 Skill；专业能力只在同事任务中展开。
							</p>
						</div>
						<div>
							<div className="font-medium mb-1">审核同事</div>
							<Select
								value={reviewerModeSlug || "__none__"}
								onValueChange={(value) => {
									const next = value === "__none__" ? "" : value
									setReviewerModeSlug(next)
									saveWorkgroup(colleagues, leadModeSlug, groupInstructions, next)
								}}>
								<SelectTrigger className="w-full">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="__none__">未设置（由我审核）</SelectItem>
									{leadCandidates
										.filter(
											(mode) =>
												colleagues.includes(mode.slug) &&
												mode.slug !== leadModeSlug &&
												mode.kind !== "workflow",
										)
										.map((mode) => (
											<SelectItem key={mode.slug} value={mode.slug}>
												{mode.name}
											</SelectItem>
										))}
								</SelectContent>
							</Select>
							<p className="text-vscode-descriptionForeground text-sm mt-1 mb-0">
								使用该模式的角色指令和默认模型进行审核；当前不调用其工具或技能，无法完整判断的命令仍需人工审批。
							</p>
						</div>
						<div>
							<div className="font-medium mb-1">群组规则</div>
							<Textarea
								value={groupInstructions}
								onChange={(event) => setGroupInstructions(event.target.value)}
								onBlur={() => saveWorkgroup(colleagues, leadModeSlug, groupInstructions)}
								placeholder="例如：只串行委派；工作单必须包含目标、对象、限制与返回格式；同事仅回传摘要、证据和未确认项。"
								className="min-h-28"
							/>
							<p className="text-vscode-descriptionForeground text-sm mt-1 mb-0">
								该规则会附加到 Arthur 的系统提示词中，只影响当前群组。
							</p>
						</div>
						<Button
							variant="secondary"
							disabled={!leadModeSlug}
							onClick={() => {
								saveWorkgroup(colleagues, leadModeSlug, groupInstructions)
								if (coordinator) {
									vscode.postMessage({ type: "getSystemPrompt", mode: coordinator.slug })
								}
							}}>
							{t("prompts:systemPrompt.preview")}
						</Button>
					</div>
					<div className="font-medium mb-2">可委派同事</div>
					<div className="space-y-2">
						{modes
							.filter((mode) => mode.slug !== coordinator?.slug && mode.slug !== leadModeSlug)
							.map((mode) => {
								const checked = colleagues.includes(mode.slug)
								return (
									<label key={mode.slug} className="flex items-start gap-2 cursor-pointer">
										<input
											type="checkbox"
											checked={checked}
											onChange={() =>
												saveWorkgroup(
													checked
														? colleagues.filter((slug) => slug !== mode.slug)
														: [...colleagues, mode.slug],
												)
											}
										/>
										<span>
											<span className="font-medium">{mode.name}</span>
											<span className="text-vscode-descriptionForeground">
												{" "}
												— {mode.description ?? mode.slug}
											</span>
										</span>
									</label>
								)
							})}
					</div>
					<div className="flex gap-2 mt-6">
						<Button
							variant="secondary"
							onClick={() =>
								save({
									name: name.trim() || coordinator?.name,
									description: description.trim() || undefined,
								})
							}>
							保存修改
						</Button>
						<Button variant="destructive" onClick={remove}>
							删除工作群组
						</Button>
					</div>
				</>
			)}
			{isPromptPreviewOpen && (
				<div className="fixed inset-0 flex items-center justify-center bg-black/50 z-[1000]">
					<div className="w-[calc(100vw-100px)] h-[calc(100vh-100px)] bg-vscode-editor-background shadow-md flex flex-col relative">
						<Button
							variant="ghost"
							size="icon"
							onClick={() => setIsPromptPreviewOpen(false)}
							className="absolute top-5 right-5">
							<span className="codicon codicon-close" />
						</Button>
						<div className="flex-1 p-5 overflow-y-auto min-h-0">
							<h2 className="mb-4">
								{t("prompts:systemPrompt.title", { modeName: coordinator?.name ?? "" })}
							</h2>
							<pre className="p-2 whitespace-pre-wrap break-words font-mono text-vscode-editor-font-size text-vscode-editor-foreground bg-vscode-editor-background border border-vscode-editor-lineHighlightBorder rounded overflow-y-auto">
								{systemPrompt}
							</pre>
						</div>
						<div className="flex justify-end p-3 px-5 border-t border-vscode-editor-lineHighlightBorder bg-vscode-editor-background">
							<Button variant="secondary" onClick={() => setIsPromptPreviewOpen(false)}>
								{t("prompts:createModeDialog.close")}
							</Button>
						</div>
					</div>
				</div>
			)}
			<div className="border-t border-vscode-descriptionForeground/20 pt-5 mt-6">
				<div className="font-medium mb-2">{t("settings:aimindSources.title")}</div>
				<p className="text-vscode-descriptionForeground mb-3">{t("settings:aimindSources.description")}</p>
				<div className="space-y-2">
					<Input
						aria-label={t("settings:aimindSources.id")}
						placeholder={t("settings:aimindSources.id")}
						value={aimindId}
						onChange={(event) => setAimindId(event.target.value)}
					/>
					<Input
						aria-label={t("settings:aimindSources.kbPath")}
						placeholder={t("settings:aimindSources.kbPath")}
						value={aimindKb}
						onChange={(event) => setAimindKb(event.target.value)}
					/>
					<Input
						aria-label={t("settings:aimindSources.executablePath")}
						placeholder={t("settings:aimindSources.executablePath")}
						value={aimindExecutable}
						onChange={(event) => setAimindExecutable(event.target.value)}
					/>
					<Select
						value={aimindMode || "__none__"}
						onValueChange={(value) => setAimindMode(value === "__none__" ? "" : value)}>
						<SelectTrigger aria-label={t("settings:aimindSources.mode")} className="w-full">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value="__none__">{t("settings:aimindSources.mode")}</SelectItem>
							{modes
								.filter((mode) => !mode.workgroup && mode.kind !== "workflow")
								.map((mode) => (
									<SelectItem key={mode.slug} value={mode.slug}>
										{mode.name}
									</SelectItem>
								))}
						</SelectContent>
					</Select>
					<Button
						variant="secondary"
						disabled={!aimindId || !aimindKb || !aimindExecutable || !aimindMode}
						onClick={() =>
							vscode.postMessage({
								type: "authorizeAimindSource",
								requestId: String(aimindRequestId.current),
								text: JSON.stringify({
									id: aimindId,
									kbPath: aimindKb,
									executablePath: aimindExecutable,
									modeSlug: aimindMode,
								}),
							})
						}>
						{t("settings:aimindSources.authorize")}
					</Button>
					{aimindSources.length === 0 ? (
						<p className="text-vscode-descriptionForeground">{t("settings:aimindSources.empty")}</p>
					) : (
						aimindSources.map((source) => (
							<div key={source.id} className="rounded border border-vscode-input-border p-2 text-sm">
								<div className="font-medium">
									{source.id} · {source.modeSlug}
								</div>
								<div className="break-all text-vscode-descriptionForeground">{source.projectPath}</div>
								<div className="break-all">{source.kbPath}</div>
								<div className="break-all text-vscode-descriptionForeground">
									{source.executablePath}
								</div>
								<div className="break-all text-vscode-descriptionForeground">
									SHA-256: {source.executableSha256}
								</div>
								<Button
									variant="secondary"
									onClick={() =>
										vscode.postMessage({
											type: "removeAimindSource",
											requestId: String(aimindRequestId.current),
											text: JSON.stringify({ id: source.id, projectPath: source.projectPath }),
										})
									}>
									{t("settings:aimindSources.remove")}
								</Button>
							</div>
						))
					)}
				</div>
			</div>
			<div className="border-t border-vscode-descriptionForeground/20 pt-5 mt-6">
				<div className="font-medium mb-2">命令与脚本信任白名单</div>
				<p className="text-vscode-descriptionForeground mb-3">
					仅支持可捕获的简单命令和脚本永久信任；指纹绑定实际工作目录和脚本内容。旧版记录仍可查看和删除，但不再自动生效。其他命令请使用单次审批。
				</p>
				<Button variant="secondary" onClick={() => vscode.postMessage({ type: "openCommandTrustFile" })}>
					打开项目白名单
				</Button>
			</div>
		</div>
	)
}

export default WorkgroupsView
