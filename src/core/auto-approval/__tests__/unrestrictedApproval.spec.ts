import { assessUnrestrictedCommand } from "../unrestrictedApproval"
import type { CommandReviewSnapshot } from "../reviewer"
import { isCommandSnapshotUnchanged } from "../reviewer"
import { prepareUnrestrictedEvidence } from "../unrestrictedEvidence"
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
	it("checks CMD loops and quoted PowerShell tails as separate commands", async () => {
		const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "qcode-cmd-"))
		try {
			await fs.mkdir(path.join(cwd, "tools"))
			const file = path.join(cwd, "tools", "sample.py")
			await fs.writeFile(file, "print(1)")
			const loop =
				"set PYTHONUTF8=1&& (for %a in (1 2 3) do @python tools/sample.py index %a 300) > result.txt 2>&1"
			const tail = `powershell -NoProfile -Command "Select-String -Path result.txt -Pattern '^target| -> ' | ForEach-Object { $_.Line }"`
			const redirected = "python -u tools/sample.py test > result.txt 2>&1 && " + tail + " 2>nul | more +0"
			for (const [text, count] of [
				[
					String.raw`dir /b /s Demo\Assets\Scripts\*.cs | findstr /v "\\Game\\" && echo === && findstr /s /m /c:"DemoSceneBuilder" Demo\Assets\Editor\*.cs 2>nul`,
					0,
				],
				[
					'powershell -NoProfile -Command "Get-Content Demo/MainScene.prefab -TotalCount 120 | Select-Object -Last 60"',
					0,
				],
				[
					'if exist output/verify.txt (powershell -NoProfile -Command "Get-Content output/verify.txt -TotalCount 60") else (echo NO_VERIFY)',
					0,
				],
				[
					'if exist Demo/Library (dir /b Demo/Library | findstr /i "Assembly-CSharp") else (echo NO_Library)',
					0,
				],
				[
					'powershell -NoProfile -Command "$l=Get-Content sample.txt; $l[400..($l.Count-1)] -join \\"`n\\" | Select-String test | ForEach-Object { $_.Line }" 2>nul | more +0',
					0,
				],
				[redirected, 1],
				[loop + " & " + tail, 1],
				[
					`set PYTHONUTF8=1&& python -c "print('test')" > result.txt 2>&1 & powershell -NoProfile -Command "Get-Content result.txt -Encoding UTF8"`,
					0,
				],
				["dir /b docs & echo === && " + tail, 0],
				["python tools/sample.py", 1],
			] as const) {
				const evidence = await prepareUnrestrictedEvidence(text, cwd)
				expect(assessUnrestrictedCommand(evidence)).toMatchObject({ allowed: true })
				expect(evidence?.scripts).toHaveLength(count)
			}
			await fs.writeFile(file, "rm x")
			expect(assessUnrestrictedCommand(await prepareUnrestrictedEvidence(redirected, cwd)).reason).toContain("rm")
			expect(
				assessUnrestrictedCommand(await prepareUnrestrictedEvidence(loop + " & " + tail, cwd)).reason,
			).toContain("rm")
			expect(
				assessUnrestrictedCommand(await prepareUnrestrictedEvidence("python tools/missing.py", cwd)).reason,
			).toContain("ENOENT")
		} finally {
			await fs.rm(cwd, { recursive: true, force: true })
		}
	}, 20000)
	it("checks 10 scripts over 512 KiB together and lists failures in input order", async () => {
		const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "qcode-batch-"))
		try {
			const names = Array.from({ length: 10 }, (_, index) => index + ".py")
			await Promise.all(names.map((name) => fs.writeFile(path.join(cwd, name), "#".repeat(60000))))
			const command = names.map((name) => "python " + name).join(" & ")
			const evidence = await prepareUnrestrictedEvidence(command, cwd)
			expect(evidence?.scripts).toHaveLength(10)
			expect(assessUnrestrictedCommand(evidence).allowed).toBe(true)
			await fs.writeFile(path.join(cwd, "8.py"), "rm x")
			const failed = await prepareUnrestrictedEvidence(command + " & python missing.py & python absent.py", cwd)
			expect(assessUnrestrictedCommand(failed).reason).toMatch(/8\.py.*rm[\s\S]*missing\.py[\s\S]*absent\.py/)
		} finally {
			await fs.rm(cwd, { recursive: true, force: true })
		}
	})

	it("checks literal script operands inside PowerShell jobs without executing the command", async () => {
		const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "qcode-jobs-"))
		try {
			await fs.writeFile(path.join(cwd, "first.py"), "print(1)")
			await fs.writeFile(path.join(cwd, "第二 个.py"), "print(2)")
			for (const command of [
				`powershell -Command "python '第二 个.py'; python first.py"`,
				`powershell -NoProfile -Command "Start-Job {python first.py}; Start-Job {python '第二 个.py'}"`,
				`powershell -Command "Start-Process -FilePath python -ArgumentList first.py; python '第二 个.py'"`,
			]) {
				const evidence = await prepareUnrestrictedEvidence(command, cwd)
				expect(assessUnrestrictedCommand(evidence)).toMatchObject({ allowed: true })
				expect(evidence?.scripts).toHaveLength(2)
			}
			const dynamic = await prepareUnrestrictedEvidence('powershell -Command "Start-Job {python $file}"', cwd)
			expect(assessUnrestrictedCommand(dynamic).allowed).toBe(false)
		} finally {
			await fs.rm(cwd, { recursive: true, force: true })
		}
	}, 15000)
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
	it("handles complex PowerShell and Python inline code without requiring script capture", async () => {
		const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "qcode-high-trust-"))
		try {
			const commands = [
				`powershell -NoProfile -Command "foreach($t in @('a','b')) { Write-Host $t }"`,
				`powershell -NoProfile -Command "[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; $env:PYTHONUTF8='1'; python -c \\"import json; sl=json.load(open('01_info/il2cpp_meta/dump/stringliteral.json',encoding='utf-8')); [print(s['value']) for s in sl if 'alv' in s['value'].lower() or 'hpg' in s['value'].lower() or 'high_value' in s['value'].lower()]\\""`,
				`cd tools && echo hello`,
			]
			for (const command of commands) {
				const evidence = await prepareUnrestrictedEvidence(command, cwd)
				expect(assessUnrestrictedCommand(evidence)).toMatchObject({ allowed: true })
				expect(evidence?.scripts).toEqual([])
			}
			expect(
				assessUnrestrictedCommand(
					await prepareUnrestrictedEvidence(`python -c "import os; os.system('rm x')"`, cwd),
				).allowed,
			).toBe(false)
			expect(
				assessUnrestrictedCommand(
					await prepareUnrestrictedEvidence(`python -c "print('git push --force')"`, cwd),
				).allowed,
			).toBe(false)
		} finally {
			await fs.rm(cwd, { recursive: true, force: true })
		}
	})
	it("captures explicit scripts, blocks unreadable scripts, and detects subsequent changes", async () => {
		const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "qcode-high-trust-"))
		try {
			await fs.writeFile(path.join(cwd, "safe.py"), "print('hello')")
			await fs.writeFile(path.join(cwd, "unsafe.py"), "import os\nos.system('rm file')")
			await fs.writeFile(path.join(cwd, "safe script.py"), "print('hello')")
			await fs.writeFile(path.join(cwd, "script-without-extension"), "print('hello')")
			await fs.mkdir(path.join(cwd, "tools"))
			await fs.writeFile(path.join(cwd, "tools", "safe.py"), "print('safe')")
			await fs.writeFile(path.join(cwd, "danger.bat"), "git push --force")
			const safe = await prepareUnrestrictedEvidence("python safe.py", cwd)
			expect(safe?.scripts).toHaveLength(1)
			expect(assessUnrestrictedCommand(safe).allowed).toBe(true)
			expect(await isCommandSnapshotUnchanged(safe!)).toBe(true)
			await fs.writeFile(path.join(cwd, "safe.py"), "print('changed')")
			expect(await isCommandSnapshotUnchanged(safe!)).toBe(false)
			const multiple = await prepareUnrestrictedEvidence("python safe.py && python unsafe.py", cwd)
			expect(multiple?.scripts).toHaveLength(2)
			expect(assessUnrestrictedCommand(multiple).reason).toContain("rm")
			const missing = await prepareUnrestrictedEvidence("python missing.py", cwd)
			expect(assessUnrestrictedCommand(missing)).toMatchObject({
				allowed: false,
				reason: expect.stringContaining("missing.py"),
			})
			expect((await prepareUnrestrictedEvidence('python "safe script.py"', cwd))?.scripts).toHaveLength(1)
			expect((await prepareUnrestrictedEvidence("python script-without-extension", cwd))?.scripts).toHaveLength(1)
			expect(
				assessUnrestrictedCommand(await prepareUnrestrictedEvidence("python missing-without-extension", cwd))
					.allowed,
			).toBe(false)
			expect(
				assessUnrestrictedCommand(
					await prepareUnrestrictedEvidence(
						`powershell -Command "python -c \\"print(1)\\"; python missing.py"`,
						cwd,
					),
				).allowed,
			).toBe(false)
			expect(
				assessUnrestrictedCommand(await prepareUnrestrictedEvidence("python --version && echo ok", cwd))
					.allowed,
			).toBe(true)
			expect(
				assessUnrestrictedCommand(await prepareUnrestrictedEvidence("cd tools && python safe.py", cwd)).allowed,
			).toBe(true)
			expect(
				assessUnrestrictedCommand(
					await prepareUnrestrictedEvidence("cd tools && cd other && python safe.py", cwd),
				).allowed,
			).toBe(false)
			expect(assessUnrestrictedCommand(await prepareUnrestrictedEvidence("cmd /c danger.bat", cwd)).allowed).toBe(
				false,
			)
		} finally {
			await fs.rm(cwd, { recursive: true, force: true })
		}
	})
})
