# DeepSeek Web Tools session integration plan

2026-12-18 · [Design](../specs/2026-12-18-deepseek-web-session-design.md)

This plan reconstructs an existing implementation for migration and records the
remaining release work. It does not claim a test-first chronology for the prototype.

## 1. Isolate the change

- [x] Compare the prototype and collaboration base at `b854f33`. Start a short-lived
  branch from the collaboration remote's main branch. Leave other worktrees alone.
- [x] Transfer the search changes, new request context and integration test.
  Exclude local profiles, fixtures, installers, unrelated examples and credentials.

## 2. Test the contract and implement the runtime

- [x] In `tests/config.test.ts` and `tests/deepseek-native-search.test.ts`, exercise
  omitted, explicit and legacy selections, main-key priority, rejected endpoints,
  structured results and provider errors.
- [x] Keep direct Search/Fetch independent. Update `src/config.ts`,
  `src/tools/native-search-context.ts`, `src/tools/web.ts` and `src/loop.ts`.
- [x] Test both tool paths in `tests/deepseek-harness-usage.test.ts`. For two
  synthetic main calls totaling 330 tokens and 19 search tokens, expect 349
  total, two main turns and the same totals on resume. Stop after the first call
  and search to verify 129 tokens survive without a final answer.

## 3. Reconcile desktop usage and settings

- [x] Update `src/telemetry/stats.ts`, desktop RPC, protocol, reducer and status card.
  Check that repeated snapshots do not inflate usage or change context length.
- [x] Exercise the extracted desktop host in `tests/tool-chain-termination.test.ts`.
  Provide the usage emitter and a stats object, then assert one snapshot on stop.
- [x] Update server settings, dashboard transport, CLI, desktop settings, locales
  and public help. Verify no Web Tools key control is rendered.

## 4. Reproduce the verification

From the repository root with Node 22 or newer and locked dependencies installed,
run the focused checks before the full suite. For a fresh checkout install with
`npm ci`, `npm --prefix dashboard ci` and `npm --prefix desktop ci`.

```sh
npx vitest run tests/deepseek-native-search.test.ts tests/deepseek-harness-usage.test.ts tests/deepseek-direct-service.test.ts tests/web-engine-entrances.test.ts tests/web-engine-settings-ui.test.tsx tests/desktop-btw-status.test.ts tests/tool-chain-termination.test.ts desktop/src/ui/settings.test.tsx
npm run verify
npm --prefix desktop run build
git diff --check
```

- [x] Local migration check (2026-12-18). Desktop build passed. After fixing
  the desktop interruption test host, all 38 termination tests passed and
  `npm run verify` passed (558 files, 6,562 tests passed, 11 skipped).
- [x] An external offline desktop RPC fixture completed both turns. Session totals
  matched the ledger for Bing (330) and Web Tools (15,931 including search).
  These are synthetic counters for accounting checks, not cost estimates.
  An earlier live probe outside this checkout returned HTTP 401 with the
  matching model credential. Live acceptance remains open.
- [ ] Verify native behavior on a fresh desktop profile and an explicitly configured
  Bing profile. Confirm cancellation, reload and direct Fetch settings.
- [ ] Run live acceptance with an authorized official model account. Inspect only
  status, tool identity, result blocks and token counters. Stop on 401 or 402.
  Do not switch billing accounts to complete the benchmark.

## 5. Review and release separately

- [ ] Compare ten matched questions under the same model, reasoning setting,
  empty histories and answer constraints. Alternate order. Measure submission
  through final answer, accuracy and source support, and all main plus auxiliary
  tokens. Report failed pairs separately. Never substitute fixture timings.
- [ ] On authorization, submit one focused PR to the collaboration repository.
  Include motivation, verification, risks and rollback. Check Ubuntu and Windows
  CI, including native tests, and resolve review findings before merge.
- [ ] Leave changelog, release tag and installer publication to the maintainer.
