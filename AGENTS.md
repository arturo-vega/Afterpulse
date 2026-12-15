# Afterpulse UI

Use the sidebar's shared uiFont for all interface text, including overlays and item inspection. Keep ordinary interface elements in the existing green palette. Reserve other colors for important state or warnings. Avoid decorative color accents and redundant headings.

## Clarifying names

When a request sounds similar to anything already in Afterpulse, check the project for the existing name. Before creating something new, ask whether the user means the existing item, mechanic, or feature by that name or wants a separate addition. Wait for their answer on that part of the request.

## Code readability

- Leave a blank line between classes, functions, methods, and getters. Give comments the same breathing room as the code they introduce.
- Inside longer routines, use blank lines to separate setup, checks, state changes, and results. Keep closely related statements together.
- Break long expressions and calls across lines. Keep each statement on its own line and avoid dense chains of conditions.
- Write brief comments in lowercase explaining the purpose of classes, functions, and methods. Focus on intent, timing, and side effects where the code needs context. Skip obvious getters and avoid narrating individual lines.
- Apply the same spacing to tests so the setup, action, and assertions are easy to scan.
