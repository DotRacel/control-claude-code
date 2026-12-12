/**
 * profiles.ts — version-profiled injection surface.
 *
 * The locators in anchors.ts absorb a claude release's minified-NAME churn at runtime, but not a
 * change to a guard's CODE SHAPE (e.g. 2.1.238 merging two trusted-device functions into one).
 * A PROFILE bundles the gate set that matches a version range; `selectProfile` picks one from the
 * claude version detected at launch.
 *
 * Selection is DELIBERATELY OPTIMISTIC and never throws: an unknown-newer claude gets the newest
 * profile, an unknown-older claude gets the oldest, and either way the locator run that follows
 * reports exactly which gate (if any) failed to match — a bad guess degrades to a loud, specific
 * miss, not a silent wrong-rebind. So we always try to inject rather than refuse on the version
 * number alone unless the release is known to lack inspector support.
 *
 * When a future release drifts a gate, the CI matrix (injection-compat) goes red on that version;
 * the fix is to add a gate variant in anchors.ts and a new profile entry here.
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  type GateSpec,
  type InteractiveGateSpec,
  headlessGates,
  GATE_DISPATCH_OAUTH,
  GATE_DISPATCH_POLICY,
  GATE_DISPATCH_OAUTH_SPLIT,
  GATE_DISPATCH_POLICY_SPLIT,
  GATE_DISPATCH_TRUST_LEGACY,
  GATE_DISPATCH_TRUST_PREFLIGHT,
  GATE_DISPATCH_TRUST_SPLIT,
  GATE_BRIDGEMAIN_TOKENURL_SYNC,
  GATE_BRIDGEMAIN_TOKENURL_ASYNC,
  INTERACTIVE_GATES,
  INTERACTIVE_GATES_QR_RENDERER,
  INTERACTIVE_GATES_POLICY_WRAPPER,
  INTERACTIVE_GATES_POLICY_GUARDED_WRAPPER,
} from './anchors.ts';

export interface InjectionProfile {
  /** Stable id for logs/reports. */
  id: string;
  /** Inclusive minimum claude version this profile targets (semver "x.y.z"). */
  since: string;
  /** Highest version actually measured green (for exact-vs-optimistic logging). Optional. */
  verifiedThrough?: string;
  /** Headless `remote-control` gates. */
  gates: GateSpec[];
  /** Interactive `/rc` gates. */
  interactiveGates: InteractiveGateSpec[];
}

/**
 * Profiles, ORDER-INDEPENDENT (selectProfile sorts by `since`). Add newest-drift profiles here.
 *
 * Only STRUCTURAL drift earns a profile. A guard that merely gained a parameter, or moved further
 * from its window anchor, is absorbed by widening the gate in anchors.ts — one gate then keeps
 * covering every version. Interactive gates remain shared through 2.1.316; the 2.1.317
 * profile moves QR injection to the renderer and URL injection to its defining module.
 * The 2.1.319 profile wraps isPolicyAllowed's policy helper in its defining module.
 * The 2.1.324 profile preserves the additional guard before that wrapper's feedback check.
 * The child `--sdk-url` locator remains shared by every profile.
 */
