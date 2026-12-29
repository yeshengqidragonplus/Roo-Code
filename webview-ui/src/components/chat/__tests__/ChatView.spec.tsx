// pnpm --filter @roo-code/vscode-webview test src/components/chat/__tests__/ChatView.spec.tsx

import React from "react"
import { render, waitFor, act, fireEvent } from "@/utils/test-utils"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"

import { ExtensionStateContextProvider } from "@src/context/ExtensionStateContext"
import { vscode } from "@src/utils/vscode"

import ChatView, { ChatViewProps } from "../ChatView"

// Define minimal types needed for testing
interface ClineMessage {
	type: "say" | "ask"
	say?: string
	ask?: string
	ts: number
	text?: string
	partial?: boolean
}

interface ExtensionState {
	version: string
	clineMessages: ClineMessage[]
	taskHistory: any[]
	allowedCommands: string[]
	alwaysAllowExecute: boolean
	[key: string]: any
}

// Mock vscode API
vi.mock("@src/utils/vscode", () => ({
	vscode: {
		postMessage: vi.fn(),
	},
}))

// Mock use-sound hook
const mockPlayFunction = vi.fn()
vi.mock("use-sound", () => ({
	default: vi.fn().mockImplementation(() => {
		return [mockPlayFunction]
	}),
}))

// Mock components that use ESM dependencies
vi.mock("../ChatRow", () => ({
	default: function MockChatRow({ message }: { message: ClineMessage }) {
		return <div data-testid="chat-row">{JSON.stringify(message)}</div>
	},
}))

vi.mock("../AutoApproveMenu", () => ({
	default: () => null,
}))

// Mock react-virtuoso to render items directly without virtualization
// This allows tests to verify items rendered in the chat list
vi.mock("react-virtuoso", () => ({
	Virtuoso: function MockVirtuoso({
		data,
		itemContent,
	}: {
		data: ClineMessage[]
		itemContent: (index: number, item: ClineMessage) => React.ReactNode
	}) {
		return (
			<div data-testid="virtuoso-item-list">
				{data.map((item, index) => (
					<div key={item.ts} data-testid={`virtuoso-item-${index}`}>
						{itemContent(index, item)}
					</div>
				))}
			</div>
		)
	},
}))

// Mock DismissibleUpsell component
vi.mock("@/components/common/DismissibleUpsell", () => ({
	default: function MockDismissibleUpsell({ children }: { children: React.ReactNode }) {
		return <div data-testid="dismissible-upsell">{children}</div>
	},
}))

// Mock QueuedMessages component
vi.mock("../QueuedMessages", () => ({
	QueuedMessages: function MockQueuedMessages({
		queue = [],
		onRemove,
	}: {
		queue?: Array<{ id: string; text: string; images?: string[] }>
		onRemove?: (index: number) => void
		onUpdate?: (index: number, newText: string) => void
	}) {
		if (!queue || queue.length === 0) {
			return null
		}
		return (
			<div data-testid="queued-messages">
				{queue.map((msg, index) => (
					<div key={msg.id}>
						<span>{msg.text}</span>
						<button aria-label="Remove message" onClick={() => onRemove?.(index)}>
							Remove
						</button>
					</div>
				))}
			</div>
		)
	},
}))

// Mock RooTips component
vi.mock("@src/components/welcome/RooTips", () => ({
	default: function MockRooTips() {
		return <div data-testid="roo-tips">Tips content</div>
	},
}))

// Mock RooHero component
vi.mock("@src/components/welcome/RooHero", () => ({
	default: function MockRooHero() {
		return <div data-testid="roo-hero">Hero content</div>
	},
}))

// Mock i18n
vi.mock("react-i18next", () => ({
	useTranslation: () => ({
		t: (key: string) => key,
	}),
	initReactI18next: {
		type: "3rdParty",
		init: () => {},
	},
	Trans: ({ i18nKey, children }: { i18nKey: string; children?: React.ReactNode }) => {
		return <>{children || i18nKey}</>
	},
}))

interface ChatTextAreaProps {
	onSend: () => void
	inputValue?: string
	setInputValue?: (value: string) => void
	sendingDisabled?: boolean
	placeholderText?: string
	selectedImages?: string[]
	shouldDisableImages?: boolean
}

const mockInputRef = React.createRef<HTMLInputElement>()
const mockFocus = vi.fn()

