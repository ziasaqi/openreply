/**
 * Binds the flow engine to the real world: Prisma, the Instagram senders and
 * the BullMQ queue. The worker calls these four functions.
 *
 * Every entry point is safe to call for any event: it returns quietly when the
 * account has no live flows, and never throws into the campaign code around it.
 */

import { prisma } from "@/lib/db/client";
import {
  getDMQueue,
  FLOW_STEP_JOB_NAME,
  type ProcessCommentJob,
  type ProcessFlowStepJob,
  type ProcessMessageJob,
  type ProcessPostbackJob,
} from "@/lib/queue/client";
import { createInstagramContext, hasInstagramCredentials } from "@/lib/instagram/context";
import { sendCommentReply, sendFlowMessage } from "@/lib/instagram/send-messages";
import { getUserFollowStatus } from "@/lib/instagram/read-analytics";
import { checkRateLimit, incrementDMCounter } from "@/lib/utils/rate-limiter";
import {
  handleButtonTap,
  handleIncomingMessage,
  resumeStep,
  startFromComment,
  type FlowDeps,
} from "./engine";
import { isFlowPayload } from "./graph";
import { loadLiveFlows, prismaFlowStore, touchContact } from "./store";

// After someone taps "I'm following" and Instagram still says no, look again
// every few seconds (~15 s in all) so a real new follow is caught quickly and
// someone who didn't follow hears back fast. Override with
// FLOW_FOLLOW_RECHECK_DELAYS_MS (comma-separated ms between checks).
const FOLLOW_RECHECK_DELAYS_MS = (process.env.FLOW_FOLLOW_RECHECK_DELAYS_MS ?? "2500,2500,3000,3000,4000")
  .split(",")
  .map(Number)
  .filter((ms) => ms > 0);

type AccountRow = NonNullable<Awaited<ReturnType<typeof findAccount>>>;

async function findAccount(instagramId: string, connectionId?: string) {
  return prisma.instagramAccount.findFirst({
    where: { instagramId, ...(connectionId ? { id: connectionId } : {}) },
  });
}

function log(message: string, error?: unknown) {
  const detail = error instanceof Error ? error.message : error ? String(error) : "";
  console.error(`[Flows] ${message}${detail ? `: ${detail}` : ""}`);
}

async function depsFor(account: AccountRow, operationId: string): Promise<FlowDeps> {
  const context = await createInstagramContext(account, operationId);
  return {
    store: prismaFlowStore,
    now: () => new Date(),
    random: Math.random,
    followRecheckDelaysMs: FOLLOW_RECHECK_DELAYS_MS,
    async schedule(job, delayMs) {
      await getDMQueue().add(FLOW_STEP_JOB_NAME, job, {
        delay: Math.max(0, delayMs),
        jobId: `flowstep_${job.runId}_${job.nodeId}_${job.mode}_${job.attempt ?? 0}_${Date.now()}`,
        attempts: 1,
      });
    },
    messenger: {
      async send({ recipient, text, buttons }) {
        await sendFlowMessage({
          context,
          instagramAccountId: account.instagramId,
          recipient,
          text,
          buttons,
        });
        if ("commentId" in recipient) {
          await incrementDMCounter(account.instagramId).catch(() => {});
        }
      },
      async publicReply({ commentId, postId, text }) {
        await sendCommentReply({ context, commentId, postId, message: text });
      },
      async followStatus(userId) {
        return getUserFollowStatus({ context, recipientId: userId });
      },
    },
  };
}

/**
 * A comment arrived. Starts a matching live flow unless a campaign already
 * used the comment's one private reply. Returns true when a flow took it.
 */
export async function runFlowsForComment(
  job: ProcessCommentJob,
  options: { privateReplyTaken: boolean }
): Promise<boolean> {
  try {
    const account = await findAccount(job.instagramAccountId, job.accountConnectionId);
    if (!account || !hasInstagramCredentials(account)) return false;
    const flows = await loadLiveFlows(account.id);
    if (flows.length === 0) return false;

    const contact = await touchContact({
      workspaceId: account.workspaceId,
      instagramAccountId: account.id,
      igsid: job.commenterId,
      username: job.commenterName,
    });
    if (options.privateReplyTaken) return false;

    const rate = await checkRateLimit(account.instagramId);
    if (!rate.allowed) {
      log(`Hourly DM cap reached for ${account.username}; comment ${job.commentId} not automated`);
      return false;
    }

    const deps = await depsFor(account, `flow-comment:${job.commentId}`);
    const started = await startFromComment(deps, {
      flows,
      contact,
      commentId: job.commentId,
      commentText: job.commentText,
      mediaId: job.mediaId,
      originalMediaId: job.originalMediaId,
    });
    return started !== null;
  } catch (error) {
    log("Comment handling failed", error);
    return false;
  }
}

/** A DM arrived. True when a flow answered it (campaigns should then stay quiet). */
export async function runFlowsForMessage(job: ProcessMessageJob): Promise<boolean> {
  try {
    const account = await findAccount(job.instagramAccountId, job.accountConnectionId);
    if (!account || !hasInstagramCredentials(account)) return false;
    const contact = await touchContact({
      workspaceId: account.workspaceId,
      instagramAccountId: account.id,
      igsid: job.senderId,
      inbound: true,
    });
    const flows = await loadLiveFlows(account.id);
    const deps = await depsFor(account, `flow-message:${job.messageId}`);
    return await handleIncomingMessage(deps, {
      flows,
      contact,
      messageId: job.messageId,
      text: job.messageText,
    });
  } catch (error) {
    log("Message handling failed", error);
    return false;
  }
}

/** A button was tapped. True when it belonged to a flow. */
export async function runFlowsForPostback(job: ProcessPostbackJob): Promise<boolean> {
  if (!isFlowPayload(job.payload)) return false;
  try {
    const account = await findAccount(job.instagramAccountId, job.accountConnectionId);
    if (!account || !hasInstagramCredentials(account)) return true;
    await touchContact({
      workspaceId: account.workspaceId,
      instagramAccountId: account.id,
      igsid: job.userId,
      inbound: true,
    });
    const deps = await depsFor(account, `flow-tap:${job.mid ?? job.payload}`);
    await handleButtonTap(deps, { payload: job.payload, senderIgsid: job.userId });
  } catch (error) {
    log("Button tap handling failed", error);
  }
  return true;
}

/** A delayed step is due. */
export async function runFlowStep(job: ProcessFlowStepJob): Promise<void> {
  try {
    const run = await prisma.flowRun.findUnique({
      where: { id: job.runId },
      select: { flow: { select: { instagramAccount: true } } },
    });
    const account = run?.flow.instagramAccount;
    if (!account || !hasInstagramCredentials(account)) return;
    const deps = await depsFor(account, `flow-step:${job.runId}:${job.nodeId}:${job.attempt ?? 0}`);
    await resumeStep(deps, job);
  } catch (error) {
    log("Delayed step failed", error);
  }
}
