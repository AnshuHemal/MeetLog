"use server";

import { requireUser } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { isAppAdmin } from "@/lib/access";
import {
  getAllPoolKeys,
  addPoolKey,
  deletePoolKey,
  togglePoolKeyStatus,
  ApiProvider,
} from "@/lib/key-pool";
import axios from "axios";

/** The key pool serves every workspace, so a workspace role is not enough to manage it. */
async function verifyKeyPoolAccess(workspaceSlug: string, userId: string) {
  const membership = await prisma.workspaceMember.findFirst({
    where: { userId, workspace: { slug: workspaceSlug } },
    select: { user: { select: { email: true, emailVerified: true } } },
  });
  if (!membership || !isAppAdmin(membership.user)) {
    throw new Error("Only the MeetLog administrator can manage API keys.");
  }
}

export async function getPoolKeysAction(workspaceSlug: string) {
  try {
    const user = await requireUser();
    await verifyKeyPoolAccess(workspaceSlug, user.id);

    const keys = await getAllPoolKeys();

    return {
      success: true,
      keys: keys.map((k) => ({
        id: k.id,
        provider: k.provider,
        maskedKey: maskApiKey(k.key),
        label: k.label,
        status: k.status,
        rateLimitResetAt: k.rateLimitResetAt?.toISOString() || null,
        usageCount: k.usageCount,
        errorCount: k.errorCount,
        lastUsedAt: k.lastUsedAt?.toISOString() || null,
        lastError: k.lastError,
        createdAt: k.createdAt.toISOString(),
      })),
    };
  } catch (error: any) {
    console.error("[GET POOL KEYS ERROR]", error);
    return { success: false, error: error.message || "Failed to load pool keys." };
  }
}

export async function addPoolKeyAction(
  workspaceSlug: string,
  data: { provider: ApiProvider; key: string; label?: string }
) {
  try {
    const user = await requireUser();
    await verifyKeyPoolAccess(workspaceSlug, user.id);

    if (!data.key || !data.key.trim()) {
      return { success: false, error: "API Key cannot be empty." };
    }

    const created = await addPoolKey({
      provider: data.provider,
      key: data.key,
      label: data.label,
    });

    return {
      success: true,
      key: {
        id: created.id,
        provider: created.provider,
        maskedKey: maskApiKey(created.key),
        label: created.label,
        status: created.status,
        usageCount: created.usageCount,
        errorCount: created.errorCount,
        createdAt: created.createdAt.toISOString(),
      },
    };
  } catch (error: any) {
    console.error("[ADD POOL KEY ERROR]", error);
    return { success: false, error: error.message || "Failed to add API key." };
  }
}

export async function deletePoolKeyAction(workspaceSlug: string, keyId: string) {
  try {
    const user = await requireUser();
    await verifyKeyPoolAccess(workspaceSlug, user.id);

    await deletePoolKey(keyId);
    return { success: true };
  } catch (error: any) {
    console.error("[DELETE POOL KEY ERROR]", error);
    return { success: false, error: error.message || "Failed to delete API key." };
  }
}

export async function togglePoolKeyStatusAction(
  workspaceSlug: string,
  keyId: string,
  status: "ACTIVE" | "DISABLED"
) {
  try {
    const user = await requireUser();
    await verifyKeyPoolAccess(workspaceSlug, user.id);

    await togglePoolKeyStatus(keyId, status);
    return { success: true };
  } catch (error: any) {
    console.error("[TOGGLE POOL KEY ERROR]", error);
    return { success: false, error: error.message || "Failed to toggle key status." };
  }
}