vi.mock("../ChatTextArea", () => {
	// eslint-disable-next-line @typescript-eslint/no-require-imports
	const mockReact = require("react")

	const ChatTextAreaComponent = mockReact.forwardRef(function MockChatTextArea(
		props: ChatTextAreaProps,
		ref: React.ForwardedRef<{ focus: () => void }>,
	) {
		// Use useImperativeHandle to expose the mock focus method
		mockReact.useImperativeHandle(ref, () => ({
			focus: mockFocus,
		}))

		return (
			<div data-testid="chat-textarea">
				<input
					ref={mockInputRef}
					type="text"
					value={props.inputValue || ""}
					onChange={(e) => {
						// Use parent's setInputValue if available
						if (props.setInputValue) {
							props.setInputValue(e.target.value)
						}
					}}
					onKeyDown={(e) => {
						// Only call onSend when Enter is pressed (simulating real behavior)
						if (e.key === "Enter" && !e.shiftKey) {
							e.preventDefault()
							props.onSend()
						}
					}}
					data-sending-disabled={props.sendingDisabled}
				/>
			</div>
		)
	})

	return {
		default: ChatTextAreaComponent,
		ChatTextArea: ChatTextAreaComponent, // Export as named export too
	}
})

// Mock VSCode components
vi.mock("@vscode/webview-ui-toolkit/react", () => ({
	VSCodeButton: function MockVSCodeButton({
		children,
		onClick,
		appearance,
	}: {
		children: React.ReactNode
		onClick?: () => void
		appearance?: string
	}) {
		return (
			<button onClick={onClick} data-appearance={appearance}>
				{children}
			</button>
		)
	},
	VSCodeTextField: function MockVSCodeTextField({
		value,
		onInput,
		placeholder,
	}: {
		value?: string
		onInput?: (e: { target: { value: string } }) => void
		placeholder?: string
	}) {
		return (
			<input
				type="text"
				value={value}
				onChange={(e) => onInput?.({ target: { value: e.target.value } })}
				placeholder={placeholder}
			/>
		)
	},
	VSCodeLink: function MockVSCodeLink({ children, href }: { children: React.ReactNode; href?: string }) {
		return <a href={href}>{children}</a>
	},
}))

// Mock window.postMessage to trigger state hydration
const mockPostMessage = (state: Partial<ExtensionState>) => {
	window.postMessage(
		{
			type: "state",
			state: {
				version: "1.0.0",
				clineMessages: [],
				taskHistory: [],
				allowedCommands: [],
				alwaysAllowExecute: false,
				cloudIsAuthenticated: false,
				...state,
			},
		},
		"*",
	)
}

const defaultProps: ChatViewProps = {
	isHidden: false,
}

const queryClient = new QueryClient()

const renderChatView = (props: Partial<ChatViewProps> = {}) => {
	return render(
		<ExtensionStateContextProvider>
			<QueryClientProvider client={queryClient}>
				<ChatView {...defaultProps} {...props} />
			</QueryClientProvider>
		</ExtensionStateContextProvider>,
	)
}

describe("ChatView - command trust fallback", () => {
	beforeEach(() => vi.clearAllMocks())

	it("restores the same command approval after trust is unavailable, ignoring stale events", async () => {
		const view = renderChatView()
		mockPostMessage({
			currentTaskId: "trust-task",
			mode: "code",
			autoApprovalMode: "sandbox",
			clineMessages: [{ type: "ask", ask: "command", ts: 123, text: "python --version" }],
		})
		fireEvent.click(await view.findByText("完全信任"))
		expect(vscode.postMessage).toHaveBeenCalledWith({ type: "askResponse", askResponse: "trustCommand" })
		await act(async () =>
			window.dispatchEvent(
				new MessageEvent("message", {
					data: { type: "commandTrustUnavailable", text: "other-task", messageTs: 123 },
				}),
			),
		)
		expect(view.queryByText("完全信任")).not.toBeInTheDocument()
		await act(async () =>
			window.dispatchEvent(
				new MessageEvent("message", {
					data: { type: "commandTrustUnavailable", text: "trust-task", messageTs: 999 },
				}),
			),
		)
		expect(view.queryByText("完全信任")).not.toBeInTheDocument()
		await act(async () =>
			window.dispatchEvent(
				new MessageEvent("message", {
					data: { type: "commandTrustUnavailable", text: "trust-task", messageTs: 123 },
				}),
			),
		)
		fireEvent.click(await view.findByText("chat:runCommand.title"))
		expect(vscode.postMessage).toHaveBeenCalledWith({ type: "askResponse", askResponse: "yesButtonClicked" })
	})

	it("does not offer permanent trust in legacy normal mode", async () => {
		const view = renderChatView()
		mockPostMessage({
			currentTaskId: "legacy-task",
			mode: "code",
			autoApprovalMode: "manual",
			clineMessages: [{ type: "ask", ask: "command", ts: 123, text: "python --version" }],
		})
		await view.findByText("chat:runCommand.title")
		expect(view.queryByText("完全信任")).not.toBeInTheDocument()
	})
})