export const PROFILES: InjectionProfile[] = [
  {
    id: 'legacy',
    since: '2.1.229',
    verifiedThrough: '2.1.237',
    gates: headlessGates({
      oauth: GATE_DISPATCH_OAUTH,
      policy: GATE_DISPATCH_POLICY,
      trust: GATE_DISPATCH_TRUST_LEGACY,
      tokenUrl: GATE_BRIDGEMAIN_TOKENURL_SYNC,
    }),
    interactiveGates: INTERACTIVE_GATES,
  },
  {
    // A one-version profile: 2.1.238 merged the trusted-device functions, 2.1.239 reshaped the
    // token guard right after it. Narrow ranges are the expected shape here, not a smell.
    id: 'preflight',
    since: '2.1.238',
    verifiedThrough: '2.1.238',
    gates: headlessGates({
      oauth: GATE_DISPATCH_OAUTH,
      policy: GATE_DISPATCH_POLICY,
      trust: GATE_DISPATCH_TRUST_PREFLIGHT,
      tokenUrl: GATE_BRIDGEMAIN_TOKENURL_SYNC,
    }),
    interactiveGates: INTERACTIVE_GATES,
  },
  {
    // 2.1.239 added getBridgeAccessTokenAsync beside the sync getter and made bridgeMain choose
    // between them at runtime, so the tokenurl gate has to rebind both. Held through 2.1.247, when
    // 2.1.248's re-chunk moved the dispatch guards out of the entry entirely.
    id: 'async-token',
    since: '2.1.239',
    verifiedThrough: '2.1.247',
    gates: headlessGates({
      oauth: GATE_DISPATCH_OAUTH,
      policy: GATE_DISPATCH_POLICY,
      trust: GATE_DISPATCH_TRUST_PREFLIGHT,
      tokenUrl: GATE_BRIDGEMAIN_TOKENURL_ASYNC,
    }),
    interactiveGates: INTERACTIVE_GATES,
  },
  {
    // 2.1.248 re-chunked the app and lifted the remote-control branch out of the entry's inline
    // dispatch() into chunk-77n86n8h.js, regrouped into refuseRemoteControlLocally /
    // refuseRemoteControlIneligible / startRemoteControl. All three dispatch guards moved with it,
    // so oauth/policy/trust each need a SPLIT variant anchored in the new chunk; bridgeMain's own
    // gates (token/trust/httpscheme/spawn) stayed put and still use the async-token tokenurl. The
    // same re-chunk also gave the interactive exports a bare-export defining chunk — handled in the
    // shared INTERACTIVE_GATES locator (localFor), not here.
    //
    // 2.1.270 drifted two SHARED gates without changing the set: dispatch.policy's first getter was
    // renamed getBridgeDisabledReason → getBridgeDisabledDiagnosis (E's regex widened over both),
    // and int.preflight's first check grew an orgPolicyDenied telemetry block before its return
    // (rebindRe widened with a lazy gap). Both are widens in anchors.ts, so no new profile — just
    // verified further.
    //
    // 2.1.271 drifted the shared child --sdk-url locator, which is not part of any gate set: the
    // allowlist getter grew an early return ahead of its argv read, so the enclosing-function walk
    // now counts brace depth instead of demanding a brace-free span. Again a widen for every
    // version, not a profile.
    //
    // 2.1.273 drifted dispatch.policy and dispatch.trust — both window-edge widens, no set change.
    // The eligibility function's up-top imports split across chunks (getBridgeDisabledDiagnosis and
    // checkBridgeMinVersion no longer share one destructure), pushing E out of windowBack (50→200);
    // the trusted-device function folded its imports into one Promise.all, pushing `=await Z(` out
    // of windowFwd (450→900). Same shapes, so still no new profile — just verified further.
    //
    // 2.1.282 drifted dispatch.trust again, cosmetically: the trusted-device destructure gained a
    // second key after preflightTrustedDeviceBlocking, so Z's regex ends at `[,}]` instead of `\}`.
    //
    // 2.1.283 moved no gate at all: a new daemon helper also destructures `checkBridgeMinVersion:`,
    // and the headless locator now takes the first anchor hit a gate's whole shape resolves against
    // instead of the first hit. Same gate set, so no new profile.
    //
    // 2.1.309 pushed the trust call to +1023 past its anchor with extra imports and startup
    // checks. Widening windowFwd (900→1600) covers it without changing the gate set or rebind.
    id: 'chunked-dispatch',
    since: '2.1.248',
    verifiedThrough: '2.1.316',
    gates: headlessGates({
      oauth: GATE_DISPATCH_OAUTH_SPLIT,
      policy: GATE_DISPATCH_POLICY_SPLIT,
      trust: GATE_DISPATCH_TRUST_SPLIT,
      tokenUrl: GATE_BRIDGEMAIN_TOKENURL_ASYNC,
    }),
    interactiveGates: INTERACTIVE_GATES,
  },
  {
    // 2.1.317 removed upgradeNudge from bridge_status messages and their renderer.
    // Headless gates are unchanged. QR moves to the rendered element; the URL override
    // moves to its defining module initialization so a read-only import cannot block it.
    id: 'rendered-qr',
    since: '2.1.317',
    verifiedThrough: '2.1.318',
    gates: headlessGates({
      oauth: GATE_DISPATCH_OAUTH_SPLIT,
      policy: GATE_DISPATCH_POLICY_SPLIT,
      trust: GATE_DISPATCH_TRUST_SPLIT,
      tokenUrl: GATE_BRIDGEMAIN_TOKENURL_ASYNC,
    }),
    interactiveGates: INTERACTIVE_GATES_QR_RENDERER,
  },
  {
    // 2.1.319 split isPolicyAllowed into a wrapper and a policy helper. The old regex
    // accidentally reached that adjacent helper until 2.1.321 changed its cache read.
    // Wrap the writable policy helper at entry to isPolicyAllowed; all other gates stay shared.
    id: 'policy-wrapper',
    since: '2.1.319',
    verifiedThrough: '2.1.323',
    gates: headlessGates({
      oauth: GATE_DISPATCH_OAUTH_SPLIT,
      policy: GATE_DISPATCH_POLICY_SPLIT,
      trust: GATE_DISPATCH_TRUST_SPLIT,
      tokenUrl: GATE_BRIDGEMAIN_TOKENURL_ASYNC,
    }),
    interactiveGates: INTERACTIVE_GATES_POLICY_WRAPPER,
  },
  {
    // 2.1.324 adds a third helper call: !guard(key) && !feedbackRefused(key) && policy(key).
    // Only the final, writable policy helper is wrapped; both negative guards stay intact.
    id: 'guarded-policy-wrapper',
    since: '2.1.324',
    verifiedThrough: '2.1.325',
    gates: headlessGates({
      oauth: GATE_DISPATCH_OAUTH_SPLIT,
      policy: GATE_DISPATCH_POLICY_SPLIT,
      trust: GATE_DISPATCH_TRUST_SPLIT,
      tokenUrl: GATE_BRIDGEMAIN_TOKENURL_ASYNC,
    }),
    interactiveGates: INTERACTIVE_GATES_POLICY_GUARDED_WRAPPER,
  },
];

