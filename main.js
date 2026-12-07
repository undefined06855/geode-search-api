import { $ } from "bun";

let server = Bun.serve({
    routes: {
        // TODO: wtf do i put here lol
        "/": req => {
            return new Response();
        },

        "/api/search": async req => {
            return new Response(
                JSON.stringify(
                    await (async () => {
                        let url = new URL(req.url);
                        let query = url.searchParams.get("query");

                        if (typeof query != "string") {
                            return { error: "`query` parameter was not supplied or was invalid" };
                        }

                        let regex = url.searchParams.get("regex") == "true";
                        let modID = url.searchParams.get("mod")?.replaceAll("..", ".") ?? "";
                        let glob = url.searchParams.get("glob") ?? "*.*";

                        let lines = $`
                            rg \
                                --json \
                                --context 4 \
                                --color never \
                                --no-heading \
                                --max-count 40 \
                                --threads 2 \
                                --glob ${glob} \
                                ${regex ? "" : "-F"} ${query} \
                                ${process.env["SYNCED_MODS_DIR"]}/mods/${modID}
                        `
                            .nothrow()
                            .lines();

                        let results = [];
                        let premature = false;
                        let summary = null;
                        for await (let line of lines) {
                            let json = JSON.parse(line);

                            // strip out everything before mod id on paths
                            if (json.data?.path?.text) {
                                json.data.path.text = json.data.path.text.replace(
                                    `${process.env["SYNCED_MODS_DIR"]}/mods/`,
                                    "",
                                );
                            }

                            if (json.type == "begin") {
                                results.push([json]);
                                continue;
                            }

                            if (json.type == "context" || json.type == "match") {
                                results[results.length - 1]?.push(json);
                                continue;
                            }

                            if (json.type == "end") {
                                results[results.length - 1]?.push(json);

                                if (results.length > 50) {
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

                        return { results, premature, summary };
                    })(),
                ),
                { headers: { "Content-Type": "application/json" } },
            );
        },
    },

    port: process.env["PORT"],
    development: process.env["DEVELOPMENT"] == "true",
});

console.log(`Geode search server running on port ${server.port}!`);
