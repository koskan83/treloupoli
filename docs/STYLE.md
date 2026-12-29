# Κανόνες ύφους: «παιχνίδι από βινύλιο»

Phase 0 contract. Everyone who makes art or scene code follows this file.

## Look
- Every visible edge is rounded (bevel, 3+ segments, smooth shading). No raw boxes or cylinders. Chunky, slightly oversized, toy-like proportions.
- Matte vinyl: roughness 0.55-0.8, metallic 0. Metal parts are light grey-blue vinyl, not chrome. Glass: pale blue, opacity about 0.35.
- Must read at game distance: a character is about 90 px tall on screen. Few big shapes, no tiny detail, no text or letters on models.
- Shadows soft and tinted blue-violet, never black. Contact occlusion under and behind objects.
- Warm walls, cool floors. Saturated colour only on characters, interactive machines and accents.

## Palette (sRGB hex). Use only these, plus skin/hair already in the KayKit textures
cream FFF4E0 | peach FFD9B8 | sand E8C9A0 | wood C98F5B | wood-dark 9A6440
mint BFEBDD | aqua 7FD6CF | teal 2FA7A0 | teal-dark 1F6F78
sky BDE3FA | blue 5AA9E6 | navy 34507A
white FBFBF7 | grey-light DCE3EA | grey A9B5C2 | grey-dark 5D6B7C
pink FFB3C1 | coral FF7F6B | red E5484D | orange FF9F45 | yellow FFD25E
green 7CC96B | green-dark 3F8F5B | lilac C9B6F2 | purple 8566C9

Role colours: doctor = white coat + teal; nurse = pink/coral scrubs + white; handyman = orange/navy; receptionist = lilac.

## Scale and axes
- glTF, Y up, metres-like units. Character is 2.2 units tall, head 1.1 wide. Grid tile = 2 x 2 units.
- Every model: origin at floor centre, y=0 is the floor, FRONT faces +Z in glTF (= -Y in Blender, same as the KayKit characters).
- Wall height 3.0 (back walls), 0.9 (cut-away front walls), thickness 0.3. Door opening 1.8 wide, 2.7 high.

## Files
- public/models/characters/{doctor,nurse,patient_balloon,patient_spaghetti,patient_rainbow}.glb
- public/models/props.glb : one top-level node per prop, named as below, each at the origin with identity transform
- Colours come from materials/vertex colours or one small palette texture. No external textures.
- Seasons are not new materials: uniforms `snow`, `autumn`, `sand`, `roof` in `src/render/world-toy.ts` tint what is there. Hospital: snow on the mountain levels, sand on the island ones.

## Scene: one GP room with corridor
Room 6 x 5 tiles, behind it a corridor strip 6 x 2 tiles at the front (+Z). Camera looks from the front right, above.
- doctor sits at the desk writing/talking; patient_spaghetti sits opposite
- nurse operates the deflator machine; patient_balloon floats/bobs on its pad
- patient_rainbow walks up and down the corridor, colour cycling