describe("ChatView - scheduled workgroup task", () => {
	beforeEach(() => vi.clearAllMocks())
	it("sends the independent safety switch when starting a session", async () => {
		const view = renderChatView()
		mockPostMessage({
			mode: "team",
			customModes: [
				{
					slug: "team",
					name: "Team",
					workgroup: { colleagueSlugs: ["reviewer"], reviewerModeSlug: "reviewer" },
				},
			],
		})
		const safety = await view.findByLabelText("本次会话由审核同事审核命令安全")
		const choice = view.getByLabelText("本次会话由审核同事代答选择题")
		fireEvent.click(safety)
		expect(choice).not.toBeChecked()
		const input = view.getByTestId("chat-textarea").querySelector("input")!
		fireEvent.change(input, { target: { value: "开始工作" } })
		fireEvent.keyDown(input, { key: "Enter", code: "Enter" })
		expect(vscode.postMessage).toHaveBeenCalledWith({
			type: "newTask",
			text: "开始工作",
			images: [],
			values: { reviewerChoiceEnabled: false, reviewerSecurityEnabled: true },
		})
	})

	it("toggles security and question delegation independently in an existing session", async () => {
		const view = renderChatView()
		mockPostMessage({
			currentTaskId: "task-1",
			mode: "team",
			reviewerSecurityEnabled: false,
			reviewerChoiceEnabled: true,
			customModes: [
				{
					slug: "team",
					name: "Team",
					workgroup: { colleagueSlugs: ["reviewer"], reviewerModeSlug: "reviewer" },
				},
			],
			clineMessages: [{ type: "say", say: "text", ts: Date.now(), text: "test" }],
		})
		const safety = await view.findByLabelText("本次会话由审核同事审核命令安全")
		const choice = view.getByLabelText("本次会话由审核同事代答选择题")
		expect(safety).not.toBeChecked()
		expect(choice).toBeChecked()
		fireEvent.click(safety)
		expect(vscode.postMessage).toHaveBeenCalledWith({
			type: "setReviewerSecurityEnabled",
			bool: true,
			taskId: "task-1",
		})
		expect(vscode.postMessage).not.toHaveBeenCalledWith(
			expect.objectContaining({ type: "setReviewerChoiceEnabled" }),
		)
	})
	it("sends the prompt, selected time and session reviewer choice to the extension", async () => {
		const view = renderChatView()
		mockPostMessage({
			mode: "team",
			customModes: [
				{
					slug: "team",
					name: "Team",
					workgroup: { colleagueSlugs: ["reviewer"], reviewerModeSlug: "reviewer" },
				},
			],
		})
		const reviewer = await view.findByLabelText("本次会话由审核同事代答选择题")
		const security = view.getByLabelText("本次会话由审核同事审核命令安全")
		expect(reviewer).not.toBeChecked()
		expect(security).not.toBeChecked()
		fireEvent.click(security)
		expect(reviewer).not.toBeChecked()
		fireEvent.click(reviewer)
		fireEvent.change(view.getByTestId("chat-textarea").querySelector("input")!, { target: { value: "开发货币栏" } })
		fireEvent.change(view.getByLabelText(/定时启动/), { target: { value: "2030-01-01T12:00" } })
		fireEvent.click(view.getByText("安排任务"))
		expect(vscode.postMessage).toHaveBeenCalledWith({
			type: "scheduleNewTask",
			text: "开发货币栏",
			images: [],
			values: {
				dueAt: new Date("2030-01-01T12:00").getTime(),
				reviewerChoiceEnabled: true,
				reviewerSecurityEnabled: true,
			},
		})
	})

	it("can schedule a follow-up even after the initial scheduled task started", async () => {
		const view = renderChatView()
		mockPostMessage({
			currentTaskId: "conversation-1",
			scheduledTask: { id: "old", dueAt: Date.now(), mode: "code", status: "started" },
			clineMessages: [{ type: "ask", ask: "completion_result", ts: Date.now(), text: "done" }],
		})
		const time = await view.findByLabelText(/定时发送/)
		fireEvent.change(view.getByTestId("chat-textarea").querySelector("input")!, { target: { value: "继续修改" } })
		fireEvent.change(time, { target: { value: "2030-01-01T12:00" } })
		fireEvent.click(view.getByText("安排发送"))
		expect(vscode.postMessage).toHaveBeenCalledWith({
			type: "scheduleNewTask",
			text: "继续修改",
			images: [],
			values: {
				dueAt: new Date("2030-01-01T12:00").getTime(),
				reviewerChoiceEnabled: false,
				reviewerSecurityEnabled: false,
				taskId: "conversation-1",
			},
		})
	})

	it("restores an unsent scheduled reply to the input", async () => {
		const view = renderChatView()
		mockPostMessage({
			currentTaskId: "conversation-1",
			scheduledTask: {
				id: "old",
				dueAt: Date.now(),
				mode: "code",
				status: "failed",
				taskId: "conversation-1",
				text: "未发送的消息",
				images: [],
			},
		})
		fireEvent.click(await view.findByText("恢复内容"))
		expect(view.getByTestId("chat-textarea").querySelector("input")).toHaveValue("未发送的消息")
		expect(vscode.postMessage).toHaveBeenCalledWith({ type: "cancelScheduledTask" })
	})

	it.each([
		["resume_task", "安排恢复"],
		["api_req_failed", "安排重试"],
	])("schedules %s without requiring or clearing a draft", async (ask, button) => {
		const view = renderChatView()
		mockPostMessage({
			currentTaskId: "conversation-1",
			clineMessages: [{ type: "ask", ask, ts: Date.now(), text: "quota" }],
		})
		const time = await view.findByLabelText(/定时发送/)
		const textarea = view.getByTestId("chat-textarea").querySelector("input")!
		fireEvent.change(time, { target: { value: "2030-01-01T12:00" } })
		expect(await view.findByText(button)).toBeEnabled()
		fireEvent.change(textarea, { target: { value: "保留草稿" } })
		fireEvent.click(await view.findByText(button))
		expect(vscode.postMessage).toHaveBeenCalledWith({
			type: "scheduleResumeTask",
			taskId: "conversation-1",
			values: { dueAt: new Date("2030-01-01T12:00").getTime() },
		})
		window.postMessage({ type: "scheduledResumeCreated" }, "*")
		await waitFor(() => expect(time).toHaveValue(""))
		expect(textarea).toHaveValue("保留草稿")
	})
})

