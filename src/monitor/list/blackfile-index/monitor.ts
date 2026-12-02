import config from "#data/blackfile-index/monitor-config.json" with { type: "json" };
import state from "#data/blackfile-index/monitor-state.json" with { type: "json" };
import { getCode, isDnsError } from "#shared/error.js";
import { readJsonFile, writeJsonFile } from "#utils/file.js";
import { debug, info } from "#utils/logger.js";
import { editMessage, sendMessage } from "#utils/message.js";
import { fetchUrl } from "#utils/network.js";

import {
  buildMainPayload,
  buildWebsiteAvailablePayload,
  buildWebsiteUnavailablePayload,
} from "./payload-builder.js";

const LOG_NAME = "monitors/blackfile-index";
const MONITOR_STATE_PATH = "./data/blackfile-index/monitor-state.json";
const WEBSITE_STATE_PATH = "./data/blackfile-index/website-state.json";
const WEBSITE_URL = "https://blackfile-index.org";

export type MonitorContext = {
  timeoutMs: number;
};

type WebsiteState = {
  isAvailable: boolean;
};

export async function run(
  ctx: MonitorContext,
  time: Date,
  traceId: string,
): Promise<MonitorContext> {
  const previousState = readJsonFile<WebsiteState>(WEBSITE_STATE_PATH);
  const isWebsiteAvailable = await checkWebsiteAvailability(ctx.timeoutMs);

  if (state.messageId.length === 0) {
    await initializeMonitor(isWebsiteAvailable, config["channel-id"], traceId);
    return ctx;
  }

  if (Object.keys(previousState).length === 0) {
    writeJsonFile(WEBSITE_STATE_PATH, {
      isAvailable: isWebsiteAvailable,
    });
    debug(LOG_NAME, "Previous state not found. New one persisted.", traceId);
    return ctx;
  }

  if (previousState.isAvailable === isWebsiteAvailable) {
    return ctx;
  }

  await reportUpdate(
    isWebsiteAvailable,
    previousState.isAvailable,
    config["channel-id"],
    state.messageId,
    time,
    traceId,
  );
  writeJsonFile(WEBSITE_STATE_PATH, {
    isAvailable: isWebsiteAvailable,
  });

  return ctx;
}

async function checkWebsiteAvailability(timeoutMs: number): Promise<boolean> {
  const response = await fetchUrl(LOG_NAME, WEBSITE_URL, timeoutMs);

  if (!response.success) {
    if (isDnsError(response.error) && getCode(response.error) !== "ENOTFOUND") {
      throw response.error;
    }

    return false;
  }

  return true;
}

async function initializeMonitor(
  isWebsiteAvailable: boolean,
  channelId: string,
  traceId: string,
): Promise<void> {
  const payload = buildMainPayload(isWebsiteAvailable, "N/A");
  const message = await sendMessage(channelId, payload);

  writeJsonFile(WEBSITE_STATE_PATH, {
    isAvailable: isWebsiteAvailable,
  });

  state.messageId = message.id;
  writeJsonFile(MONITOR_STATE_PATH, state);

  debug(LOG_NAME, "Initialized.", traceId);
}

async function reportUpdate(
  isWebsiteAvailable: boolean,
  wasWebsiteAvailable: boolean,
  channelId: string,
  messageId: string,
  time: Date,
  traceId: string,
): Promise<void> {
  await editMessage(channelId, messageId, buildMainPayload(isWebsiteAvailable, time.toUTCString()));

  if (isWebsiteAvailable && !wasWebsiteAvailable) {
    await sendMessage(channelId, buildWebsiteAvailablePayload(time));

    info(LOG_NAME, "Website became available.", traceId);
  } else {
    await sendMessage(channelId, buildWebsiteUnavailablePayload(time));

    info(LOG_NAME, "Website became unavailable.", traceId);
  }
}
