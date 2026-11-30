# Weapon animations

Attacks, blasts and what they leave behind can play on the map. Nothing needs them: every roll and result works the
same without them.

## The modules

| You have | What plays |
| --- | --- |
| Nothing | No animations. |
| **Sequencer** and a **JB2A** (the free *JB2A_DnD5e*, or the Patreon one) | Everything: each attack as a shot, a swing or a throw, a gun's muzzle flash and the strike where it hits, the tokens' movement, the marks for a critical hit or an error, blasts where their area goes down, cones, Suppressive Fire, and the fire, smoke and gas a blast leaves. |
| Those, and **Automated Animations** (with **socketlib**) | The same, but the attacks themselves play through Automated Animations' menus, where you can change them. |

The welcome card the system whispers to the GC says which of these are on. Install a module from Foundry's setup
screen, turn it on in the world with Manage Modules, and reload.

## What plays when

- **An attack**, as it's made, once any 3D dice have landed. Target a token first. A shot at a target it missed flies
  past it; a burst or Autofire fires round after round (up to 6). Each weapon looks like its kind: every handgun a
  pistol, a knife a dagger's swing, a fragmentation grenade a thrown bomb, a Molotov a flask, and so on.
- **A gun's muzzle** flashes toward its target, unless a suppressor is fitted. Each target it hit takes a small strike
  and shakes. A long gun kicks back and a melee attacker lunges. Only the token's picture moves, a tenth of a square.
- **The round loaded** changes the look: a tracer's bright track, flechette's spread, an incendiary round's fire or an
  armor-piercing round's sparks where it hits, a non-lethal round's blue strike, a blank's flash and nothing else, an
  illumination round's light hanging over the target.
- **A critical hit**, when it's activated on the card, marks its target; **an error**, when it's activated, marks the
  attacker.
- **A blast** goes off where its area goes down, sized to its rings and scaled by its dice; a missed grenade bounces
  from where it was aimed first. The biggest shake the screen and leave scorched earth for a moment. Cones spray along
  their area, and Suppressive Fire's rounds go into its square.
- **Fire, smoke and gas** on the map loop flames or a drifting cloud while they last.
- **Healing** makes the patient glow. A **stunned** token sees stars and a **burning** one is in flames while the
  condition lasts. A gadget's **laser** fires a beam and its **electricity** an arc.
- **A vehicle** bursts when it's hit, blows up when it's destroyed, and its wreck smokes until it's repaired.
- **A charge set on a timer** blinks on its square, for the GC and whoever set it, until it goes off.
- **The ground cracks** where a character lands from a fall, or beside one who smashes scenery or a door.

## Free and Patreon JB2A

The free JB2A is enough for all of it. With the Patreon JB2A, Automated Animations' entries use its better pictures
where it has them: proper grenades and a grenade launcher, a dart for blowguns and dart guns, a chakram for a
boomerang, a javelin, a hand axe, a thrown hammer or spear. Without Automated Animations the free JB2A's pictures play
either way.

## Changing a weapon's animation

- **One weapon, either setup:** on the weapon's sheet, with the switch in its title bar on, **Animates as** picks another kind's look for that weapon
  (blank is its category's).
- **One weapon, with Automated Animations:** open the weapon's sheet and press A-A's button in its header, then set
  the animation there. Or add an entry named for the weapon in A-A's Automatic Recognition menu: the weapon's own name
  is tried before the system's entries.
- **A whole kind, with Automated Animations:** in A-A's Automatic Recognition menu, edit the entry labelled
  "Spycraft Pistol", "Spycraft Knife" and so on. The system leaves an entry you edited alone when it updates its
  entries, and doesn't bring back one you deleted. **Reset the system's Automated Animations entries**, on the GC
  Toolkit's Settings page under Weapon effects, puts back the set the system ships, after asking.
- Without Automated Animations there's no menu: "Animates as" is the one thing to change, and A-A's settings on a
  weapon are ignored.

## Turning pieces off

On the GC Toolkit's Settings page, under **Weapon effects**:

- **Animate weapons on**: as the attack is made, or as a hit's damage is rolled.
- **Animate Fire, Smoke and Gas**: off for slow machines or big maps.
- **Mark Critical Hits and Errors**, which also turns off a timed charge's blinking light.
- **Animate Conditions on Tokens**: the stars and flames. (A wreck's smoke goes with "Animate Fire, Smoke and Gas".)

Each player has **Shake and Flash for Blasts** under the browser's settings: off, no screen shake, no token movement,
and a flash/bang shows as smoke. Foundry's photosensitive mode does the same whatever it says.

## Sounds

The system plays no sounds. With Automated Animations, you can add them in its own sound options: on a "Spycraft …"
entry in its Automatic Recognition menu for a whole kind, or in a weapon's own A-A settings for one weapon. Resetting
the system's entries puts them back without your sounds.
