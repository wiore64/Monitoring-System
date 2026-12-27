import net from "node:net";

import config from "#data/minecraft/info/monitor-config.json" with { type: "json" };
import state from "#data/minecraft/info/monitor-state.json" with { type: "json" };
import { classifyNetworkError, isDnsError, ValidationError } from "#shared/error.js";
import { readJsonFile, writeJsonFile } from "#utils/file.js";
import { debug, info } from "#utils/logger.js";
import { editMessage, sendMessage } from "#utils/message.js";
import { isInTimeRange } from "#utils/time.js";

import { buildMainPayload, buildUpdatePayload } from "./payload-builder.js";

export const schedulerHooks = {
  isRestartTime: (now: Date): boolean => {
    return isInTimeRange(config.restart.start, config.restart.end, now);
  },
};

const LOG_NAME = "monitor/minecraft/info";
const MONITOR_STATE_PATH = "./data/minecraft/info/monitor-state.json";
const SERVER_INFO_PATH = "./data/minecraft/info/server-info.json";

export type MonitorContext = {
  timeoutMs: number;
};

export type ServerInfo = {
  motd: string;
  icon: string;
  version: string;
  protocol: number;
  maxOnline: number;
  online: number;
};

type UpdatedServerInfo = {
  [K in keyof ServerInfo]?: {
    new: ServerInfo[K];
    old: ServerInfo[K];
  };
};

type FetchResult = {
  isAvailable: boolean;
  info: ServerInfo;
};

type ComparisonResult = {
  hasUpdates: boolean;
  info: UpdatedServerInfo;
};

export async function run(
  ctx: MonitorContext,
  time: Date,
  traceId: string,
): Promise<MonitorContext> {
  const oldInfo = readJsonFile<ServerInfo>(SERVER_INFO_PATH);
  const fetchResult = await fetchServerInfo(ctx.timeoutMs);

  if (state.messageId.length === 0) {
    await initializeMonitor(
      fetchResult.isAvailable,
      fetchResult.info,
      config["channel-id"],
      traceId,
    );

    return ctx;
  }

  if (Object.keys(oldInfo).length === 0) {
    writeJsonFile(SERVER_INFO_PATH, fetchResult.info);
    debug(LOG_NAME, "Old info not found. New one persisted.", traceId);
    return ctx;
  }

  if (!fetchResult.isAvailable) {
    if (!state.isOfflineReported) {
      await reportUpdate(
        fetchResult.info,
        {},
        config["channel-id"],
        state.messageId,
        time,
        traceId,
      );

      state.isOfflineReported = true;
      writeJsonFile(MONITOR_STATE_PATH, state);
    }

    return ctx;
  } else {
    if (state.isOfflineReported) {
      state.isOfflineReported = false;
      writeJsonFile(MONITOR_STATE_PATH, state);
    }
  }

  if (!oldInfo) {
    await reportUpdate(fetchResult.info, {}, config["channel-id"], state.messageId, time, traceId);

    writeJsonFile(SERVER_INFO_PATH, fetchResult.info);
    debug(LOG_NAME, "No old info was found, so new info was persisted.", traceId);

    return ctx;
  }

  const comparisonResult = compareServerInfo(oldInfo, fetchResult.info);

  if (!comparisonResult.hasUpdates) {
    return ctx;
  }

  await reportUpdate(
    fetchResult.info,
    comparisonResult.info,
    config["channel-id"],
    state.messageId,
    time,
    traceId,
  );

  writeJsonFile(SERVER_INFO_PATH, fetchResult.info);

  return ctx;
}

async function fetchServerInfo(timeoutMs: number): Promise<FetchResult> {
  return new Promise((res, rej) => {
    const socket = net.createConnection({
      host: "50.115.0.25",
      port: 25565,
    });

    socket.setNoDelay(true);
    socket.setTimeout(timeoutMs);

    let buffer = Buffer.alloc(0);
    let offset = 0;

    socket.once("connect", () => {
      const handshakePayload = Buffer.concat([
        encodeVarInt(0x00),
        encodeVarInt(-1),
        encodeString("50.115.0.25"),
        encodeUnsignedShort(25565),
        encodeVarInt(1),
      ]);
      socket.write(Buffer.concat([encodeVarInt(handshakePayload.length), handshakePayload]));

      const statusPayload = Buffer.concat([encodeVarInt(0x00)]);
      socket.write(Buffer.concat([encodeVarInt(statusPayload.length), statusPayload]));
    });

    socket.on("data", (payload: Buffer) => {
      try {
        buffer = Buffer.concat([buffer, payload]);

        if (!isPacketComplete(buffer, 0)) {
          return;
        }

        const packetLengthInfo = decodeVarInt(buffer, offset);
        offset = packetLengthInfo.offset;

        const packetId = decodeVarInt(buffer, offset);
        offset = packetId.offset;

        const stringLength = decodeVarInt(buffer, offset);
        offset = stringLength.offset;

        const textInfo = decodeString(buffer, offset, offset + stringLength.value);
        const jsonInfo = JSON.parse(textInfo);

        socket.end();

        res({
          isAvailable: true,
          info: {
            motd: jsonInfo.description,
            icon: jsonInfo.favicon?.split(",")[1] ?? config.defaults.icon,
            version: jsonInfo.version.name,
            protocol: jsonInfo.version.protocol,
            online: jsonInfo.players.online,
            maxOnline: jsonInfo.players.max,
          },
        });
      } catch (cause: unknown) {
        socket.destroy();
        rej(cause);
      }
    });

    socket.once("timeout", () => {
      socket.end();

      res({
        isAvailable: false,
        info: config.defaults.info,
      });
    });

    socket.once("error", (e: Error) => {
      socket.destroy();

      const networkError = classifyNetworkError(e);

      if (isDnsError(networkError)) {
        rej(networkError);
        return;
      }

      res({
        isAvailable: false,
        info: config.defaults.info,
      });
    });
  });
}

