import { appendFile } from "#utils/file.js";

type LogLevel = "debug" | "info" | "warn" | "error";

const LOG_PATHS = {
  debug: "./logs/debug.log",
  info: "./logs/info.log",
  warn: "./logs/warn.log",
  error: "./logs/error.log",
} as const satisfies Record<LogLevel, string>;

export function generateTraceId(): string {
  return crypto.randomUUID();
}

export function debug(origin: string, message: string, traceId: string): void {
  log("debug", origin, message, traceId);
}

export function info(origin: string, message: string, traceId: string): void {
  log("info", origin, message, traceId);
}

export function warn(origin: string, message: string, traceId: string): void {
  log("warn", origin, message, traceId);
}

export function error(origin: string, message: string, traceId: string): void {
  log("error", origin, message, traceId);
}

function log(level: LogLevel, origin: string, message: string, traceId: string): void {
  const record = JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    origin,
    message,
    traceId,
  });

  console[level](record);
  appendFile(LOG_PATHS[level], record);
}
