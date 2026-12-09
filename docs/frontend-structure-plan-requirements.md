# Frontend Structure and Engineering Standards

Status: Planning task. Structural code changes require user approval.

## Objective

Make the React frontend easier to understand, test, extend, and maintain without changing game behavior, visuals, controls, accessibility, or performance.

## Phase 1 deliverable

Developer must audit the existing frontend and propose:

1. A feature-based folder structure with clear boundaries for application shell, landing/selection flows, game modes, game engine, rendering, input, audio, networking, and shared utilities.
2. A component and module responsibility map, including files that are too large or mix unrelated concerns.
3. A state-management and side-effect strategy for React state, animation loops, browser APIs, networking, and cleanup.
4. Shared constants, validation, protocol schemas, and naming conventions that prevent duplicated or inconsistent logic.
5. Recommended linting and formatting configuration, including exact dependencies and scripts; no dependency may be added before approval.
6. A test structure covering pure engine tests, React behavior tests, transport tests, accessibility checks, and end-to-end smoke tests.
7. Standards for error handling, loading states, cleanup, accessibility, performance, and documentation of public module contracts.
8. A safe, incremental migration sequence with risks, file moves, expected test coverage, and rollback points.

## Constraints

- Phase 1 is analysis and planning only.
- Do not change runtime behavior or reorganize source files during Phase 1.
- Preserve Practice, CPU, and approved 1v1 requirements.
- Prefer small cohesive modules, explicit dependencies, and testable pure logic.
- Avoid new frameworks or broad rewrites unless separately justified and approved.
- Every structural or tooling decision must be presented to the user through Michael before implementation.

## Definition of done

- Current problems are supported by concrete file-level evidence.
- The proposed folder tree and module boundaries are explicit.
- Tooling choices include benefits, costs, and alternatives.
- Migration steps minimize conflicts with active 1v1 work.
- The proposal is ready for a single user approval or targeted changes.
