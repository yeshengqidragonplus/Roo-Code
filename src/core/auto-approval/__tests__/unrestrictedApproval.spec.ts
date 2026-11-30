import { assessUnrestrictedCommand } from "../unrestrictedApproval"
import { prepareReviewerEvidence, type CommandReviewSnapshot } from "../reviewer"
import fs from "fs/promises"
import os from "os"
import path from "path"

const snapshot = (command: string, source?: string): CommandReviewSnapshot => ({
	command,
	cwd: "/project",
	cwdRealPath: "/project",
	scripts: source
		? [{ scriptPath: "/project/test.py", scriptInputPath: "/project/test.py", source, sha256: "x" }]
		: [],
})

describe("high trust command checks", () => {
	it.each([
		"rm -rf data",
		"/bin/rm -f a",
		"RM.EXE a",
		"echo ok && rm x",
		"git push --force",
		"git push -uf origin main",
		"git push origin +main:main",
	])("waits on %s", (command) => {
		expect(assessUnrestrictedCommand(snapshot(command)).allowed).toBe(false)
	})
	it.each([
		"subprocess.run('rm -rf data', shell=True)",
		"git push --force-with-lease origin main",
		`subprocess.run(["git", "push", "--force"])`,
	])("checks captured script %s", (source) => {
		expect(assessUnrestrictedCommand(snapshot("python test.py", source)).allowed).toBe(false)
	})
	it.each(["python --version", "git push origin main", "python test.py", "format drive"])(
		"allows %s when capture succeeded",
		(command) => {
			expect(
				assessUnrestrictedCommand(snapshot(command, command === "python test.py" ? "print('ok')" : undefined))
					.allowed,
			).toBe(true)
		},
	)
	it("waits when script or command evidence is unavailable", () => {
		expect(assessUnrestrictedCommand(undefined).allowed).toBe(false)
		expect(
			assessUnrestrictedCommand({ ...snapshot("python test.py"), autoApprovalBlockedReason: "脚本无法读取" }),
		).toEqual({ allowed: false, reason: "脚本无法读取" })
	})
	it("allows complex inline commands without apparent script operands, but not unverified script references", () => {
		const reason = "命令包含无法可靠解析的 shell 展开、嵌套引号或语法。 必须人工检查。"
		expect(
			assessUnrestrictedCommand({
				...snapshot('powershell -Command "foreach($x in $items){ echo $x }"'),
				autoApprovalBlockedReason: reason,
			}).allowed,
		).toBe(true)
		expect(
			assessUnrestrictedCommand({
				...snapshot('powershell -Command "python task.py; echo $x"'),
				autoApprovalBlockedReason: reason,
			}).allowed,
		).toBe(false)
	})
	it("handles a complex PowerShell expression through the real evidence collector", async () => {
		const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "qcode-high-trust-"))
		try {
			const command = `powershell -NoProfile -Command "foreach($t in @('a','b')) { Write-Host $t }"`
			const evidence = await prepareReviewerEvidence(command, cwd, cwd)
			expect(assessUnrestrictedCommand(evidence).allowed).toBe(true)
		} finally {
			await fs.rm(cwd, { recursive: true, force: true })
		}
	})
})
