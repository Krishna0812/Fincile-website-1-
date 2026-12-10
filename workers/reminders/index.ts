// Cron Worker for CloseChase reminders. Pages Functions cannot run on a schedule, so this small Worker
// shares the website's D1 database and code. Deploy: npx wrangler deploy -c workers/reminders/wrangler.toml
import type { Env } from "../../functions/lib/env";
import { runReminders } from "../../functions/lib/reminders";
import { closechaseEnabled } from "../../functions/lib/org";

export default {
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    if (!closechaseEnabled(env)) return;
    ctx.waitUntil(runReminders(env).then((r) => console.log("reminders", JSON.stringify(r))));
  },
};
