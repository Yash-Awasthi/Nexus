#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Stable MCP entry point for the board: `ob mcp` over stdio.
//
// OB_MCP_APPROVE=1 makes every write a two-step call confirmed by a single-use token, and
// OB_MCP_READ_ONLY=1 refuses writes; both are read by `ob` itself.
import { runOb } from "./board.mjs";

runOb(["mcp"]);
