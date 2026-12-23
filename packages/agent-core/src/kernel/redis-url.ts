// SPDX-License-Identifier: Apache-2.0

export interface RedisConnection {
  host: string;
  port: number;
  username?: string;
  password?: string;
  db?: number;
  tls?: Record<string, never>;
}

/** BullMQ takes connection fields, not a URL: `rediss://` has to become `tls` or it is lost. */
export function redisConnection(raw: string): RedisConnection {
  const url = new URL(raw);
  const db = parseInt(url.pathname.slice(1), 10);
  return {
    host: url.hostname,
    port: parseInt(url.port || "6379", 10),
    ...(url.username ? { username: decodeURIComponent(url.username) } : {}),
    ...(url.password ? { password: decodeURIComponent(url.password) } : {}),
    ...(db ? { db } : {}),
    ...(url.protocol === "rediss:" ? { tls: {} } : {}),
  };
}
