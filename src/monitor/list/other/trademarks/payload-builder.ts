import { EmbedBuilder } from "discord.js";

import config from "#data/other/trademarks/payload-config.json" with { type: "json" };
import { formatContent, type Payload } from "#utils/message.js";
import { formatDate } from "#utils/time.js";

import { type TrademarkInfo } from "./monitor.js";

export function buildTrademarkUpdatePayload(trademarkName: string, info: TrademarkInfo): Payload {
  const embed = new EmbedBuilder()
    .setColor(Number(config.color))
    .setTitle(
      formatContent(config.title, {
        TARGET: trademarkName,
      })
    )
    .setDescription(
      formatContent(config.body, {
        STATUS: info.status,
        TIMESTAMP: formatDate(info.date),
      })
    )
    .setFooter({
      text: "Trademark Monitor",
    });

  return { embeds: [embed] };
}