describe("ChatView - Sound Playing Tests", () => {
	beforeEach(() => vi.clearAllMocks())

	it("plays celebration sound for completion results", async () => {
		renderChatView()

		// First hydrate state with initial task
		mockPostMessage({
			soundEnabled: true, // Enable sound
			clineMessages: [
				{
					type: "say",
					say: "task",
					ts: Date.now() - 2000,
					text: "Initial task",
				},
			],
		})

		// Clear any initial calls
		mockPlayFunction.mockClear()

		// Add completion result
		mockPostMessage({
			soundEnabled: true, // Enable sound
			clineMessages: [
				{
					type: "say",
					say: "task",
					ts: Date.now() - 2000,
					text: "Initial task",
				},
				{
					type: "ask",
					ask: "completion_result",
					ts: Date.now(),
					text: "Task completed successfully",
					partial: false, // Ensure it's not partial
				},
			],
		})

		// Wait for sound to be played
		await waitFor(() => {
			expect(mockPlayFunction).toHaveBeenCalled()
		})
	})

	it("plays progress_loop sound for api failures", async () => {
		renderChatView()

		// First hydrate state with initial task
		mockPostMessage({
			soundEnabled: true, // Enable sound
			clineMessages: [
				{
					type: "say",
					say: "task",
					ts: Date.now() - 2000,
					text: "Initial task",
				},
			],
		})

		// Clear any initial calls
		mockPlayFunction.mockClear()

		// Add API failure
		mockPostMessage({
			soundEnabled: true, // Enable sound
			clineMessages: [
				{
					type: "say",
					say: "task",
					ts: Date.now() - 2000,
					text: "Initial task",
				},
				{
					type: "ask",
					ask: "api_req_failed",
					ts: Date.now(),
					text: "API request failed",
					partial: false, // Ensure it's not partial
				},
			],
		})

		// Wait for sound to be played
		await waitFor(() => {
			expect(mockPlayFunction).toHaveBeenCalled()
		})
	})

	it("does not play sound when resuming a task from history", () => {
		renderChatView()

		// Clear any initial calls
		mockPlayFunction.mockClear()

		// Hydrate state with a task that has a resumeTaskId (indicating it's resumed from history)
		mockPostMessage({
			resumeTaskId: "task-123",
			clineMessages: [
				{
					type: "say",
					say: "task",
					ts: Date.now() - 2000,
					text: "Resumed task",
				},
				{
					type: "ask",
					ask: "tool",
					ts: Date.now(),
					text: JSON.stringify({ tool: "readFile", path: "test.txt" }),
				},
			],
		})

		// Should not play sound when resuming from history
		expect(mockPlayFunction).not.toHaveBeenCalled()
	})

	it("does not play sound when resuming a completed task from history", () => {
		renderChatView()

		// Clear any initial calls
		mockPlayFunction.mockClear()

		// Hydrate state with a completed task that has a resumeTaskId
		mockPostMessage({
			resumeTaskId: "task-123",
			clineMessages: [
				{
					type: "say",
					say: "task",
					ts: Date.now() - 2000,
					text: "Resumed task",
				},
				{
					type: "ask",
					ask: "completion_result",
					ts: Date.now(),
					text: "Task completed",
				},
			],
		})

		// Should not play sound for completion when resuming from history
		expect(mockPlayFunction).not.toHaveBeenCalled()
	})
})

