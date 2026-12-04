# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is a digital companion/implementation for **MAGI**, a 1v1 physical card game. The authoritative rulebook is [documentation/rulebook/v2/rules.md](documentation/rulebook/v2/rules.md) — setup, card types, mana, turn structure (6 phases), spells, and the golden rule. The in-app rulebook dialog (`public/config/rulebook/it/*.md`) is sourced from it.

Earlier design notes in [documentation/rulebook/v1/](documentation/rulebook/v1/) and [documentation/spells_ideas.md](documentation/spells_ideas.md) are superseded brainstorm material, kept for history — not authoritative.

Adding a new collectible (card back, background, title, emote) or the objective that unlocks it? Follow [documentation/adding-collectibles.md](documentation/adding-collectibles.md) step by step instead of improvising — it covers the catalog/i18n/firestore.rules mirror pattern shared by all of them, including which `public/config/*.json` files are actually read at runtime and which are stale.

## Architecture

`game/` holds pure game logic: no Angular, no Firestore I/O.

**Firebase project**: `duels-2026` (europe-west12 region)
- Firestore: primary data store; rules in [firestore.rules](firestore.rules)
- Hosting: serves `dist/duels/browser/`

**State**: Use signals and `computed()` for all component state. `FirebaseService` exposes `db: Firestore` — build feature services on top of it using the Firestore SDK directly (no AngularFire).

**Animations**: `board.component.ts` never derives animations from Firestore snapshots by hand. Instead: `GameStateService` (component-scoped on `BoardComponent`) holds the raw, always-current `GameState`; on every change, `deriveGameEvents(prev, next)` (`src/app/game/derive-events.ts`) diffs it into a typed `GameEvent[]` (`src/app/models/game-event.model.ts`); `AnimationQueueService` (also component-scoped) consumes those events and owns the ephemeral "overlay" signals (ghosts, flashes, entering/drawing state) that templates read *alongside* the raw state — never a second, delayed copy of it. When adding a new animated transition, add a case to `deriveGameEvents` + a handler in `AnimationQueueService`, don't add another ad-hoc `effect()` in `board.component.ts`.

**Routing**: Feature routes use lazy loading (`loadComponent`); all routes except `login` are behind `authGuard` (`game/:gameId` included).

## Coding Conventions

See [.claude/CLAUDE.md](.claude/CLAUDE.md) for the full Angular/TypeScript style guide enforced in this repo (signals, `OnPush`, standalone components, `input()`/`output()`, etc.).
