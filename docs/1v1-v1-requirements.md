# 1v1 Player Mode — Version 1 Requirements

Status: Proposed; implementation requires user approval.

## Product goal

Allow two people on separate devices to play a real-time table-tennis match using the existing court, avatars, controls, physics feel, audio, and visual effects.

## Recommended v1 scope

1. Add **1v1 Player** to the game-mode menu.
2. Let a player select an avatar and enter a guest display name.
3. Support **Create room** and **Join room** using a short private room code.
4. Show a lobby with both players, selected avatars, connection state, and ready status.
5. Start only after both players are connected and ready.
6. Give each player independent control of their own paddle using the existing mouse, keyboard, and touch input patterns.
7. Synchronize paddle movement, swings, ball state, score, serve, point result, and match result in real time.
8. Use one game to 11 points, win by two. Alternate serve every two points and every point at 10–10.
9. Show player names, avatars, score, server, connection quality, point messages, match point, and winner.
10. Provide rematch, leave match, and return-to-menu actions.
11. Allow a disconnected player 15 seconds to reconnect; then award the match to the remaining player.
12. Prevent invalid room joins, duplicate seats, play before ready, and input after match completion.
13. Preserve Practice and CPU modes without behavior regressions.
14. Work in current supported desktop and mobile browsers, with the existing Canvas fallback when WebGL 2 is unavailable.

## Technical and quality requirements

- Use WebSocket communication through the Go backend.
- Keep one authoritative match state so both clients receive the same score and result.
- Target smooth visual play at 60 frames per second on supported devices.
- Display connection and reconnect states instead of silently freezing.
- Clean up abandoned rooms and reject malformed or excessive network messages.
- Do not expose private room codes in logs beyond what is needed for debugging.
- Add automated tests for room lifecycle, scoring, serve rotation, disconnect handling, message validation, and existing CPU/practice regressions.

## Out of scope for v1

- Public matchmaking
- User accounts and persistent profiles
- Rankings, leaderboards, tournaments, and statistics history
- Text or voice chat
- Spectators
- More than two players
- Cross-match progression or rewards

## Acceptance criteria

- Two players can create/join the same private room and complete a match.
- Both clients show the same ball, rally, score, server, point winner, and match winner.
- A match cannot begin until both players are ready.
- The first player to at least 11 with a two-point lead wins.
- Serve rotation follows the approved rules, including deuce.
- A player can reconnect within 15 seconds without losing the match.
- After the reconnect window, the remaining player receives a win by forfeit.
- Rematch resets match state only after both players accept.
- Invalid or stale room codes produce a clear recoverable error.
- Practice and CPU modes still build, run, and pass their tests.

## Approval decisions

Recommended package:

- Online play on separate devices, not same-device split controls.
- Private room codes only; no public matchmaking.
- Guest display names; no accounts.
- One game to 11, win by two.
- 15-second reconnect window, then forfeit.
- Both players must accept a rematch.

No implementation begins until the user approves this package or supplies changes.