describe("ChatView - Focus Grabbing Tests", () => {
	beforeEach(() => vi.clearAllMocks())

	it("does not grab focus when follow-up question presented", async () => {
		const { getByTestId } = renderChatView()

		// First hydrate state with initial task
		mockPostMessage({
			clineMessages: [
				{
					type: "say",
					say: "task",
					ts: Date.now() - 2000,
					text: "Initial task",
				},
			],
		})

		// Wait for the component to fully render and settle before clearing mocks
		await waitFor(() => {
			expect(getByTestId("chat-textarea")).toBeInTheDocument()
		})

		// Wait for the debounced focus effect to fire (50ms debounce + buffer for CI variability)
		await act(async () => {
			await new Promise((resolve) => setTimeout(resolve, 100))
		})

		// Clear any initial calls after state has settled
		mockFocus.mockClear()

		// Add follow-up question
		mockPostMessage({
			clineMessages: [
				{
					type: "say",
					say: "task",
					ts: Date.now() - 2000,
					text: "Initial task",
				},
				{
					type: "ask",
					ask: "followup",
					ts: Date.now(),
					text: "Should I continue?",
				},
			],
		})

		// Wait for state update to complete
		await waitFor(() => {
			expect(getByTestId("chat-textarea")).toBeInTheDocument()
		})

		// Should not grab focus for follow-up questions
		expect(mockFocus).not.toHaveBeenCalled()
	})
})

describe("ChatView - Welcome Content Display Tests", () => {
	beforeEach(() => vi.clearAllMocks())

	it("does not show removed cloud upsell for returning users", () => {
		const { queryByTestId } = renderChatView()

		mockPostMessage({
			taskHistory: [
				{ id: "1", ts: Date.now() - 3000 },
				{ id: "2", ts: Date.now() - 2000 },
				{ id: "3", ts: Date.now() - 1000 },
				{ id: "4", ts: Date.now() },
			],
			clineMessages: [], // No active task
		})

		expect(queryByTestId("dismissible-upsell")).not.toBeInTheDocument()
	})

	it("shows RooTips when user has only run 3 tasks in their history", () => {
		const { queryByTestId } = renderChatView()

		mockPostMessage({
			taskHistory: [
				{ id: "1", ts: Date.now() - 2000 },
				{ id: "2", ts: Date.now() - 1000 },
				{ id: "3", ts: Date.now() },
			],
			clineMessages: [], // No active task
		})

		expect(queryByTestId("dismissible-upsell")).not.toBeInTheDocument()
		expect(queryByTestId("roo-tips")).toBeInTheDocument()
	})

	it("does not show removed cloud upsell when user has run 6 or more tasks", async () => {
		const { queryByTestId } = renderChatView()

		mockPostMessage({
			taskHistory: [
				{ id: "1", ts: Date.now() - 6000 },
				{ id: "2", ts: Date.now() - 5000 },
				{ id: "3", ts: Date.now() - 4000 },
				{ id: "4", ts: Date.now() - 3000 },
				{ id: "5", ts: Date.now() - 2000 },
				{ id: "6", ts: Date.now() - 1000 },
				{ id: "7", ts: Date.now() },
			],
			clineMessages: [], // No active task
		})

		await waitFor(() => {
			expect(queryByTestId("dismissible-upsell")).not.toBeInTheDocument()
			expect(queryByTestId("roo-tips")).not.toBeInTheDocument()
			expect(queryByTestId("roo-hero")).toBeInTheDocument()
		})
	})

	it("does not show welcome content when there is an active task", async () => {
		const { queryByTestId } = renderChatView()

		mockPostMessage({
			taskHistory: [
				{ id: "1", ts: Date.now() - 3000 },
				{ id: "2", ts: Date.now() - 2000 },
				{ id: "3", ts: Date.now() - 1000 },
				{ id: "4", ts: Date.now() },
			],
			clineMessages: [
				{
					type: "say",
					say: "task",
					ts: Date.now(),
					text: "Active task",
				},
			],
		})

		await waitFor(() => {
			expect(queryByTestId("dismissible-upsell")).not.toBeInTheDocument()
			expect(queryByTestId("roo-tips")).not.toBeInTheDocument()
			expect(queryByTestId("roo-hero")).not.toBeInTheDocument()
		})
	})

	it("shows RooTips for newer users", () => {
		const { queryByTestId, getByTestId } = renderChatView()

		mockPostMessage({
			taskHistory: [
				{ id: "1", ts: Date.now() - 3000 },
				{ id: "2", ts: Date.now() - 2000 },
				{ id: "3", ts: Date.now() - 1000 },
				{ id: "4", ts: Date.now() },
			],
			clineMessages: [], // No active task
		})

		expect(queryByTestId("dismissible-upsell")).not.toBeInTheDocument()
		expect(getByTestId("roo-tips")).toBeInTheDocument()
	})

	it("shows RooTips when user has fewer than 6 tasks", () => {
		const { queryByTestId, getByTestId } = renderChatView()

		mockPostMessage({
			taskHistory: [
				{ id: "1", ts: Date.now() - 2000 },
				{ id: "2", ts: Date.now() - 1000 },
				{ id: "3", ts: Date.now() },
			],
			clineMessages: [], // No active task
		})

		expect(queryByTestId("dismissible-upsell")).not.toBeInTheDocument()
		expect(getByTestId("roo-tips")).toBeInTheDocument()
	})
})