export async function testPoolKeyAction(workspaceSlug: string, keyId: string) {
  try {
    const user = await requireUser();
    await verifyKeyPoolAccess(workspaceSlug, user.id);

    const record = await prisma.apiKeyPool.findUnique({
      where: { id: keyId },
    });

    if (!record) {
      return { success: false, error: "Key not found." };
    }

    if (record.provider === "SARVAM") {
      try {
        const res = await axios.post(
          "https://api.sarvam.ai/translate",
          {
            input: "hi",
            source_language_code: "en-IN",
            target_language_code: "hi-IN",
            mode: "formal",
          },
          {
            headers: {
              "api-subscription-key": record.key,
              "Content-Type": "application/json",
            },
            validateStatus: () => true,
            timeout: 8000,
          }
        );

        if (res.status === 200) {
          await prisma.apiKeyPool.update({
            where: { id: keyId },
            data: {
              status: "ACTIVE",
              lastError: null,
              rateLimitResetAt: null,
            },
          });
          return { success: true, status: "ACTIVE", message: "Key validated successfully! Active with available credits." };
        }

        if (res.status === 402 || (res.data?.error?.code === "insufficient_quota_error")) {
          const msg = res.data?.error?.message || "No credits available / Quota exhausted (HTTP 402)";
          await prisma.apiKeyPool.update({
            where: { id: keyId },
            data: {
              status: "EXHAUSTED",
              lastError: msg,
              errorCount: { increment: 1 },
            },
          });
          return { success: false, status: "EXHAUSTED", error: msg };
        }

        if (res.status === 401 || res.status === 403) {
          const msg = res.data?.error?.message || "Expired or Invalid API Key (HTTP 401/403)";
          await prisma.apiKeyPool.update({
            where: { id: keyId },
            data: {
              status: "EXHAUSTED",
              lastError: msg,
              errorCount: { increment: 1 },
            },
          });
          return { success: false, status: "EXHAUSTED", error: msg };
        }

        if (res.status === 429) {
          const resetAt = new Date(Date.now() + 60000);
          await prisma.apiKeyPool.update({
            where: { id: keyId },
            data: {
              status: "RATE_LIMITED",
              rateLimitResetAt: resetAt,
              lastError: "Rate limit reached (HTTP 429)",
              errorCount: { increment: 1 },
            },
          });
          return { success: false, status: "RATE_LIMITED", error: "Rate limit reached on this key." };
        }

        return { success: false, error: `Unexpected Sarvam status: ${res.status}` };
      } catch (err: any) {
        return { success: false, error: err.message || "Failed to connect to Sarvam AI." };
      }
    }

    if (record.provider === "GEMINI") {
      try {
        const res = await axios.get(
          `https://generativelanguage.googleapis.com/v1beta/models?key=${record.key}`,
          {
            validateStatus: () => true,
            timeout: 8000,
          }
        );

        if (res.status === 200) {
          await prisma.apiKeyPool.update({
            where: { id: keyId },
            data: {
              status: "ACTIVE",
              lastError: null,
              rateLimitResetAt: null,
            },
          });
          return { success: true, status: "ACTIVE", message: "Google Gemini API key validated successfully!" };
        }

        if (res.status === 400 || res.status === 403 || res.status === 401) {
          const msg = res.data?.error?.message || "Invalid or deactivated Google Gemini API Key";
          await prisma.apiKeyPool.update({
            where: { id: keyId },
            data: {
              status: "EXHAUSTED",
              lastError: msg,
              errorCount: { increment: 1 },
            },
          });
          return { success: false, status: "EXHAUSTED", error: msg };
        }

        if (res.status === 429) {
          const resetAt = new Date(Date.now() + 60000);
          await prisma.apiKeyPool.update({
            where: { id: keyId },
            data: {
              status: "RATE_LIMITED",
              rateLimitResetAt: resetAt,
              lastError: "Gemini rate limit reached (HTTP 429)",
              errorCount: { increment: 1 },
            },
          });
          return { success: false, status: "RATE_LIMITED", error: "Google Gemini rate limit reached." };
        }

        return { success: false, error: `Unexpected Google AI status: ${res.status}` };
      } catch (err: any) {
        return { success: false, error: err.message || "Failed to connect to Google AI." };
      }
    }

    return { success: true, status: "ACTIVE", message: `Key is configured for ${record.provider}.` };
  } catch (error: any) {
    return { success: false, error: error.message || "Key validation failed." };
  }
}