async function initializeMonitor(
  isAvailable: boolean,
  info: ServerInfo,
  channelId: string,
  traceId: string,
): Promise<void> {
  const result = await sendMessage(channelId, buildMainPayload(info, "N/A"));

  if (!result.success) {
    throw result.error;
  }

  if (isAvailable) {
    writeJsonFile(SERVER_INFO_PATH, info);
  } else {
    debug(LOG_NAME, "Failed to persist server info because server is down.", traceId);
  }

  state.isOfflineReported = !isAvailable;
  state.messageId = result.message.id;
  writeJsonFile(MONITOR_STATE_PATH, state);

  debug(LOG_NAME, "Initialized.", traceId);
}

function compareServerInfo(oldInfo: ServerInfo, newInfo: ServerInfo): ComparisonResult {
  const updatedInfo: UpdatedServerInfo = {};

  for (const key of Object.keys(newInfo) as (keyof ServerInfo)[]) {
    const oldValue = oldInfo[key];
    const newValue = newInfo[key];

    if (oldValue === newValue) {
      continue;
    }

    (updatedInfo as any)[key] = {
      new: newValue,
      old: oldValue,
    };
  }

  return {
    hasUpdates: Object.keys(updatedInfo).length > 0,
    info: updatedInfo,
  };
}

async function reportUpdate(
  serverInfo: ServerInfo,
  changedServerInfo: UpdatedServerInfo,
  channelId: string,
  messageId: string,
  time: Date,
  traceId: string,
): Promise<void> {
  await editMessage(channelId, messageId, buildMainPayload(serverInfo, time.toUTCString()));

  for (const [key, values] of Object.entries(changedServerInfo)) {
    if (key === "online") {
      continue;
    }

    const updatePayload = buildUpdatePayload(key as keyof ServerInfo, values.new, values.old, time);
    await sendMessage(channelId, updatePayload);

    info(LOG_NAME, `${key} updated. ${values.old} -> ${values.new}`, traceId);
  }
}

// =======================
// PACKET HANDLING HELPERS
// =======================

function encodeVarInt(value: number): Buffer {
  const out = [];

  while (true) {
    if ((value & 0x80) === 0) {
      out.push(value);
      break;
    }

    out.push((value & 0x7f) | 0x80);

    value >>>= 7;
  }

  return Buffer.from(out);
}

function encodeUnsignedShort(value: number): Buffer {
  const out = Buffer.alloc(2);
  out.writeUint16BE(value, 0);
  return out;
}

function encodeString(value: string): Buffer {
  return Buffer.concat([encodeVarInt(value.length), Buffer.from(value, "utf8")]);
}

function decodeVarInt(buffer: Buffer, offset: number): { value: number; offset: number } {
  let value = 0;
  let position = 0;

  while (true) {
    if (offset >= buffer.length) {
      return { value: NaN, offset: 0 };
    }

    const byte = buffer[offset++];
    if (byte == null) {
      return { value: NaN, offset: 0 };
    }

    value |= (byte & 0x7f) << position;

    if ((byte & 0x80) === 0) {
      break;
    }

    position += 7;

    if (position > 32) {
      throw new ValidationError("VarInt is too big.");
    }
  }

  return { value, offset };
}

function decodeString(value: Buffer, start: number, end: number): string {
  return value.toString("utf8", start, end);
}

function isPacketComplete(buffer: Buffer, offset: number): boolean {
  const packetLengthInfo = decodeVarInt(buffer, offset);

  if (Number.isNaN(packetLengthInfo.value)) {
    return false;
  }

  const packetSize = packetLengthInfo.offset + packetLengthInfo.value;

  return buffer.length >= packetSize;
}
