// A build can open a program at its address alone, in place of the start page: the one named by
// VITE_START_PROGRAM (in an .env file, or the environment it's built or served in), as if the
// address were `?data=<name>`. Any other address is as it was, so the start page is still there
// at `?join=…`, say, and other programs at their own.

/** The query to start from: `search` as it is, or for an address alone, the start program's. */
export function withStartProgram(search: string, program: string | undefined): string {
    if (search || !program) return search;
    return `?data=${encodeURIComponent(program)}`;
}
