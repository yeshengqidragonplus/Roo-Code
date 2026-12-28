import { fork } from "node:child_process"
import path from "node:path"
import type { ApiHandler } from "../../api"
import type { CommandReviewResult, reviewInlineCommand } from "./reviewer"

type ReviewArgs = Parameters<typeof reviewInlineCommand>
export type ReviewInput = {
	mode: Pick<ReviewArgs[1], "roleDefinition" | "customInstructions">
	command: string
	cwd: string
	context: string
	snapshot: ReviewArgs[6]
}
export type ReviewerMessage =
	| { type: "request"; system: string; messages: Parameters<ApiHandler["createMessage"]>[1] }
	| { type: "result"; result: CommandReviewResult }

// Keep credentials and the VS Code-dependent provider in the extension. The
// child owns the review prompt, response validation and decision, never a Task.
export function runCommandReview(
	api: ApiHandler,
	mode: ReviewArgs[1],
	requestId: string,
	command: string,
	cwd: string,
	context: string,
	snapshot: ReviewArgs[6],
	signal: AbortSignal,
): Promise<CommandReviewResult> {
	return new Promise((resolve, reject) => {
		if (signal.aborted) return reject(new Error("Review cancelled"))
		const child = fork(path.join(__dirname, "workers", "commandReviewer.js"), [], {
			execArgv: [],
			silent: true,
			env: { ELECTRON_RUN_AS_NODE: "1", SystemRoot: process.env.SystemRoot },
		})
		let done = false
		let requested = false
		let replied = false
		const close = () => {
			done = true
			signal.removeEventListener("abort", cancel)
			if (child.connected) child.disconnect()
			if (child.exitCode === null) child.kill()
		}
		const fail = (error: unknown) => {
			if (done) return
			close()
			reject(error)
		}
		const cancel = () => fail(new Error("Review cancelled"))
		signal.addEventListener("abort", cancel, { once: true })
		child.once("error", fail)
		child.once("exit", () => fail(new Error("Review process exited before a decision")))
		child.on("message", async (message: ReviewerMessage) => {
			if (done) return
			try {
				if (message.type === "request" && !requested) {
					requested = true
					let text = ""
					for await (const chunk of api.createMessage(message.system, message.messages, {
						taskId: requestId,
					})) {
						if (done) return
						if (chunk.type === "error")
							throw Object.assign(new Error("Reviewer API failed"), { code: chunk.error })
						if (chunk.type === "text") text += chunk.text
						if (text.length > 32768) throw new Error("Review response exceeds size limit")
					}
					if (done) return
					replied = true
					child.send({ text }, (error) => {
						if (error) fail(error)
					})
					return
				}
				if (
					message.type === "result" &&
					replied &&
					["allow", "wait"].includes(message.result?.decision) &&
					message.result.reason?.trim()
				) {
					close()
					resolve(message.result)
					return
				}
				throw new Error("Invalid review process response")
			} catch (error) {
				fail(error)
			}
		})
		const input: ReviewInput = {
			mode: { roleDefinition: mode.roleDefinition, customInstructions: mode.customInstructions },
			command,
			cwd,
			context,
			snapshot,
		}
		child.send(input, (error) => {
			if (error) fail(error)
		})
	})
}
