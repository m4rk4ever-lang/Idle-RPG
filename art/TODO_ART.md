# Nog te genereren in Nano Banana, op volgorde van wanneer het nodig is

Upload bij **elke** prompt de **style guide** als referentie, plus wat er per prompt bij staat. Alle prompts staan in `NANO_BANANA_PROMPTS.md`. Stuur de resultaten in de chat; Claude verwerkt ze met de scripts in `tools/`.

## Fase 1: nu (startscherm, app-gevoel, M1 afmaken)
| # | Wat | Prompt | Extra referentie uploaden | Tot die tijd |
|---|---|---|---|---|
| 1 | **UI-kit** ✅: knoppen, paneel, tabs, balken, rarity-randen, banner | **F** | UI-iconensheet | CSS in de stijlkleuren |
| 2 | **Startscherm-achtergrond** ✅ | **H** | Dreamknight character sheet | effen nachtlucht |
| 3 | **Logo-embleem** ✅ (zonder tekst) | **I** | — | alleen tekst |
| 4 | **Intro-verhaal** ✅, 3 plaatjes | **J** | Dreamknight character sheet | alleen tekst |
| 5 | **Menu- en instellingen-iconen** ✅ | **K** | UI-iconensheet | simpele tekens |
| 6 | **Welkom-terug-illustratie** ✅ | **G** | Dreamknight character sheet | effen paneel met de maan |
| 7 | **Licorice Snake: poses** ✅ | **L1** | Peppermint-monstersheet | 1 plaatje, beweging via code |
| 8 | **Queen Gumdrop: poses** | **L2** | Peppermint-monstersheet | 1 plaatje, beweging via code |

## Fase 2: akte 1 compleet + companions
| # | Wat | Prompt | Extra referentie uploaden |
|---|---|---|---|
| 9 | Toy Attic: achtergrond ✅ | **M** | Pillow Fields-lagen (voor de opzet) |
| 10 | Toy Attic: monsters ✅ + boss General Tinbucket, daarna poses | **N**, dan 9 per monster | — |
| 11 | The Nightlight: achtergrond | **O** | Pillow Fields-lagen |
| 12 | The Nightlight: monsters + akte-boss Brom, daarna poses | **P**, dan 9 per monster | — |
| 13 | **Pip** (healer): sheet + poses | **Q** | Dreamknight character sheet |
| 14 | **Brom** (genezen, tank): sheet + poses | **R** | Dreamknight sheet + Brom-boss uit P |
| 15 | Skill-iconen rest Dreamknight | **S** | UI-iconensheet |
| 16 | Effecten 2 (schild, heal, taunt, …) | **T** | FX-sheet |
| 17 | Party-portretten | **U** | sheets van Dreamknight, Pip, Brom |

## Fase 3: Android-app en terugkomen
| # | Wat | Prompt | Extra referentie uploaden |
|---|---|---|---|
| 18 | App-icoon | **V** | logo-embleem + Dreamknight sheet |
| 19 | Maancyclus-iconen (login rewards) | **W** | UI-iconensheet |
| 20 | Materialen akte 1 | **X** | UI-iconensheet |

## Fase 4: later
| # | Wat | Prompt |
|---|---|---|
| 21 | Starweaver en Moonhunter (sheet, onderdelen, poses, m/v, skill-iconen) | **Y** |
| 22 | Achtergronden in hogere resolutie | **Z** |
| 23 | Logo mét tekst | **I** (variant), zodra de naam vastligt |

✅ = verwerkt en in het spel. Nog open uit fase 1: **Queen Gumdrop: poses (L2)**.

**Bestandsnamen die het spel al verwacht (fase 2):** `shadow_hand`, `closet_monster`, `brom_boss` en `companions/pip`, `companions/brom` (zijaanzicht naar rechts). Tot die er zijn, tekent het spel eenvoudige vormen.

Tip: blijf werken vanuit dezelfde style guide als referentie, en houd voor poses altijd **strikt zijaanzicht, effen witte achtergrond, één rij, zelfde grondlijn**. Dan kan Claude ze automatisch uitknippen.
