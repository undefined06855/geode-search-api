import * as fs from "fs/promises";
import * as readline from "readline/promises";
import * as stream from "stream";

class Result {
    /**
     * @param {any} data
     */
    constructor(data) {
        this.path = data.path.text;
        this.lineStart = 0;

        /** @type {Array<{ line: number, start: number, end: number, text: string }>} */
        this.matches = [];

        this.lines = "";
    }

    /**
     * @param {any} data
     */
    addMatch(data) {
        this.matches.push({
            line: data.line_number,
            start: data.submatches[0].start,
            end: data.submatches[0].end,
            text: data.submatches[0].match.text
        });
    }

    /**
     * @param {any} data
     */
    addLine(data) {
        if (this.lineStart == 0) this.lineStart = data.line_number;
        this.lines += data.lines.text;
    }
};

const headers = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*"
}

let server = Bun.serve({
    routes: {
        "/api/mod/:id": async req => {
            return new Response(JSON.stringify(await (async () => {
                let file = Bun.file(`${process.env["SYNCED_MODS_DIR"]}/data/${req.params.id}.json`);
                if (!await file.exists()) {
                    return { error: `mod ${req.params.id} not found` };
                }

                let ext = Bun.file(`${process.env["SYNCED_MODS_DIR"]}/data/${req.params.id}.ext.json`);

                return {
                    ...await file.json(),
                    ...await ext.json()
                };
            })()), { headers });
        },

        "/api/search/:query": async req => {
            return new Response(JSON.stringify(await (async () => {
                let url = new URL(req.url);
                let regex = url.searchParams.get("regex") == "true";
                let matchWords = url.searchParams.get("matchWords") == "true";
                let caseSensitive = url.searchParams.get("caseSensitive") == "true";
                let glob = url.searchParams.get("glob") ?? "*.*";

                let modID = url.searchParams.get("mod");
                if (modID && !(await fs.readdir(`${process.env["SYNCED_MODS_DIR"]}/mods`)).includes(modID)) {
                    return { error: `mod ${modID} not found` };
                }
                modID ??= "";

                let proc = Bun.spawn([
                    "rg",
                    "--json",
                    "--context", "4",
                    "--color", "never",
                    "--no-heading",
                    "--max-count", "20",
                    "--max-filesize", "1M",
                    "--threads", "2",
                    "--glob", glob,
                    caseSensitive ? "--case-sensitive" : "--ignore-case",
                    ...(regex ? [] : ["--fixed-strings"]),
                    ...(matchWords ? ["--word-regexp"] : []),
                    "-e", req.params.query,
                    "--",
                    `${process.env["SYNCED_MODS_DIR"]}/mods/${modID}`
                ], {
                    stdout: "pipe",
                    stderr: "pipe",

                    // quit on either request cancel or 6s (til abortsignal.any)
                    signal: AbortSignal.any([ req.signal, AbortSignal.timeout(2500) ])
                });

                /** @type {Array<Result>} */
                let results = [];
                let premature = false;
                let summary = null;

                let reader = readline.createInterface({
                    input: stream.Readable.from(proc.stdout)
                });

                try {
                    for await (let line of reader) {
                        if (line.trim() == "\n") continue;
                        let json = JSON.parse(line);

                        // strip out everything before mod id on paths
                        if (json.data?.path?.text) {
                            json.data.path.text = json.data.path.text.replace(`${process.env["SYNCED_MODS_DIR"]}/mods/`, "");
                        }

                        if (json.type == "begin") {
                            results.push(new Result(json.data));
                            continue;
                        }

                        if (json.type == "context") {
                            results[results.length - 1]?.addLine(json.data);
                            continue;
                        }

                        if (json.type == "match") {
                            results[results.length - 1]?.addMatch(json.data);
                            results[results.length - 1]?.addLine(json.data);
                        }

                        if (json.type == "end") {
                            if (results.length > 100) {
                                premature = true;
                                break;
                            }

                            continue;
                        }

                        if (json.type == "summary") {
                            summary = json.data;
                            break;
                        }
                    }
                } catch(err) {
                    // process timed out
                    premature = true;
                } finally {
                    proc.kill();
                }

                return {
                    results,
                    premature,
                    summary,
                    exitCode: await proc.exited,
                    stderr: await proc.stderr.text()
                };
            })()), { headers });
        },
    },

    port: process.env["PORT"],
    development: process.env["DEVELOPMENT"] == "true"
});

console.log(`Geode search server running on port ${server.port}!`);
