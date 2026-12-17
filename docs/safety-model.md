# The Throwzone safety model

This document explains how [`@throwzone/geometry`](../packages/geometry) turns a planned hole
into an envelope and decides what counts as a conflict. The PDGA's design guidance asks for
fairways not to cross, or sit too close to, streets, paths, playgrounds and other fairways, but
gives no distances. Throwzone therefore makes every distance an explicit, adjustable assumption
(a **profile**) and prints it on every report.

> Throwzone is a screening aid. It cannot see trees, fences, wind or how a particular disc
> flies, and it only knows about mapped features. Use it to find problems early, then confirm on
> site.

## 1. Frame

Every course is projected to a flat plane in metres, centred on the middle of its holes. The
projection is equirectangular, scaled at the centre's latitude. Across the two kilometres or so
that a course spans, distances are within 0.1 % of great-circle distances. Every check runs in
this plane, and the results are converted back to `[longitude, latitude]`.

## 2. Throws

A hole is a polyline: tee, any dogleg waypoints, basket. Each leg of the polyline is split into
**throws** no longer than the profile's _longest throw_. On a straight 300 m hole under the
park profile, that gives throws of 120 m, 120 m and 60 m.

## 3. Zones

Each throw contributes three shapes.

| Zone                  | Shape                                                                                                                                                                                          | Size                                                                                    |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| **Errant-throw cone** | A sector that opens at ± _spread angle_ around the line of play. It starts _tee half-width_ either side of the throwing position (the tee pad, or the previous landing zone for later throws). | Reaches the throw length plus the overshoot.                                            |
| **Overshoot**         | Part of the cone: how far past the target a disc can travel.                                                                                                                                   | max(_overshoot fraction_ × throw length, _minimum overshoot_), plus any downhill bonus. |
| **Landing zone**      | An ellipse around the throw's target, long axis on the line of play.                                                                                                                           | Semi-axes of max(_fraction_ × throw length, _minimum_).                                 |

The hole also gets:

- a **putting buffer**: a circle of _putting buffer_ radius around the basket, for missed
  putts, roll-aways and players putting;
- a **tee area**: a circle of _tee area_ radius where players wait (used for hole-to-hole
  checks);
- a **safety buffer**: the whole envelope grown by the _safety buffer_ distance. Every part of
  the envelope is convex, so the buffer is computed exactly as a Minkowski sum with a disc and
  then united.

A leg that ends at a dogleg still gets the full overshoot. A drive that fails to turn keeps
going straight past the corner, and the cone shows where it lands.

### Elevation

When tee and basket elevations are known, the web app samples them from terrain tiles. A basket
**below** the tee adds _elevation factor_ × drop to the reach of every throw, shared out by
throw length. An uphill hole does not shrink the envelope, because discs still skip and roll
back. The "plays like" distance is the length minus the drop times the factor; it is shown for
information only.

## 4. Feature conflicts

Each site feature (point, line or polygon) is tested against the zones, worst zone first:
landing zone (including the putting buffer), then cone, then safety buffer. Its severity is the
category's risk weight times the zone's weight:

| Category                                                   | Weight |
| ---------------------------------------------------------- | ------ |
| Playgrounds & schools                                      | 3      |
| Roads                                                      | 3      |
| Paths & trails, parking, buildings & homes, property lines | 2      |
| Sports fields & courts                                     | 1.5    |
| Benches, picnic & shelters                                 | 1      |

| Zone              | Weight |
| ----------------- | ------ |
| Landing zone      | 3      |
| Errant-throw cone | 2      |
| Safety buffer     | 1      |

A score of **6 or more is critical**, **3 or more is a warning**, and anything less is a
**notice**. The README shows the resulting table.

For every feature conflict Throwzone also reports:

- the **lit-up geometry**: the part of the line or polygon inside the envelope (or inside the
  buffer, for near misses);
- the **distance from the fairway line** at the closest point (0 when the feature crosses it);
- the **distance from the tee** along the fairway to that point. Tee signs use it, for example
  "the path crosses the fairway 93 ft out".

Park and recreation-ground outlines from OpenStreetMap are treated as **property lines**. A cone
that crosses one means errant discs leave the park.

## 5. Hole-to-hole conflicts

Each pair of holes is checked in both directions. In each direction one hole throws (the
**shooter**) and the other hole's players stand (the **target**).

| Check                                              | Critical                                            | Warning                                       | Notice                            |
| -------------------------------------------------- | --------------------------------------------------- | --------------------------------------------- | --------------------------------- |
| Fairway lines cross                                | always                                              |                                               |                                   |
| Target's tee                                       | tee point inside the shooter's landing zone or cone | waiting area touches the envelope             | tee inside the safety buffer      |
| Target's basket                                    | basket inside the shooter's landing zone            | basket inside the shooter's cone              | putting area touches the envelope |
| Shared space (envelopes overlap by at least 25 m²) | landing zones overlap                               | a landing zone overlaps the other hole's cone | cones overlap                     |

A shared-space conflict is only reported when it is **worse** than the crossing and exposure
conflicts already found for that pair. This keeps the list free of near-duplicates.

## 6. Status

A hole is **Changes required** if it has a critical conflict, **Review recommended** if it has a
warning, and **No conflicts found** otherwise. Notices never change the status. The course
status follows the same rule over all conflicts. Conflicts are sorted by severity, then hole
number, then kind, then distance.

## 7. Profiles

| Assumption                    | Public park               | Mixed skill               | Tournament               |
| ----------------------------- | ------------------------- | ------------------------- | ------------------------ |
| Spread angle                  | ±18°                      | ±15°                      | ±12°                     |
| Tee half-width                | 3 m                       | 3 m                       | 2.5 m                    |
| Overshoot                     | 25 %, at least 20 m       | 20 %, at least 15 m       | 15 %, at least 12 m      |
| Longest throw                 | 120 m                     | 140 m                     | 160 m                    |
| Landing zone (along × across) | 20 % × 12 %, at least 8 m | 18 % × 10 %, at least 7 m | 15 % × 8 %, at least 6 m |
| Putting buffer                | 10 m                      | 8 m                       | 6 m                      |
| Tee area                      | 6 m                       | 5 m                       | 5 m                      |
| Safety buffer                 | 15 m                      | 10 m                      | 8 m                      |
| Elevation factor              | 1.0                       | 1.0                       | 1.0                      |

**Public park** is the default. It is meant for shared public land, where beginners spray
throws wider and the people nearby are not playing. Choose **Custom** in the app to tune any
value; the report then lists your values.

## 8. Known limits

- **Obstacles are not modelled.** Dense trees can make a mapped path safe. In that case use
  "Ignore this feature" and record why in your notes.
- **Mapping is incomplete.** OpenStreetMap rarely has property lines and may miss new paths or
  playgrounds. Draw or import them.
- **Elevation is coarse.** Terrain tiles at zoom 15 have a resolution of a few metres and miss
  small banks and berms.
- **Flight is simplified.** Real discs fade, skip and roll. The cone covers where most errant
  throws land, not every possible throw.

Changes to these rules are welcome. Please open an issue that cites the guidance or data behind
the change. See [CONTRIBUTING.md](../CONTRIBUTING.md).