describe("ChatView - Message Queueing Tests", () => {
	beforeEach(() => {
		vi.clearAllMocks()
		// Reset the mock to clear any initial calls
		vi.mocked(vscode.postMessage).mockClear()
	})

	it("shows sending is disabled when task is active", async () => {
		const { getByTestId } = renderChatView()

		// Hydrate state with active task that should disable sending
		mockPostMessage({
			clineMessages: [
				{
					type: "say",
					say: "task",
					ts: Date.now() - 1000,
					text: "Task in progress",
				},
				{
					type: "ask",
					ask: "tool",
					ts: Date.now(),
					text: JSON.stringify({ tool: "readFile", path: "test.txt" }),
					partial: true, // Partial messages disable sending
				},
			],
		})

		// Wait for state to be updated and check that sending is disabled
		await waitFor(() => {
			const chatTextArea = getByTestId("chat-textarea")
			const input = chatTextArea.querySelector("input")!
			expect(input.getAttribute("data-sending-disabled")).toBe("true")
		})
	})

	it("shows sending is enabled when no task is active", async () => {
		const { getByTestId } = renderChatView()

		// Hydrate state with completed task
		mockPostMessage({
			clineMessages: [
				{
					type: "ask",
					ask: "completion_result",
					ts: Date.now(),
					text: "Task completed",
					partial: false,
				},
			],
		})

		// Wait for state to be updated
		await waitFor(() => {
			expect(getByTestId("chat-textarea")).toBeInTheDocument()
		})

		// Check that sending is enabled
		const chatTextArea = getByTestId("chat-textarea")
		const input = chatTextArea.querySelector("input")!
		expect(input.getAttribute("data-sending-disabled")).toBe("false")
	})

	it("queues messages when API request is in progress (spinner visible)", async () => {
		const { getByTestId } = renderChatView()

		// First hydrate state with initial task
		mockPostMessage({
			clineMessages: [
				{
					type: "say",
					say: "task",
					ts: Date.now() - 2000,
					text: "Initial task",
				},
			],
		})

		// Clear any initial calls
		vi.mocked(vscode.postMessage).mockClear()

		// Add api_req_started without cost (spinner state - API request in progress)
		mockPostMessage({
			clineMessages: [
				{
					type: "say",
					say: "task",
					ts: Date.now() - 2000,
					text: "Initial task",
				},
				{
					type: "say",
					say: "api_req_started",
					ts: Date.now(),
					text: JSON.stringify({ apiProtocol: "anthropic" }), // No cost = still streaming
				},
			],
		})

		// Wait for state to be updated
		await waitFor(() => {
			expect(getByTestId("chat-textarea")).toBeInTheDocument()
		})

		await waitFor(() => {
			expect(getByTestId("chat-textarea").querySelector("input")).toHaveAttribute("data-sending-disabled", "true")
		})

		// Clear message calls before simulating user input
		vi.mocked(vscode.postMessage).mockClear()

		// Simulate user typing and sending a message during the spinner
		const chatTextArea = getByTestId("chat-textarea")
		const input = chatTextArea.querySelector("input")! as HTMLInputElement

		// Trigger message send by simulating typing and Enter key press
		await act(async () => {
			// Use fireEvent to properly trigger React's onChange handler
			fireEvent.change(input, { target: { value: "follow-up question during spinner" } })

			// Simulate pressing Enter to send
			fireEvent.keyDown(input, { key: "Enter", code: "Enter" })
		})

		// Verify that the message was queued, not sent as askResponse
		await waitFor(() => {
			expect(vscode.postMessage).toHaveBeenCalledWith({
				type: "queueMessage",
				text: "follow-up question during spinner",
				images: [],
			})
		})

		// Verify it was NOT sent as a direct askResponse (which would get lost)
		expect(vscode.postMessage).not.toHaveBeenCalledWith(
			expect.objectContaining({
				type: "askResponse",
				askResponse: "messageResponse",
			}),
		)
	})

	it("sends messages normally when API request is complete (cost present)", async () => {
		const { getByTestId } = renderChatView()

		// Hydrate state with completed API request (cost present)
		mockPostMessage({
			clineMessages: [
				{
					type: "say",
					say: "task",
					ts: Date.now() - 2000,
					text: "Initial task",
				},
				{
					type: "say",
					say: "api_req_started",
					ts: Date.now(),
					text: JSON.stringify({
						apiProtocol: "anthropic",
						cost: 0.05, // Cost present = streaming complete
						tokensIn: 100,
						tokensOut: 50,
					}),
				},
				{
					type: "say",
					say: "text",
					ts: Date.now(),
					text: "Response from API",
				},
			],
		})

		// Wait for state to be updated
		await waitFor(() => {
			expect(getByTestId("chat-textarea")).toBeInTheDocument()
		})

		// Clear message calls before simulating user input
		vi.mocked(vscode.postMessage).mockClear()

		// Simulate user sending a message when API is done
		const chatTextArea = getByTestId("chat-textarea")
		const input = chatTextArea.querySelector("input")! as HTMLInputElement

		await act(async () => {
			// Use fireEvent to properly trigger React's onChange handler
			fireEvent.change(input, { target: { value: "follow-up after completion" } })

			// Simulate pressing Enter to send
			fireEvent.keyDown(input, { key: "Enter", code: "Enter" })
		})

		// Verify that the message was sent as askResponse, not queued
		await waitFor(() => {
			expect(vscode.postMessage).toHaveBeenCalledWith({
				type: "askResponse",
				askResponse: "messageResponse",
				text: "follow-up after completion",
				images: [],
			})
		})

		// Verify it was NOT queued
		expect(vscode.postMessage).not.toHaveBeenCalledWith(
			expect.objectContaining({
				type: "queueMessage",
			}),
		)
	})

	it("preserves message order when messages sent during queue drain", async () => {
		const { getByTestId } = renderChatView()

		// Hydrate state with API request in progress and existing queue
		mockPostMessage({
			clineMessages: [
				{
					type: "say",
					say: "task",
					ts: Date.now() - 2000,
					text: "Initial task",
				},
				{
					type: "say",
					say: "api_req_started",
					ts: Date.now(),
					text: JSON.stringify({ apiProtocol: "anthropic" }), // No cost = still streaming
				},
			],
			messageQueue: [
				{ id: "msg1", text: "queued message 1", images: [] },
				{ id: "msg2", text: "queued message 2", images: [] },
			],
		})

		// Wait for state to be updated
		await waitFor(() => {
			expect(getByTestId("chat-textarea")).toBeInTheDocument()
		})

		// Clear message calls before simulating user input
		vi.mocked(vscode.postMessage).mockClear()

		// Simulate user sending a new message while queue has items
		const chatTextArea = getByTestId("chat-textarea")
		const input = chatTextArea.querySelector("input")! as HTMLInputElement

		await act(async () => {
			fireEvent.change(input, { target: { value: "message during queue drain" } })
			fireEvent.keyDown(input, { key: "Enter", code: "Enter" })
		})

		// Verify that the new message was queued (not sent directly) to preserve order
		await waitFor(() => {
			expect(vscode.postMessage).toHaveBeenCalledWith({
				type: "queueMessage",
				text: "message during queue drain",
				images: [],
			})
		})

		// Verify it was NOT sent as askResponse (which would break ordering)
		expect(vscode.postMessage).not.toHaveBeenCalledWith(
			expect.objectContaining({
				type: "askResponse",
				askResponse: "messageResponse",
			}),
		)
	})

	it("queues messages during command_output state instead of losing them", async () => {
		const { getByTestId } = renderChatView()

		// Hydrate state with command_output ask (Proceed While Running state)
		mockPostMessage({
			clineMessages: [
				{
					type: "say",
					say: "task",
					ts: Date.now() - 2000,
					text: "Initial task",
				},
				{
					type: "ask",
					ask: "command_output",
					ts: Date.now(),
					text: "",
					partial: false, // Non-partial so buttons are enabled
				},
			],
		})

		// Wait for state to be updated - need to allow time for React effects to propagate
		// (clineAsk state update -> clineAskRef.current update)
		await waitFor(() => {
			expect(getByTestId("chat-textarea")).toBeInTheDocument()
		})

		// Allow React effects to complete (clineAsk -> clineAskRef sync)
		await act(async () => {
			await new Promise((resolve) => setTimeout(resolve, 50))
		})

		// Clear message calls before simulating user input
		vi.mocked(vscode.postMessage).mockClear()

		// Simulate user typing and sending a message during command execution
		const chatTextArea = getByTestId("chat-textarea")
		const input = chatTextArea.querySelector("input")! as HTMLInputElement

		await act(async () => {
			fireEvent.change(input, { target: { value: "message during command execution" } })
			fireEvent.keyDown(input, { key: "Enter", code: "Enter" })
		})

		// Verify that the message was queued (not lost via terminalOperation)
		await waitFor(() => {
			expect(vscode.postMessage).toHaveBeenCalledWith({
				type: "queueMessage",
				text: "message during command execution",
				images: [],
			})
		})

		// Verify it was NOT sent as terminalOperation (which would lose the message)
		expect(vscode.postMessage).not.toHaveBeenCalledWith(
			expect.objectContaining({
				type: "terminalOperation",
			}),
		)
	})

	it("hides command approval buttons once the command ask is marked answered", async () => {
		const view = renderChatView()
		const command = { type: "ask", ask: "command", ts: 123, text: "python --version", partial: false } as const
		mockPostMessage({ clineMessages: [command] })
		await view.findByText("chat:runCommand.title")
		expect(view.getByText("chat:reject.title")).toBeInTheDocument()

		mockPostMessage({ clineMessages: [{ ...command, isAnswered: true } as any] })
		await waitFor(() => {
			expect(view.queryByText("chat:runCommand.title")).not.toBeInTheDocument()
			expect(view.queryByText("chat:reject.title")).not.toBeInTheDocument()
		})
	})
})

