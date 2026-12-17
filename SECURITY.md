# Security policy

## Supported versions

Only the latest release, and the app deployed from `main` at
https://lobojoel2003.github.io/Throwzone/, receive fixes.

## Reporting a vulnerability

Please do not open a public issue. Use GitHub's
[private vulnerability reporting](https://github.com/lobojoel2003/Throwzone/security/advisories/new)
to send the details, including steps to reproduce. You should hear back within a week.

## Scope

Throwzone runs entirely in the browser. It stores layouts in `localStorage` and talks only to
the map, terrain, OpenStreetMap (Overpass) and place-search services configured at build time.
Reports about these are in scope:

- script injection through imported GeoJSON, OpenStreetMap names or course and hole names;
- anything that sends layout data to a service the user did not choose.

Incorrect safety results are not security vulnerabilities, but they matter. Please report them
as bugs.
