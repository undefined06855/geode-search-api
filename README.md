# Geode Search API

An API for searching the source code of all open-source index mods. Uses ripgrep internally and just forwards the output
along with some formatting and limiting for a [client](https://github.com/undefined06855/geode-search) to parse.

## Setup
Clone the repository and set the following environment variables:
```env
PORT=8080
DEVELOPMENT=true
SYNCED_MODS_DIR=            # A directory set up by https://github.com/undefined06855/geode-synced-mods
```

Run `bun i` to install dependencies and `bun main` to start hosting.

## Endpoints
### GET `/api/search/:query`
Searches mods for a certain query (obviously).

URL parameters are as follows:
| Option | Default | Description | ripgrep Flag Name
| :-----: | :-----: | :-----: | :-----: |
| `regex` | `false` | Whether the search should use regex | `(nothing)` or `--fixed-strings` |
| `matchWords` | `false` | Whether the search should match whole words | `--word-regexp` or `(nothing)` |
| `caseSensitive` | `false` | Whether the search should be case-sensitive | `--case-sensitive` or `--ignore-case` |
| `mod` | `(nothing)` | Filter by a certain mod ID | (adds this to the path of the searched directory) |
| `glob` | `*.*` | Filter by a file glob (e.g. `*.cpp`) | `--glob` |

### GET `/api/mod/:id`
Gets info about a certain mod. Unlike the index API, also returns index-staff specific info (for listed mods) such as the direct download link, as well as info about where the mod was downloaded from and the main branch.

---

This project was created using `bun init` in bun v1.4.4. [Bun](https://bun.com) is a fast all-in-one JavaScript runtime.
