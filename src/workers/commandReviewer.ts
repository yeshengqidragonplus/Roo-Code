import { reviewInlineCommand } from "../core/auto-approval/reviewer"
import type { ReviewInput, ReviewerMessage } from "../core/auto-approval/reviewProcess"

process.once("disconnect", () => process.exit())
process.once("message", async ({ mode, command, cwd, context, snapshot }: ReviewInput) => {
	try {
		const result = await reviewInlineCommand(
			{
				async *createMessage(system, messages) {
					const reply = new Promise<string>((resolve) =>
						process.once("message", ({ text }: { text: string }) => resolve(text)),
					)
					process.send!({ type: "request", system, messages } satisfies ReviewerMessage)
					yield { type: "text", text: await reply }
				},
			},
			mode,
			"review",
			command,
			cwd,
			context,
			snapshot,
		)
		process.send!({ type: "result", result } satisfies ReviewerMessage)
	} catch {
		process.exit(1)
	}
})