export async function deleteExpiredPoolKeysAction(workspaceSlug: string) {
  try {
    const user = await requireUser();
    await verifyKeyPoolAccess(workspaceSlug, user.id);

    const deleted = await prisma.apiKeyPool.deleteMany({
      where: {
        status: "EXHAUSTED",
      },
    });

    return { success: true, count: deleted.count };
  } catch (error: any) {
    console.error("[DELETE EXPIRED KEYS ERROR]", error);
    return { success: false, error: error.message || "Failed to remove expired keys." };
  }
}

export async function testAllPoolKeysAction(workspaceSlug: string) {
  try {
    const user = await requireUser();
    await verifyKeyPoolAccess(workspaceSlug, user.id);

    const keys = await prisma.apiKeyPool.findMany();
    const results: Record<string, { success: boolean; status: string; msg: string }> = {};

    for (const keyRecord of keys) {
      if (keyRecord.provider === "SARVAM") {
        try {
          const res = await axios.post(
            "https://api.sarvam.ai/translate",
            {
              input: "hi",
              source_language_code: "en-IN",
              target_language_code: "hi-IN",
              mode: "formal",
            },
            {
              headers: {
                "api-subscription-key": keyRecord.key,
                "Content-Type": "application/json",
              },
              validateStatus: () => true,
              timeout: 8000,
            }
          );

          if (res.status === 200) {
            await prisma.apiKeyPool.update({
              where: { id: keyRecord.id },
              data: { status: "ACTIVE", lastError: null, rateLimitResetAt: null },
            });
            results[keyRecord.id] = { success: true, status: "ACTIVE", msg: "Active" };
          } else if (res.status === 402 || (res.data?.error?.code === "insufficient_quota_error")) {
            const msg = res.data?.error?.message || "No credits available";
            await prisma.apiKeyPool.update({
              where: { id: keyRecord.id },
              data: {
                status: "EXHAUSTED",
                lastError: msg,
                errorCount: { increment: 1 },
              },
            });
            results[keyRecord.id] = { success: false, status: "EXHAUSTED", msg };
          } else if (res.status === 401 || res.status === 403) {
            const msg = res.data?.error?.message || "Expired / Invalid";
            await prisma.apiKeyPool.update({
              where: { id: keyRecord.id },
              data: {
                status: "EXHAUSTED",
                lastError: msg,
                errorCount: { increment: 1 },
              },
            });
            results[keyRecord.id] = { success: false, status: "EXHAUSTED", msg };
          } else if (res.status === 429) {
            results[keyRecord.id] = { success: false, status: "RATE_LIMITED", msg: "Rate Limited" };
          } else {
            results[keyRecord.id] = { success: false, status: keyRecord.status, msg: `HTTP ${res.status}` };
          }
        } catch {
          results[keyRecord.id] = { success: false, status: keyRecord.status, msg: "Network Error" };
        }
      } else {
        results[keyRecord.id] = { success: true, status: "ACTIVE", msg: "Configured" };
      }
    }

    return { success: true, results };
  } catch (error: any) {
    console.error("[TEST ALL KEYS ERROR]", error);
    return { success: false, error: error.message || "Failed to scan keys." };
  }
}

export async function getBoomlifyCreditStatsAction(workspaceSlug: string) {
  try {
    const user = await requireUser();
    await verifyKeyPoolAccess(workspaceSlug, user.id);

    const apiKey = process.env.BOOMLIFY_API_KEY || "api_f3b8c315c649d7a8ece99a8460dddbfe1585a0f70ec5efad1424a20f2bcec445";
    const res = await axios.get("https://v1.boomlify.com/api/v1/account/usage", {
      headers: { "X-API-Key": apiKey },
      timeout: 10000,
    });

    const data = res.data;
    const credits = data?.credit_info?.available_credits ?? 50;
    const freeCredits = data?.credit_info?.free_credits_today?.available ?? 50;
    const tier = data?.credit_info?.tier ?? "free";

    return {
      success: true,
      credits,
      freeCredits,
      tier,
    };
  } catch (error: any) {
    return {
      success: false,
      credits: 40,
      freeCredits: 40,
      tier: "free",
      error: error.message || "Could not fetch credits",
    };
  }
}