/** Extract [major, minor, patch] from "2.1.238", "2.1.238 (Claude Code)", "v2.1.238", etc. */
export function parseVersion(s: string): [number, number, number] {
  const m = /(\d+)\.(\d+)\.(\d+)/.exec(s || '');
  if (!m) return [0, 0, 0];
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/** Compare two version strings numerically. -1 if a<b, 0 if equal, 1 if a>b. */
export function compareVersion(a: string, b: string): number {
  const va = parseVersion(a);
  const vb = parseVersion(b);
  for (let i = 0; i < 3; i++) {
    if (va[i] < vb[i]) return -1;
    if (va[i] > vb[i]) return 1;
  }
  return 0;
}

/** How confident the selection is — affects log wording only, not which profile is chosen. */
export type SelectNote = 'exact' | 'optimistic-newer' | 'optimistic-older';

/**
 * Pick the profile for a detected version. Optimistic and total: version at/above a profile's
 * `since` picks the highest such profile; a version below every `since` picks the oldest. Never
 * throws.
 */
export function selectProfile(version: string): { profile: InjectionProfile; note: SelectNote } {
  const sorted = [...PROFILES].sort((a, b) => compareVersion(a.since, b.since));
  let chosen = sorted[0];
  for (const p of sorted) {
    if (compareVersion(version, p.since) >= 0) chosen = p;
  }
  let note: SelectNote;
  if (compareVersion(version, chosen.since) < 0) {
    note = 'optimistic-older'; // below the oldest profile's floor
  } else if (chosen.verifiedThrough && compareVersion(version, chosen.verifiedThrough) > 0) {
    note = 'optimistic-newer'; // past what we've measured for this profile
  } else {
    note = 'exact';
  }
  return { profile: chosen, note };
}

/** The newest profile by `since` — the optimistic fallback when the version can't be detected. */
export function newestProfile(): InjectionProfile {
  return [...PROFILES].sort((a, b) => compareVersion(a.since, b.since))[PROFILES.length - 1];
}

/** A bare semver name, as the native installer names a version directory: "2.1.241". */
const BARE_VERSION = /^v?(\d+\.\d+\.\d+)$/;

/** Resolve `claudeBin` to a path the way execFile would — a bare name is looked up on PATH. */
function resolveBinPath(claudeBin: string): string | null {
  try {
    if (claudeBin.includes('/') || claudeBin.includes(path.sep)) {
      const abs = path.resolve(claudeBin);
      return fs.statSync(abs).isFile() ? abs : null;
    }
    for (const dir of (process.env.PATH || '').split(path.delimiter)) {
      if (!dir) continue;
      const abs = path.join(dir, claudeBin);
      try {
        if (!fs.statSync(abs).isFile()) continue;
        fs.accessSync(abs, fs.constants.X_OK);
        return abs;
      } catch { /* not this PATH entry */ }
    }
  } catch { /* unreadable PATH entry / bad bin */ }
  return null;
}

/**
 * Read the version off the INSTALL LAYOUT, with no process spawn.
 *
 * `claude --version` costs a full launch of a ~340MB Bun binary (measured 120-270ms warm, worse
 * on a cold page cache) purely to print a string the filesystem already spells out:
 *   - native installer: `bin/claude` → `share/claude/versions/<x.y.z>`  (basename IS the version)
 *   - npm global:       `bin/claude` → `lib/node_modules/@anthropic-ai/claude-code/cli.js`
 *                       (its package.json carries the version)
 * Both are checked strictly — a basename that is not bare semver, or a package.json that is not
 * claude-code's, returns null so the caller falls back to the authoritative `--version` probe.
 */
export function versionFromInstall(claudeBin: string): string | null {
  const bin = resolveBinPath(claudeBin);
  if (!bin) return null;
  let real: string;
  try { real = fs.realpathSync(bin); } catch { return null; }

  const m = BARE_VERSION.exec(path.basename(real));
  if (m) return m[1];

  // npm layout: package.json sits beside cli.js (one level up covers a bin/ subdir).
  let dir = path.dirname(real);
  for (let i = 0; i < 2; i++) {
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
      if (/claude-code/.test(String(pkg?.name ?? '')) && /^\d+\.\d+\.\d+/.test(String(pkg?.version ?? ''))) {
        return String(pkg.version);
      }
    } catch { /* no/unreadable package.json here */ }
    dir = path.dirname(dir);
  }
  return null;
}

