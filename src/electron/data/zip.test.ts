import fs from "fs"
import os from "os"
import path from "path"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

vi.mock("../IPC/main", () => ({ sendToMain: () => null }))
vi.mock("../utils/files", () => ({ createFolder: () => null, getExtension: (name: string) => path.extname(name).slice(1) }))

import { compressToZip, decompressZip } from "./zip"

describe("compressToZip", () => {
    let folder = ""
    beforeAll(() => (folder = fs.mkdtempSync(path.join(os.tmpdir(), "zip-"))))
    afterAll(() => fs.rmSync(folder, { recursive: true }))

    it("skips config files that were never created", async () => {
        const themes = path.join(folder, "themes.json")
        fs.writeFileSync(themes, "{}")
        const zip = path.join(folder, "backup.zip")

        await compressToZip([{ name: "EVENTS.json", filePath: path.join(folder, "events.json") }, { name: "THEMES.json", filePath: themes }], zip)

        expect((await decompressZip([zip])).map((file) => file.name)).toEqual(["THEMES.json"])
    })

    it("rejects instead of crashing when an entry can't be read as a file", async () => {
        await expect(compressToZip([{ name: "folder", filePath: folder }], path.join(folder, "bad.zip"))).rejects.toThrow("not a file")
    })
})