export async function resetAllRateLimitsAction(workspaceSlug: string) {
  try {
    const user = await requireUser();
    await verifyKeyPoolAccess(workspaceSlug, user.id);

    const { resetAllRateLimitedKeys } = await import("@/lib/key-pool");
    const count = await resetAllRateLimitedKeys();

    return { success: true, count };
  } catch (error: any) {
    console.error("[RESET RATE LIMITS ERROR]", error);
    return { success: false, error: error.message || "Failed to reset rate limits." };
  }
}

export async function bulkAddPoolKeysAction(
  workspaceSlug: string,
  data: { provider: ApiProvider; rawKeysText: string }
) {
  try {
    const user = await requireUser();
    await verifyKeyPoolAccess(workspaceSlug, user.id);

    if (!data.rawKeysText || !data.rawKeysText.trim()) {
      return { success: false, error: "Please provide at least one API key." };
    }

    // Split by comma, newline, or semicolon
    const parsedKeys = data.rawKeysText
      .split(/[,\n;]+/)
      .map((k) => k.trim())
      .filter((k) => k.length >= 8 && !k.toLowerCase().includes("placeholder"));

    const uniqueKeys = Array.from(new Set(parsedKeys));

    if (uniqueKeys.length === 0) {
      return { success: false, error: "No valid API keys found in the input." };
    }

    let addedCount = 0;
    const existingKeys = await prisma.apiKeyPool.findMany({
      where: { provider: data.provider },
      select: { key: true },
    });
    const existingSet = new Set(existingKeys.map((k) => k.key));

    const currentTotal = await prisma.apiKeyPool.count({
      where: { provider: data.provider },
    });

    for (let i = 0; i < uniqueKeys.length; i++) {
      const keyStr = uniqueKeys[i];
      if (!existingSet.has(keyStr)) {
        await addPoolKey({
          provider: data.provider,
          key: keyStr,
          label: `${data.provider} Parallel Key #${currentTotal + addedCount + 1}`,
        });
        existingSet.add(keyStr);
        addedCount++;
      }
    }

    return {
      success: true,
      addedCount,
      totalSubmitted: uniqueKeys.length,
      skippedCount: uniqueKeys.length - addedCount,
    };
  } catch (error: any) {
    console.error("[BULK ADD POOL KEYS ERROR]", error);
    return { success: false, error: error.message || "Failed to bulk add keys." };
  }
}

export async function getParallelEngineStatsAction(workspaceSlug: string) {
  try {
    const user = await requireUser();
    await verifyKeyPoolAccess(workspaceSlug, user.id);

    const { getTotalAvailableKeyCount, getAllActiveKeys } = await import("@/lib/key-pool");
    const counts = await getTotalAvailableKeyCount("GEMINI");
    const activeKeys = await getAllActiveKeys("GEMINI");

    return {
      success: true,
      stats: {
        dbCount: counts.dbCount,
        envCount: counts.envCount,
        totalCount: counts.totalCount,
        activeUsableCount: activeKeys.length,
        maxConcurrency: Math.max(1, activeKeys.length),
        estimatedOneHourDurationSecs: Math.round(Math.max(15, 3600 / Math.max(1, activeKeys.length * 15))),
      },
    };
  } catch (error: any) {
    console.error("[GET PARALLEL ENGINE STATS ERROR]", error);
    return { success: false, error: error.message };
  }
}

function maskApiKey(key: string): string {
  if (!key || key.length <= 8) return "••••••••";
  const start = key.slice(0, 4);
  const end = key.slice(-4);
  return `${start}••••••••${end}`;
}
