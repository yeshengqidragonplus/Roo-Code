import React from "react"
import { fireEvent, render, screen } from "@testing-library/react"

import WorkgroupsView from "../WorkgroupsView"

const postMessage = vi.hoisted(() => vi.fn())
vi.mock("@src/utils/vscode", () => ({ vscode: { postMessage } }))
vi.mock("@src/context/ExtensionStateContext", () => ({
	useExtensionState: () => ({
		cwd: "/project",
		customModes: [{ slug: "kb-researcher", name: "KB", groups: ["read"] }],
	}),
}))
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }))
vi.mock("@src/components/ui", () => ({
	Button: ({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
		<button {...props}>{children}</button>
	),
	Input: (props: React.InputHTMLAttributes<HTMLInputElement>) => <input {...props} />,
	Textarea: (props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...props} />,
	Select: ({
		children,
		value,
		onValueChange,
	}: {
		children: React.ReactNode
		value: string
		onValueChange: (value: string) => void
	}) => (
		<select value={value} onChange={(event) => onValueChange(event.target.value)}>
			{children}
		</select>
	),
	SelectContent: ({ children }: { children: React.ReactNode }) => <>{children}</>,
	SelectTrigger: () => null,
	SelectValue: () => null,
	SelectItem: ({ children, value }: { children: React.ReactNode; value: string }) => (
		<option value={value}>{children}</option>
	),
}))

describe("project AIMind authorization controls", () => {
	beforeEach(() => postMessage.mockClear())
	it("requests explicit authorization with source, paths and a mode", () => {
		render(<WorkgroupsView />)
		expect(postMessage).toHaveBeenCalledWith({ type: "listAimindSources", requestId: "1" })
		fireEvent.change(screen.getByLabelText("settings:aimindSources.id"), { target: { value: "library" } })
		fireEvent.change(screen.getByLabelText("settings:aimindSources.kbPath"), { target: { value: "/kb" } })
		fireEvent.change(screen.getByLabelText("settings:aimindSources.executablePath"), {
			target: { value: "/bin/aimind" },
		})
		fireEvent.change(screen.getByRole("combobox"), { target: { value: "kb-researcher" } })
		fireEvent.click(screen.getByText("settings:aimindSources.authorize"))
		expect(postMessage).toHaveBeenCalledWith({
			type: "authorizeAimindSource",
			requestId: "1",
			text: JSON.stringify({
				id: "library",
				kbPath: "/kb",
				executablePath: "/bin/aimind",
				modeSlug: "kb-researcher",
			}),
		})
	})
	it("shows authorized sources and binds revocation to its project", () => {
		render(<WorkgroupsView />)
		fireEvent(
			window,
			new MessageEvent("message", {
				data: { type: "aimindSources", requestId: "0", text: JSON.stringify([{ id: "stale" }]) },
			}),
		)
		expect(screen.queryByText("stale")).not.toBeInTheDocument()
		fireEvent(
			window,
			new MessageEvent("message", {
				data: {
					type: "aimindSources",
					requestId: "1",
					text: JSON.stringify([
						{
							id: "library",
							projectPath: "/project",
							kbPath: "/kb",
							executablePath: "/bin/aimind",
							modeSlug: "kb-researcher",
						},
					]),
				},
			}),
		)
		fireEvent.click(screen.getByText("settings:aimindSources.remove"))
		expect(postMessage).toHaveBeenCalledWith({
			type: "removeAimindSource",
			requestId: "1",
			text: JSON.stringify({ id: "library", projectPath: "/project" }),
		})
	})
})
