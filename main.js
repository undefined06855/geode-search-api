import { $ } from "bun";

class Match {
    /** @param {string} line */
    static clean(line) {
        return line.replace(`${process.env["SYNCED_MODS_DIR"]}/mods/`, "");
    }

    /**
     * @param {any} data the "begin" data block
     */
    constructor(data) {
        /** @type {string} */
        this.path = Match.clean(data.path.text);
        /** @type {Record<string, string>} */
        this.lines = {};
        /** @type {Record<string, any>} */
        this.stats = {};

        this.match = {
            line: 0,
            start: 0,
            end: 0,
        };
    }

    /**
     * @param {string} type
     * @param {any} data
     */
    addLine(type, data) {
        switch (type) {
            case "context":
                {
                    this.lines[data.line_number] = data.lines.text;
                }
                break;

            case "match":
                {
                    this.lines[data.line_number] = data.lines.text;
                    this.match.line = data.line_number;
                    this.match.start = data.submatches[0].start;
                    this.match.end = data.submatches[0].end;
                }
                break;

            case "end":
                {
                    this.stats = data.stats;
                }
                break;
        }
    }
}

let server = Bun.serve({
    routes: {
        // TODO: wtf do i put here lol
        "/": req => {
            return new Response();
        },

        // TODO: is this okay? maybe /search/:query?
        "/search": async req => {
            return new Response(
                JSON.stringify(
                    await (async () => {
                        let url = new URL(req.url);
                        let query = url.searchParams.get("query");

                        if (typeof query != "string") {
                            return { error: "`query` parameter was not supplied or was invalid" };
                        }

                        // TODO: this is kinda bad (no timeout, slow etc)
                        // switch to Bun.spawn, kill after a timeout and parse per-line while it's streaming to stdout..?
                        let { stdout, stderr, exitCode } = await $`
                            rg \
                                --json \
                                --context 4 \
                                --color never \
                                --no-heading \
                                --max-count 40 \
                                --threads 2 \
                                -F ${query} \
                                ${process.env["SYNCED_MODS_DIR"]}/mods
                        `
                            .nothrow()
                            .quiet();

                        // 2 is for err, 1 and 0 are for no matches and matches
                        if (exitCode == 2 && stderr.toString().trim() != "") {
                            console.warn(`Non zero exit code (${exitCode}) from ripgrep!!`);
                            console.warn(stdout.toString());
                            console.warn(stderr.toString());
                            return { error: `non-zero exit code ${exitCode} from ripgrep, please check logs` };
                        }

                        let lines = stdout
                            .toString()
                            .split("\n")
                            .filter(line => line.trim() != "")
                            .map(line => JSON.parse(line));

                        // lines is a list of objects which all have a type key
                        // type goes from begin, context, ..., context, match, context, ..., context, end
                        // then ending with a summary block

                        /** @type {Array<Match>} */
                        let results = [];
                        let summary = {};
                        for (let line of lines) {
                            if (line.type == "summary") {
                                summary = line;
                                break;
                            }

                            if (line.type == "begin") {
                                results.push(new Match(line.data));
                                continue;
                            }

                            results[results.length - 1]?.addLine(line.type, line.data);
                        }

                        return { results, summary };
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