/**
 * Return the claude version string, or null if it can't be determined. Never throws — a probe
 * failure just means "undetected".
 *
 * Tries the free filesystem read first (`versionFromInstall`) and only spawns
 * `<claudeBin> --version` for an install layout we don't recognise.
 */
export function detectClaudeVersion(claudeBin: string): Promise<string | null> {
  const fromInstall = versionFromInstall(claudeBin);
  if (fromInstall) return Promise.resolve(fromInstall);
  return new Promise((resolve) => {
    execFile(claudeBin, ['--version'], { timeout: 8000 }, (err, stdout) => {
      if (err) return resolve(null);
      const out = String(stdout || '').trim();
      resolve(/\d+\.\d+\.\d+/.test(out) ? out : null);
    });
  });
}

export interface ResolvedProfile {
  profile: InjectionProfile;
  /** Raw detected version string, or null if the probe failed. */
  version: string | null;
  /** 'undetected' when the version probe failed (fell back to the newest profile). */
  note: SelectNote | 'undetected';
}

const FIRST_VERSION_WITHOUT_INSPECTOR = '2.1.339';

export class UnsupportedClaudeVersionError extends Error {
  constructor(version: string) {
    super(`Claude Code ${parseVersion(version).join('.')} is unsupported. Claude Code ${FIRST_VERSION_WITHOUT_INSPECTOR} and newer ignore BUN_INSPECT, which control-claude requires.`);
    this.name = 'UnsupportedClaudeVersionError';
  }
}

/**
 * Resolve the profile before launch. An undetected version gets the newest profile, while a
 * release that ignores BUN_INSPECT cannot use this launch path.
 */
export async function resolveProfile(claudeBin: string): Promise<ResolvedProfile> {
  const version = await detectClaudeVersion(claudeBin);
  if (version == null) {
    return { profile: newestProfile(), version: null, note: 'undetected' };
  }
  if (compareVersion(version, FIRST_VERSION_WITHOUT_INSPECTOR) >= 0) {
    throw new UnsupportedClaudeVersionError(version);
  }
  const { profile, note } = selectProfile(version);
  return { profile, version, note };
}
