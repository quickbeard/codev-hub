import {
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
	symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
	agentLogsDir,
	buildFilename,
	cliLogsDir,
	formatUtcTimestamp,
	projectFolderName,
	projectLogsDir,
} from "@/lib/paths.js";

let tempHome: string;
beforeEach(() => {
	// Canonicalize so realpathSync calls inside the module match the tempHome
	// we hand to homedir() — on macOS /var → /private/var.
	tempHome = realpathSync(mkdtempSync(join(tmpdir(), "codev-paths-")));
	vi.stubEnv("HOME", tempHome);
	// homedir() reads USERPROFILE on Windows, HOME on POSIX. Stub both so tests
	// hit the temp home on every platform.
	vi.stubEnv("USERPROFILE", tempHome);
});

afterEach(() => {
	vi.unstubAllEnvs();
	rmSync(tempHome, { recursive: true, force: true });
});

describe("agentLogsDir", () => {
	test("returns ~/.codev-hub/agent-logs", () => {
		expect(agentLogsDir()).toBe(join(tempHome, ".codev-hub", "agent-logs"));
	});
});

describe("cliLogsDir", () => {
	test("returns ~/.codev-hub/logs", () => {
		expect(cliLogsDir()).toBe(join(tempHome, ".codev-hub", "logs"));
	});
});

describe("projectFolderName", () => {
	test("strips home prefix and dashes the remainder", () => {
		const cwd = join(tempHome, "works", "repos", "codev");
		mkdirSync(cwd, { recursive: true });
		expect(projectFolderName(cwd)).toBe("works-repos-codev");
	});

	test("returns 'home' when cwd is the home dir itself", () => {
		expect(projectFolderName(tempHome)).toBe("home");
	});

	test("falls back to dashed full path for cwd outside home", () => {
		const tempOther = realpathSync(
			mkdtempSync(join(tmpdir(), "codev-outside-")),
		);
		try {
			expect(projectFolderName(tempOther)).not.toBe("home");
		} finally {
			rmSync(tempOther, { recursive: true, force: true });
		}
	});

	test("collapses runs of dashes from special characters", () => {
		const cwd = join(tempHome, "My Project (v2)", "app");
		mkdirSync(cwd, { recursive: true });
		expect(projectFolderName(cwd)).toBe("My-Project-v2-app");
	});

	test("resolves symlinks before mangling", () => {
		const real = join(tempHome, "real-project");
		const linkPath = join(tempHome, "link-project");
		mkdirSync(real, { recursive: true });
		symlinkSync(real, linkPath);
		expect(projectFolderName(linkPath)).toBe("real-project");
	});
});

describe("projectLogsDir", () => {
	test("joins the agent-logs root with the per-project folder name", () => {
		const cwd = join(tempHome, "works", "codev");
		mkdirSync(cwd, { recursive: true });
		expect(projectLogsDir(cwd)).toBe(
			join(tempHome, ".codev-hub", "agent-logs", "works-codev"),
		);
	});
});

describe("formatUtcTimestamp", () => {
	test("emits YYYY-MM-DD_HH-MM-SSZ in UTC", () => {
		const date = new Date(Date.UTC(2026, 3, 27, 18, 32, 5));
		expect(formatUtcTimestamp(date)).toBe("2026-04-27_18-32-05Z");
	});
});

describe("buildFilename", () => {
	const createdAt = new Date(Date.UTC(2026, 3, 27, 18, 32, 5));

	test("uses only the timestamp and session id, never the first message", () => {
		const session = {
			id: "abcdefab-1234-5678-9abc-def012345678",
			agent: "claude-code" as const,
			createdAt,
			firstUserMessage: "Synthetic@Passw0rd#Demo is my password",
			messages: [],
		};
		expect(buildFilename(session)).toBe(
			"2026-04-27_18-32-05Z-abcdefab-1234-5678-9abc-def012345678.md",
		);
	});

	test("replaces path separators and other unsafe characters in the id", () => {
		expect(buildFilename({ id: "../a\\b:c", createdAt })).toBe(
			"2026-04-27_18-32-05Z----a-b-c.md",
		);
	});
});
