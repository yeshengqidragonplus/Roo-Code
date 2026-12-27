import { execFile } from "node:child_process"
import path from "node:path"

// Only this constant is passed to -EncodedCommand. The untrusted text is data on
// stdin, never interpolated, dot-sourced, evaluated or turned into a script block.
const parser = String.raw`
$ErrorActionPreference = 'Stop'
$source = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd()))
$tokens = $errors = $null
$ast = [Management.Automation.Language.Parser]::ParseInput($source, [ref]$tokens, [ref]$errors)
if ($errors.Count) { exit 1 }
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
foreach ($cmd in $ast.FindAll({param($n) $n -is [Management.Automation.Language.CommandAst]}, $true)) {
    $words = @(foreach ($word in $cmd.CommandElements) {
        if ($word -is [Management.Automation.Language.StringConstantExpressionAst]) { $word.Value }
        elseif ($word -is [Management.Automation.Language.CommandParameterAst]) { $word.Extent.Text }
        else { '$dynamic' }
    })
    [Console]::WriteLine((ConvertTo-Json -InputObject $words -Compress))
}
`

export function parsePowerShellCommands(source: string): Promise<string[][]> {
	const executable =
		process.platform === "win32"
			? path.join(
					process.env.SystemRoot || "C:\\Windows",
					"System32",
					"WindowsPowerShell",
					"v1.0",
					"powershell.exe",
				)
			: process.platform === "darwin"
				? "/usr/local/bin/pwsh"
				: "/usr/bin/pwsh"
	return new Promise((resolve, reject) => {
		const child = execFile(
			executable,
			[
				"-NoLogo",
				"-NoProfile",
				"-NonInteractive",
				"-EncodedCommand",
				Buffer.from(parser, "utf16le").toString("base64"),
			],
			{ windowsHide: true, timeout: 5000, maxBuffer: 1024 * 1024, encoding: "utf8" },
			(error, stdout) => {
				if (error) return reject(error)
				try {
					const rows = stdout.trim()
						? stdout
								.trim()
								.split(/\r?\n/)
								.map((line) => JSON.parse(line))
						: []
					if (!rows.every((row) => Array.isArray(row) && row.every((word) => typeof word === "string"))) {
						throw new Error("Invalid PowerShell parser output")
					}
					resolve(rows)
				} catch (e) {
					reject(e)
				}
			},
		)
		child.stdin?.on("error", reject)
		child.stdin?.end(Buffer.from(source).toString("base64"))
	})
}