describe("ChatView - Context Condensing Indicator Tests", () => {
	beforeEach(() => {
		vi.clearAllMocks()
	})

	it("starts without a history item and releases input even on an immediate response", async () => {
		const view = renderChatView()
		mockPostMessage({
			currentTaskId: "task-1",
			currentTaskItem: undefined,
			clineMessages: [{ type: "say", say: "text", ts: Date.now() - 1000, text: "Initial task" }],
		})
		fireEvent.click(await view.findByText("Initial task"))
		const button = view.getByRole("button", { name: "chat:task.condenseContext" })
		act(() => {
			fireEvent.click(button)
			window.dispatchEvent(
				new MessageEvent("message", { data: { type: "condenseTaskContextResponse", text: "task-1" } }),
			)
		})
		expect(vscode.postMessage).toHaveBeenCalledWith({ type: "condenseTaskContextRequest", text: "task-1" })
		await waitFor(() =>
			expect(view.getByTestId("chat-textarea").querySelector("input")).toHaveAttribute(
				"data-sending-disabled",
				"false",
			),
		)
	})

	it("does not clear an active condense when another task completes", async () => {
		const view = renderChatView()
		mockPostMessage({
			currentTaskId: "task-1",
			clineMessages: [{ type: "say", say: "text", ts: Date.now() - 1000, text: "Initial task" }],
		})
		fireEvent.click(await view.findByText("Initial task"))
		fireEvent.click(view.getByRole("button", { name: "chat:task.condenseContext" }))
		const input = view.getByTestId("chat-textarea").querySelector("input")!
		await waitFor(() => expect(input).toHaveAttribute("data-sending-disabled", "true"))
		act(() =>
			window.dispatchEvent(
				new MessageEvent("message", { data: { type: "condenseTaskContextResponse", text: "other-task" } }),
			),
		)
		expect(input).toHaveAttribute("data-sending-disabled", "true")
		act(() =>
			window.dispatchEvent(
				new MessageEvent("message", { data: { type: "condenseTaskContextResponse", text: "task-1" } }),
			),
		)
		await waitFor(() => expect(input).toHaveAttribute("data-sending-disabled", "false"))
	})

	it("should add a condensing message to groupedMessages when isCondensing is true", async () => {
		// This test verifies that when the condenseTaskContextStarted message is received,
		// the isCondensing state is set to true and a synthetic condensing message is added
		// to the grouped messages list
		const { getByTestId, container } = renderChatView()

		// First hydrate state with an active task
		mockPostMessage({
			currentTaskId: "test-task-id",
			clineMessages: [
				{
					type: "say",
					say: "task",
					ts: Date.now() - 2000,
					text: "Initial task",
				},
				{
					type: "say",
					say: "api_req_started",
					ts: Date.now() - 1000,
					text: JSON.stringify({ apiProtocol: "anthropic" }),
				},
			],
		})

		// Wait for component to render
		await waitFor(() => {
			expect(getByTestId("chat-view")).toBeInTheDocument()
		})

		// Allow time for useEvent hook to register message listener
		await act(async () => {
			await new Promise((resolve) => setTimeout(resolve, 10))
		})

		// Dispatch a MessageEvent directly to trigger the message handler
		// This simulates the VSCode extension sending a message to the webview
		await act(async () => {
			const event = new MessageEvent("message", {
				data: {
					type: "condenseTaskContextStarted",
					text: "test-task-id",
				},
			})
			window.dispatchEvent(event)
			// Wait for React state updates
			await new Promise((resolve) => setTimeout(resolve, 0))
		})

		// Check that groupedMessages now includes a condensing message
		// With Virtuoso mocked, items render directly and we can find the ChatRow with partial condense_context message
		await waitFor(
			() => {
				const rows = container.querySelectorAll('[data-testid="chat-row"]')
				// Check for the actual message structure: partial condense_context message
				const condensingRow = Array.from(rows).find((row) => {
					const text = row.textContent || ""
					return text.includes('"say":"condense_context"') && text.includes('"partial":true')
				})
				expect(condensingRow).toBeTruthy()
			},
			{ timeout: 2000 },
		)
	})
})
