// IMPORT THIS FIRST in the MCP entry file (src/mcp/server.ts).
//
// An MCP server that talks over "stdio" uses its standard OUTPUT as the protocol channel: every
// line on stdout must be a protocol message. A single stray console.log would corrupt the
// conversation and Claude Desktop would drop the connection.
//
// Our logger (and some libraries) use console.log, so we send all of it to stderr instead.
// Claude Desktop collects stderr into its MCP log files, which is exactly where we want logs.

const toStderr = (...args: unknown[]): void => console.error(...args);

console.log = toStderr;
console.info = toStderr;
console.debug = toStderr;
