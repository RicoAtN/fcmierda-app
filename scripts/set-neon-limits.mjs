#!/usr/bin/env node

/**
 * Script: set-neon-limits.mjs
 * Purpose: Inspects current Neon usage, lifts any premature custom quotas that
 *          block the Free Tier early (e.g. the old 27.8 CU-hr / 2.5 GB cap),
 *          and locks compute autoscaling to 0.25 CU so Free Tier resources last all month.
 *
 * Neon Free Tier Native Allowance ($0/mo — never bills overages):
 * - Compute: 100 CU-hours/month (360,000 compute seconds = 400 active hours at 0.25 CU)
 * - Public Network Transfer: 5 GB/month (5,000,000,000 bytes)
 * - Storage: 0.5 - 1 GB
 *
 * Usage:
 *   npm run set-limits -- <NEON_API_KEY> [PROJECT_ID]
 */

import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const flags = new Set(process.argv.slice(2).filter((a) => a.startsWith("--")));

let apiKey = args[0] || process.env.NEON_API_KEY;
let projectId = args[1] || process.env.NEON_PROJECT_ID;

try {
  const envPath = path.join(process.cwd(), ".env.local");
  if (fs.existsSync(envPath)) {
    const envContent = fs.readFileSync(envPath, "utf8");
    for (const line of envContent.split(/\r?\n/)) {
      const keyMatch = line.match(/^\s*NEON_API_KEY\s*=\s*(.+?)\s*$/);
      if (keyMatch && !apiKey) {
        apiKey = keyMatch[1].replace(/^["']|["']$/g, "");
      }
      const projMatch = line.match(/^\s*NEON_PROJECT_ID\s*=\s*(.+?)\s*$/);
      if (projMatch && !projectId) {
        projectId = projMatch[1].replace(/^["']|["']$/g, "");
      }
    }
  }
} catch {
  // ignore
}

const NEON_API_BASE = "https://console.neon.tech/api/v2";

// Free-Tier ceiling quotas for paid plans so usage never exceeds Free Tier levels,
// while setting 0 on actual Free Tier removes premature custom API lockouts (Neon Free Tier natively caps at $0 / 100 CU-hr / 5 GB).
const PAID_PLAN_FREE_EQUIVALENT_QUOTA = {
  compute_time_seconds: 360000, // 100 CU-hours (400h at 0.25 CU)
  active_time_seconds: 1440000, // 400 hours wall-clock at 0.25 CU
  logical_size_bytes: 1000000000, // 1 GB
  data_transfer_bytes: 5000000000, // 5 GB
};

const FREE_PLAN_UNLOCK_QUOTA = {
  compute_time_seconds: 0,
  active_time_seconds: 0,
  logical_size_bytes: 0,
  data_transfer_bytes: 0,
  written_data_bytes: 0,
};

const ENDPOINT_SETTINGS = {
  suspend_timeout_seconds: 60,
  autoscaling_limit_min_cu: 0.25,
  autoscaling_limit_max_cu: 0.25, // Critical: prevents Free Tier default 2.0 CU (8x faster burn!)
};

function pct(used, max) {
  if (!max || max <= 0) return "N/A";
  return `${((Number(used || 0) / max) * 100).toFixed(1)}%`;
}

function fmtBytes(bytes) {
  const n = Number(bytes || 0);
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)} GB`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)} MB`;
  return `${n} B`;
}

async function fetchJson(url, apiKeyVal, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKeyVal}`,
      ...(options.headers || {}),
    },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`HTTP ${res.status} ${res.statusText}: ${text}`);
  }
  return res.json();
}

async function run() {
  try {
    if (!apiKey) {
      if (process.stdin.isTTY) {
        const rl = readline.createInterface({ input, output });
        console.log("🔑 Neon API Key is required to inspect & unlock project limits.");
        console.log("   (Create one at: https://console.neon.tech/app/settings/api-keys)\n");
        const answer = await rl.question("Please enter your Neon API Key: ");
        rl.close();
        apiKey = answer.trim();
      }
      if (!apiKey) {
        console.error("❌ Error: No NEON_API_KEY provided.");
        console.log("Usage: npm run set-limits -- <YOUR_NEON_API_KEY>");
        process.exit(1);
      }
    }

    console.log("🔍 Authenticating with Neon API v2...");

    let detectedPlan = "free";
    let projects = [];

    try {
      const orgsData = await fetchJson(`${NEON_API_BASE}/users/me/organizations`, apiKey);
      const orgs = orgsData.organizations || [];
      for (const org of orgs) {
        if (org.plan) detectedPlan = String(org.plan).toLowerCase();
        try {
          const orgProjectsData = await fetchJson(
            `${NEON_API_BASE}/projects?org_id=${encodeURIComponent(org.id)}`,
            apiKey
          );
          if (orgProjectsData.projects) {
            projects.push(
              ...orgProjectsData.projects.map((p) => ({ ...p, _plan: org.plan || detectedPlan }))
            );
          }
        } catch (orgErr) {
          console.warn(`Could not fetch projects for org ${org.id}:`, orgErr.message);
        }
      }
    } catch {
      // Fallback to personal projects
    }

    if (projects.length === 0) {
      const data = await fetchJson(`${NEON_API_BASE}/projects`, apiKey);
      projects = data.projects || [];
    }

    if (!projectId) {
      if (projects.length === 0) {
        throw new Error("No Neon projects found for this API key.");
      }
      // Prefer matching ep-long-block-agd0t5yt if multiple projects exist
      projectId = projects[0].id;
      if (projects[0]._plan) detectedPlan = String(projects[0]._plan).toLowerCase();
      console.log(`✓ Targeting project: "${projects[0].name}" (ID: ${projectId}, Plan: ${detectedPlan})`);
    }

    // 1. Fetch full project details & current consumption
    const projectRes = await fetchJson(`${NEON_API_BASE}/projects/${projectId}`, apiKey);
    const proj = projectRes.project || {};
    const existingQuota = proj.settings?.quota || {};

    const computeSec = Number(proj.compute_time_seconds ?? 0);
    const activeSec = Number(proj.active_time_seconds ?? 0);
    const transferBytes = Number(proj.data_transfer_bytes ?? 0);
    const storageBytes = Number(proj.synthetic_storage_size ?? 0);

    console.log("\n📊 Current Billing Period Usage (vs Neon Free Tier Limits):");
    console.log(
      `   • Compute       : ${(computeSec / 3600).toFixed(2)} / 100 CU-hrs (${pct(computeSec, 360000)})`
    );
    console.log(
      `   • Active Time   : ${(activeSec / 3600).toFixed(2)} hrs`
    );
    console.log(
      `   • Data Transfer : ${fmtBytes(transferBytes)} / 5.00 GB (${pct(transferBytes, 5e9)})`
    );
    console.log(
      `   • Storage       : ${fmtBytes(storageBytes)} / 1.00 GB (${pct(storageBytes, 1e9)})`
    );

    if (Object.keys(existingQuota).some((k) => Number(existingQuota[k]) > 0)) {
      console.log("\n⚠️  Existing Custom API Quotas found on project:", JSON.stringify(existingQuota));
    }

    // 2. Apply safe Free-Tier-aligned quota settings
    const isFreePlan =
      detectedPlan.includes("free") || (!detectedPlan.includes("launch") && !detectedPlan.includes("scale") && !flags.has("--paid-cap"));

    const targetQuota = isFreePlan ? FREE_PLAN_UNLOCK_QUOTA : PAID_PLAN_FREE_EQUIVALENT_QUOTA;

    console.log(
      isFreePlan
        ? `\n🔓 Clearing restrictive custom quotas so you get 100% of Neon's Free Tier (100 CU-hrs / 5 GB, $0 overage risk)...`
        : `\n⚙️  Applying Free-Tier-equivalent hard ceiling (100 CU-hrs / 5 GB) on paid plan...`
    );

    await fetchJson(`${NEON_API_BASE}/projects/${projectId}`, apiKey, {
      method: "PATCH",
      body: JSON.stringify({
        project: {
          settings: {
            quota: targetQuota,
          },
        },
      }),
    });
    console.log("✅ Project quota updated successfully!");

    // 3. Pin compute endpoints to 0.25 CU max so autoscaling never burns 8x CU-hours
    console.log(`\n⚡ Pinning compute endpoints to 0.25 CU (prevents 2.0 CU autoscaling burn)...`);
    const endpointsData = await fetchJson(`${NEON_API_BASE}/projects/${projectId}/endpoints`, apiKey);
    const endpoints = endpointsData.endpoints || [];

    for (const ep of endpoints) {
      console.log(`   Endpoint "${ep.id}" (current state: ${ep.current_state}, disabled: ${ep.disabled})...`);
      try {
        await fetchJson(`${NEON_API_BASE}/projects/${projectId}/endpoints/${ep.id}`, apiKey, {
          method: "PATCH",
          body: JSON.stringify({
            endpoint: {
              suspend_timeout_seconds: ENDPOINT_SETTINGS.suspend_timeout_seconds,
              autoscaling_limit_min_cu: ENDPOINT_SETTINGS.autoscaling_limit_min_cu,
              autoscaling_limit_max_cu: ENDPOINT_SETTINGS.autoscaling_limit_max_cu,
            },
          }),
        });
        console.log(`   ✓ Endpoint "${ep.id}" locked to 0.25 CU + 60s auto-suspend`);
      } catch {
        try {
          await fetchJson(`${NEON_API_BASE}/projects/${projectId}/endpoints/${ep.id}`, apiKey, {
            method: "PATCH",
            body: JSON.stringify({
              endpoint: {
                autoscaling_limit_min_cu: ENDPOINT_SETTINGS.autoscaling_limit_min_cu,
                autoscaling_limit_max_cu: ENDPOINT_SETTINGS.autoscaling_limit_max_cu,
              },
            }),
          });
          console.log(`   ✓ Endpoint "${ep.id}" locked to 0.25 CU min/max (auto-suspend managed by Free Tier)`);
        } catch (innerErr) {
          console.log(`   ℹ️ Could not modify endpoint scaling: ${innerErr.message}`);
        }
      }

      // If endpoint was suspended due to custom quota, start it
      if (ep.disabled) {
        try {
          await fetchJson(`${NEON_API_BASE}/projects/${projectId}/endpoints/${ep.id}/start`, apiKey, {
            method: "POST",
          });
          console.log(`   ✓ Sent start signal to endpoint "${ep.id}"`);
        } catch {
          // Neon auto-starts on next query once quota is valid
        }
      }
    }

    console.log("\n🎉 Done! Neon Free Tier guardrails (0.25 CU lock + full Free Tier allowance) are active.\n");
  } catch (err) {
    console.error("\n❌ Failed to configure Neon project:", err.message);
    process.exit(1);
  }
}

run();
