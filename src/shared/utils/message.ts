import { DiscordAPIError, HTTPError, Message } from "discord.js";
import type { BaseMessageOptions } from "discord.js";

import { client } from "#shared/client.js";
import { asError, classifyNetworkError, HttpError, ValidationError } from "#shared/error.js";

export type Payload = BaseMessageOptions;

export type OperationResult =
  | { success: true, message: Message }
  | { success: false, error: Error };

export async function sendMessage(channelId: string, payload: Payload): Promise<OperationResult> {
  try {
    const channel = client.channels.cache.get(channelId) ?? (await client.channels.fetch(channelId));

    if (!channel) {
      return {
        success: false,
        error: new ValidationError(`Channel not found: ${channelId}`),
      };
    }

    if (!channel.isSendable()) {
      return {
        success: false,
        error: new ValidationError(`Channel not sendable: ${channelId}`),
      };
    }

    return {
      success: true,
      message: await channel.send(payload),
    };
  } catch (cause: unknown) {
    if (cause instanceof HTTPError || cause instanceof DiscordAPIError) {
      return {
        success: false,
        error: new HttpError(cause.message, cause.status, cause),
      };
    }

    return {
      success: false,
      error: classifyNetworkError(asError(cause)),
    };
  }
}

export async function editMessage(channelId: string, messageId: string, payload: Payload,): Promise<OperationResult> {
  try {
    const channel = client.channels.cache.get(channelId) ?? (await client.channels.fetch(channelId));

    if (!channel) {
      return {
        success: false,
        error: new ValidationError(`Channel not found: ${channelId}`),
      };
    }

    if (!channel.isTextBased()) {
      return {
        success: false,
        error: new ValidationError(`Channel not text-based: ${channelId}`),
      };
    }

    const message = channel.messages.cache.get(messageId) ?? (await channel.messages.fetch(messageId));

    if (!message) {
      return {
        success: false,
        error: new ValidationError(`Message not found: ${messageId}`),
      };
    }

    return {
      success: true,
      message: await message.edit(payload),
    };
  } catch (cause: unknown) {
    if (cause instanceof HTTPError || cause instanceof DiscordAPIError) {
      return {
        success: false,
        error: new HttpError(cause.message, cause.status, cause),
      };
    }

    return {
      success: false,
      error: classifyNetworkError(asError(cause)),
    };
  }
}

export function formatContent(content: string, map: Record<string, number | string | boolean>): string {
  for (const [key, value] of Object.entries(map)) {
    content = content.replaceAll(`{${key}}`, String(value));
  }

  return content;
}
