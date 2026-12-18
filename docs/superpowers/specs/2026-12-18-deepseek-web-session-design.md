# DeepSeek Web Tools in the active Jupiter session

Design record · 2026-12-18 · baseline `b854f33` · [Implementation plan](../plans/2026-12-18-deepseek-web-session.md)

## Problem

A user who has connected DeepSeek should be able to search without entering a second
key. Previously, the default was Bing. Choosing native search exposed another key
field and gave a legacy search credential precedence over the model account. A
provider change after opening a tab could also change the account used by a tool.
The usage ledger already accepted auxiliary calls, but the live session card could
miss their tokens and the pricing lookup did not recognize the auxiliary provider ID.

## Decisions and boundaries

| Case | Expected behavior |
| --- | --- |
| Missing or unrecognized engine | Select `deepseek-native` on read. Do not rewrite the config. |
| Explicit Bing or another supported engine | Preserve the choice, including after restart. |
| Official DeepSeek model | Use its active endpoint/key pair. Ignore dedicated search keys for Web Tools. |
| Missing key or non-official endpoint | Stop before dispatch. Direct the user to model settings or another engine. Do not forward credentials or silently switch providers. |
| Explicit `deepseek` Search or Fetch | Preserve the independent service credential and service-call ledger. Do not infer model tokens. |
| API rejection, timeout, cancellation or malformed response | Surface failure. Do not retry through a different engine. Keep previously reported usage. |

The default is a behavior and cost change. A previously implicit Bing user may
now incur billable model calls or need to select Bing explicitly. The change
does not migrate saved keys, change the user's main model, remove tool limits,
or alter the independent fetch selection.

## Request and trust boundary

1. `src/config.ts` resolves the selected engine. Desktop, dashboard and CLI use the
   same choice. Web Tools displays status without a key input or sign-up link.
2. `src/loop.ts` scopes the initiating model client's endpoint to the asynchronous
   dispatch of `web_search` or `web_research`. The registry can serve concurrent
   sessions. Avoid a mutable global key and keep credentials out of tool arguments,
   user-visible events, results and usage records. Standalone calls resolve the
   configured model endpoint when there is no active loop.
3. `src/tools/web.ts` checks the official endpoint before sending a separate
   `deepseek-flash` request to
   `https://api.deepseek.com/anthropic/v1/messages`. The tool name and type are
   `deepseek_web_search`. Reject redirects. Parse structured result blocks and
   return them to the main model, which still produces the final answer.
4. A successful credential check only indicates local readiness. Authentication,
   account availability and actual search execution require independent evidence.

## Accounting invariants

For each native response carrying usage, record one auxiliary model call in the
same session. Price it with `deepseek-official` and keep `deepseek-native` in
auxiliary metadata for attribution. Input includes uncached input, cache reads and
cache creation. Count output once. Cache hits are already part of input.

Persist cumulative cost and token counters when usage arrives. A stop before the
next model answer must retain this work. Keep the active prompt length and last
main-model cache counters separate. A search call must not add a chat turn.
Desktop snapshots replace cumulative totals, so repeating an event is idempotent.
The quick settings card displays session input plus completion tokens. Estimates
depend on the local pricing table. Missing provider usage cannot prove a zero bill.

## Acceptance and rollback

- Run the same interaction with an obsolete search key and a different model key.
  Only the model key may authorize native search. Reject a custom endpoint locally.
- Account for both search tools, stopping, resuming, and duplicate usage events.
  Recheck explicit Bing, direct Search/Fetch and the four supported UI languages.
- Before release, exercise an authorized live account. Confirm structured results,
  main-model consumption of those results and agreement between usage surfaces.
  Keep replay, live latency and provider billing evidence separate.
- For an immediate workaround, select Bing explicitly. For a full rollback,
  revert the feature through review, restore the earlier selection if necessary,
  preserve existing usage records and recheck the original UI and service behavior.
