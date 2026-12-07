import * as fs from "fs/promises";
import * as readline from "readline/promises";
import * as stream from "stream";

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
            })()), { headers: { "Content-Type": "application/json" } });
        },

        "/api/search/:query": async req => {
            return new Response(JSON.stringify(await (async () => {
                let url = new URL(req.url);
                let regex = url.searchParams.get("regex") == "true";
                let caseInsensitive = url.searchParams.get("caseInsensitive") == "true";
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
                    caseInsensitive ? "--ignore-case" : "--case-sensitive",
                    ...(regex ? [] : ["--fixed-strings"]),
                    "-e", req.params.query,
                    "--",
                    `${process.env["SYNCED_MODS_DIR"]}/mods/${modID}`
                ], {
                    stdout: "pipe",
                    stderr: "pipe",

                    // quit on either request cancel or 6s (til abortsignal.any)
                    signal: AbortSignal.any([ req.signal, AbortSignal.timeout(6000) ])
                });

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
                            results.push([ json ]);
                            continue;
                        }

                        if (json.type == "context" || json.type == "match") {
                            results[results.length - 1]?.push(json);
                            continue;
                        }

                        if (json.type == "end") {
                            results[results.length - 1]?.push(json);

                            if (results.length > 60) {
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
            })()), { headers: { "Content-Type": "application/json" } });
        },
    },

    port: process.env["PORT"],
    development: process.env["DEVELOPMENT"] == "true",
});

console.log(`Geode search server running on port ${server.port}!`);
