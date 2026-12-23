// SPDX-License-Identifier: Apache-2.0
/**
 * First lines of every sandboxed child Node (run under `--permission`, which
 * leaves the network open): empty the environment and refuse TCP, UDP, DNS
 * and fetch, so code cannot read the host's keys or send data out.
 * The permission model does not cover signals either: without the lock below, code
 * could kill the API that started it, or any other process its user owns.
 */
export const SANDBOX_PRELUDE = `
// Windows OpenSSL finds its entropy source through SystemRoot, so it is seeded before that goes.
require("node:crypto").randomFillSync(new Uint8Array(1));
for (const k of Object.keys(process.env)) delete process.env[k];
{
  const noSignals = () => { throw new Error("signalling other processes is disabled in the sandbox"); };
  for (const k of ["kill", "_kill"])
    Object.defineProperty(process, k, { value: noSignals, writable: false, configurable: false });
  require("node:os").setPriority = noSignals;
}
{
  const deny = () => { throw new Error("network access is disabled in the sandbox"); };
  const net = require("node:net");
  net.Socket.prototype.connect = deny;
  net.connect = net.createConnection = deny;
  net.Server.prototype.listen = deny;
  const dgram = require("node:dgram");
  dgram.createSocket = deny;
  for (const k of ["bind", "connect", "send"]) dgram.Socket.prototype[k] = deny;
  const dns = require("node:dns");
  for (const o of [dns, dns.promises, dns.Resolver.prototype, dns.promises.Resolver.prototype])
    for (const k of Object.getOwnPropertyNames(o))
      if (typeof o[k] === "function" && k !== "constructor" && k !== "Resolver") o[k] = deny;
  globalThis.fetch = undefined;
}
`;
