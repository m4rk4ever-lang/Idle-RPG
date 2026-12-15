# Midjourney-prompts — MVP-art (akte 1: Pillow Fields)

Werkwijze:
1. Begin met prompt 1 (stijlbeeld). Kies het beste resultaat → upscalen → link kopiëren.
2. Vul die link in op de plek van `STIJL_URL` in alle andere prompts (`--sref` = stijlreferentie).
3. Bij prompt 3 en 4 gebruik je de Dreamknight van stap 2 als personage-referentie (`--cref` bij niji 6, of Omni Reference `--oref` bij v7).
4. Stuur de beste resultaten hier in de chat; ik verwerk ze tot game-assets.

---

## 1. Stijlbeeld (key art)
cute chibi fantasy knight with an oversized head and big round eyes, silver armor with soft lavender accents, small golden star crest on the helmet, dark indigo cape, holding a softly glowing sword, standing in a dreamy meadow of giant soft pillows and quilted blanket hills, cotton candy clouds, pastel pink and lavender sky with faint stars, 2D side-scrolling mobile game art, clean thick outlines, soft cel shading, vibrant pastel colors, cozy magical atmosphere --ar 16:9 --niji 6

## 2. Dreamknight — character sheet (voor animatie in onderdelen)
cute chibi fantasy knight, strict side view facing right, full body, neutral standing pose, arms held slightly away from the body, legs slightly apart, oversized head, silver armor with lavender accents, golden star crest helmet, indigo cape, glowing sword in the front hand, 2D mobile game character asset, clean thick outlines, flat cel shading, plain solid white background, no shadow --ar 1:1 --niji 6 --sref STIJL_URL --no text, background scenery

## 3. Achtergrond Pillow Fields (zonder personages)
2D side-scrolling game background, dreamy meadow made of giant soft pillows and quilted blanket hills, cotton candy clouds, scattered plush toys, pastel pink and lavender sky with faint twinkling stars, wide panorama, clear foreground, middle ground and far background, clean shapes, soft cel shading, mobile game art --ar 21:9 --niji 6 --sref STIJL_URL --no characters, people, text

### 3b. Grondstrook (naadloos herhaalbaar)
seamless horizontally tileable ground strip for a 2D side-scrolling game, soft quilted blanket ground with pillow tufts and stitched seams, pastel colors, clean thick outlines, cel shading, plain white background above the ground --ar 4:1 --niji 6 --sref STIJL_URL --no characters, text

## 4. Monsters akte 1, zone 1
### Fluffball (gewone vijand)
cute chibi game monster, a bouncy round fluffball made of pillow stuffing with tiny grumpy eyes and little feet, strict side view facing left, full body, 2D mobile game enemy asset, clean thick outlines, flat cel shading, plain solid white background, no shadow --ar 1:1 --niji 6 --sref STIJL_URL --no text

### Sock Puppet (gewone vijand)
cute chibi game monster, a mischievous striped sock puppet with button eyes and a stitched grin, strict side view facing left, full body, 2D mobile game enemy asset, clean thick outlines, flat cel shading, plain solid white background, no shadow --ar 1:1 --niji 6 --sref STIJL_URL --no text

### Zone-boss: The Grand Fluff
giant chibi boss monster, an enormous grumpy dust bunny made of grey pillow fluff and lint, tiny crown made of a bottle cap, glowing angry eyes, strict side view facing left, full body, imposing but cute, 2D mobile game boss asset, clean thick outlines, flat cel shading, plain solid white background, no shadow --ar 1:1 --niji 6 --sref STIJL_URL --no text

## 5. Iconen (gear + materialen)
set of nine fantasy game item icons in a 3x3 grid, evenly spaced: sword, helmet, chest armor, boots, amulet, pink sugar crystal, glowing star shard, tuft of pillow fluff, small potion bottle, cute dreamy style, clean thick outlines, cel shading, pastel colors, plain white background, mobile game UI icons --ar 1:1 --niji 6 --sref STIJL_URL --no text
