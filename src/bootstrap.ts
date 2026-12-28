import { client } from "#shared/client.js";
import { createDirectory } from "#utils/file.js";
import { info, generateTraceId } from "#utils/logger.js";

import { CONFIG } from "./config.js";

const LOG_NAME = "Bootstrap";

async function run(): Promise<void> {
  const traceId = generateTraceId();

  // Ensures these directories exist.
  createDirectory("./data");
  createDirectory("./logs");

  info(LOG_NAME, "Starting...", traceId);

  await client.login(CONFIG.botToken);

  (await import("#monitor/scheduler-service.js")).initialize(traceId);

  info(LOG_NAME, "Ready!", traceId);
}

run();
