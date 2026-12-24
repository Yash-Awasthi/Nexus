// SPDX-License-Identifier: Apache-2.0
import { type Skill } from "~/components/skills/types";

// Keep a handful of offline examples shown when the user has no skills yet
export const EXAMPLE_SKILLS: Skill[] = [
  {
    id: "sk_5",
    name: "SQL Query Builder",
    description: "Build parameterized SQL queries with a fluent API",
    language: "TypeScript",
    tags: ["database", "sql"],
    code: `type OrderDirection = "ASC" | "DESC";
type JoinType = "INNER" | "LEFT" | "RIGHT" | "FULL";

interface QueryState {
  selects: string[];
  table: string;
  joins: string[];
  conditions: string[];
  groupBys: string[];
  orderBys: string[];
  limitVal?: number;
  offsetVal?: number;
}

export class QueryBuilder {
  private state: QueryState = {
    selects: [],
    table: "",
    joins: [],
    conditions: [],
    groupBys: [],
    orderBys: [],
  };

  select(...cols: string[]): this {
    this.state.selects.push(...cols);
    return this;
  }

  from(table: string): this {
    this.state.table = table;
    return this;
  }

  join(table: string, on: string, type: JoinType = "INNER"): this {
    this.state.joins.push(\`\${type} JOIN \${table} ON \${on}\`);
    return this;
  }

  where(condition: string): this {
    this.state.conditions.push(condition);
    return this;
  }

  groupBy(...cols: string[]): this {
    this.state.groupBys.push(...cols);
    return this;
  }

  orderBy(col: string, dir: OrderDirection = "ASC"): this {
    this.state.orderBys.push(\`\${col} \${dir}\`);
    return this;
  }

  limit(n: number): this {
    this.state.limitVal = n;
    return this;
  }

  offset(n: number): this {
    this.state.offsetVal = n;
    return this;
  }

  build(): string {
    const parts: string[] = [];
    const cols = this.state.selects.length ? this.state.selects.join(", ") : "*";
    parts.push(\`SELECT \${cols} FROM \${this.state.table}\`);
    if (this.state.joins.length) parts.push(this.state.joins.join(" "));
    if (this.state.conditions.length) parts.push(\`WHERE \${this.state.conditions.join(" AND ")}\`);
    if (this.state.groupBys.length) parts.push(\`GROUP BY \${this.state.groupBys.join(", ")}\`);
    if (this.state.orderBys.length) parts.push(\`ORDER BY \${this.state.orderBys.join(", ")}\`);
    if (this.state.limitVal != null) parts.push(\`LIMIT \${this.state.limitVal}\`);
    if (this.state.offsetVal != null) parts.push(\`OFFSET \${this.state.offsetVal}\`);
    return parts.join(" ");
  }
}`,
  },
  {
    id: "sk_7",
    name: "Rate Limiter",
    description: "Token-bucket rate limiter for API request throttling with burst support",
    language: "TypeScript",
    tags: ["api", "performance", "throttle"],
    code: `interface RateLimiterOptions {
  /** Maximum tokens in the bucket */
  capacity: number;
  /** Tokens refilled per second */
  refillRate: number;
  /** Initial tokens (defaults to capacity) */
  initialTokens?: number;
}

/**
 * Token-bucket rate limiter.
 * Allows burst traffic up to \`capacity\` then throttles to \`refillRate\` req/s.
 */
export class RateLimiter {
  private tokens: number;
  private lastRefill: number;
  private readonly capacity: number;
  private readonly refillRate: number;

  constructor(options: RateLimiterOptions) {
    this.capacity = options.capacity;
    this.refillRate = options.refillRate;
    this.tokens = options.initialTokens ?? options.capacity;
    this.lastRefill = Date.now();
  }

  private refill(): void {
    const now = Date.now();
    const elapsed = (now - this.lastRefill) / 1000;
    this.tokens = Math.min(this.capacity, this.tokens + elapsed * this.refillRate);
    this.lastRefill = now;
  }

  /** Returns true and consumes a token if allowed, false otherwise */
  tryConsume(tokens = 1): boolean {
    this.refill();
    if (this.tokens >= tokens) {
      this.tokens -= tokens;
      return true;
    }
    return false;
  }

  /** Returns ms to wait before the next request is allowed */
  msUntilNext(tokens = 1): number {
    this.refill();
    if (this.tokens >= tokens) return 0;
    return Math.ceil(((tokens - this.tokens) / this.refillRate) * 1000);
  }

  /** Wrap an async function with rate limiting */
  async throttle<T>(fn: () => Promise<T>): Promise<T> {
    const wait = this.msUntilNext();
    if (wait > 0) {
      await new Promise((r) => setTimeout(r, wait));
    }
    this.tryConsume();
    return fn();
  }
}`,
  },
  {
    id: "sk_8",
    name: "CSV Processor",
    description:
      "Parse, filter, transform, and export CSV data with streaming support for large files",
    language: "Python",
    tags: ["data", "csv", "etl"],
    code: `import csv
import io
from typing import Callable, Iterator, Any
from dataclasses import dataclass


@dataclass
class CSVStats:
    row_count: int
    column_count: int
    columns: list[str]
    null_counts: dict[str, int]


def read_csv(path: str, encoding: str = "utf-8") -> list[dict[str, str]]:
    """Read a CSV file into a list of dicts."""
    with open(path, newline="", encoding=encoding) as f:
        return list(csv.DictReader(f))


def stream_csv(path: str, chunk_size: int = 1000) -> Iterator[list[dict]]:
    """Stream a large CSV in chunks to avoid memory issues."""
    with open(path, newline="", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        chunk: list[dict] = []
        for row in reader:
            chunk.append(dict(row))
            if len(chunk) >= chunk_size:
                yield chunk
                chunk = []
        if chunk:
            yield chunk


def filter_rows(
    rows: list[dict],
    predicate: Callable[[dict], bool],
) -> list[dict]:
    """Filter rows by a predicate function."""
    return [row for row in rows if predicate(row)]


def transform_column(
    rows: list[dict],
    column: str,
    fn: Callable[[str], Any],
) -> list[dict]:
    """Apply a transformation function to a single column."""
    return [{**row, column: fn(row[column])} for row in rows if column in row]


def get_stats(rows: list[dict]) -> CSVStats:
    """Compute basic statistics for the CSV dataset."""
    if not rows:
        return CSVStats(0, 0, [], {})
    columns = list(rows[0].keys())
    null_counts = {col: sum(1 for r in rows if not r.get(col)) for col in columns}
    return CSVStats(
        row_count=len(rows),
        column_count=len(columns),
        columns=columns,
        null_counts=null_counts,
    )


def write_csv(rows: list[dict], path: str) -> None:
    """Write a list of dicts to a CSV file."""
    if not rows:
        return
    with open(path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=rows[0].keys())
        writer.writeheader()
        writer.writerows(rows)


def to_csv_string(rows: list[dict]) -> str:
    """Serialize rows to a CSV string (useful for in-memory export)."""
    if not rows:
        return ""
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=rows[0].keys())
    writer.writeheader()
    writer.writerows(rows)
    return buf.getvalue()`,
  },
];
