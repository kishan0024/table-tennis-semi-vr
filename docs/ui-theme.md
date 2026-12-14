# Topspin Hall UI theme

Topspin Hall takes its visual cues from a table tennis club. Warm paper and printed textures frame the menus. Forest-green panels echo the table, and the court uses a painted gym and a wood floor. Carry the same palette, type, and controls through player selection, private rooms, gameplay, and match results.

## Shared styles

Use the tokens and base elements in [styles.css](../frontend/src/styles.css) when adding or updating a screen.

| Token | Use |
| --- | --- |
| `--menu-background` | Warm, textured background for full menu screens and their loading states. |
| `--paper` | Cards, form fields, secondary buttons, and text on dark panels. |
| `--forest` | Primary buttons, court-inspired panels, dark scoreboards, and headings. |
| `--ink` | Body text, control outlines, and the short, solid shadows under raised controls. |
| `--red` | Headline accents, error text, and visible keyboard focus. |
| `--gold` | Scores, invite codes on dark panels, and gameplay callouts. |
| `--menu-line`, `--menu-hover` | Quiet menu borders and warm hover states for light controls. |
| `--display` | Bold headings, player names in display contexts, scores, and compact HUD labels. Use the base sans-serif for instructions and inputs. |

Use `.practice-start` for the primary action and `.club-button` for secondary actions and navigation. Keep panels and controls slightly rounded, with firm outlines on interactive elements. Use the roster's accent colors on portraits and selected cards while keeping labels legible against a theme surface.

## Apply the theme across screens

- **Home and game modes.** Use the textured paper background, bold display type, and forest and red headlines. Use the existing club artwork and roster portraits where the screen calls for them.
- **Player selection and 1v1 setup.** Give the portraits a dark court backdrop. Make the selected player and the next action easy to spot. Keep mode-specific controls with their mode, including the room code field for joining a private room.
- **Private lobby.** Display the invite code on a dark panel and use paper for the roster and controls. Show connection and readiness with text so players can understand either state without relying on color.
- **Practice, CPU matches, 1v1 matches, and results.** Let the court fill the viewport. Use compact, high-contrast HUD panels and the same button styles as the menus. Keep feedback and controls clear of play where the layout allows.

Before shipping a screen, compare it with the landing page and a game screen. Check its narrow layout, keyboard focus, selected and disabled controls, and any loading, error, or empty states.
