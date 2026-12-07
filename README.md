# Geode Search API

An API for searching the source code of all open-source index mods. Uses ripgrep internally and just forwards the output
along with some formatting and limiting for a [client](https://github.com/undefined06855/geode-search) to parse.

Clone the repository and set the following environment variables:
```env
PORT=8080
DEVELOPMENT=true
SYNCED_MODS_DIR=            # A directory set up by https://github.com/undefined06855/geode-synced-mods
```

Run `bun i` to install dependencies and `bun main` to start hosting.

---

This project was created using `bun init` in bun v1.4.4. [Bun](https://bun.com) is a fast all-in-one JavaScript runtime.
