"""
tools/ — subcommands of `reely` that are found, not registered.

A file tools/<name>.py that defines, at module level,

    HELP = "one line for `reely --help`"
    def main(argv): ...            # argv is everything after `reely <name>`; return an exit code (None means 0)

is the subcommand `reely <name> [args…]`. reely.py lists it in `--help` (it reads HELP without importing the file, so a
broken tool cannot break the command line) and imports it only when it is the command being run. A built-in subcommand
wins a name clash; files whose name starts with `_` are helpers, not tools.

The repo root is on sys.path when a tool runs, so `import build, sheet, record` works as it does in reely.py.
"""
