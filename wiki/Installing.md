# Installing

The system needs **Foundry VTT v13 or v14**.

## From Foundry's installer

Once the system is released, install it from **Game Systems → Install System** by pasting this manifest URL:

```
https://github.com/PrinceWitherdick/spycraft-v2-pwd/releases/latest/download/system.json
```

Foundry checks the same URL for updates.

## From a checkout

Until then, clone the repository straight into Foundry's systems folder and build the compendiums:

```sh
git clone https://github.com/PrinceWitherdick/spycraft-v2-pwd.git "<Foundry data>/Data/systems/spycraft-v2-pwd"
cd "<Foundry data>/Data/systems/spycraft-v2-pwd"
npm install
npm run pack
```

`npm run pack` builds the compendiums from their sources. Run it with Foundry closed, then restart Foundry. To update later, `git pull` and run `npm run pack` again.

## Your first world

Create a world using **Spycraft 2.0 - by PWD** and launch it as a GC. The first time it loads, the system makes Game Control, puts its macros on each user's hotbar and shows the GCs a welcome card. [Setting up a world](GCs-Guide-Setting-up-a-world) explains each of these.

## Recommended modules

None is required. The welcome card says which are on.

- **3D dice:** [Dice So Nice](https://foundryvtt.com/packages/dice-so-nice).
- **Weapon animations:** [Automated Animations](https://foundryvtt.com/packages/autoanimations), which needs [Sequencer](https://foundryvtt.com/packages/sequencer), [socketlib](https://foundryvtt.com/packages/socketlib) and [JB2A](https://foundryvtt.com/packages/JB2A_DnD5e) (the free or the Patreon version) as well.

## Your copy of the rulebook

Foundry serves everything in its `Data` folder to anyone signed in, so don't keep your PDF there. The importer reads it from your own computer, in the browser. It does save the text it finds, and a copy of the PDF for the rulebook reader, in `Data` (outside the system's folder), so keep those to your own table: see [The importer and the rulebook reader](GCs-Guide-The-importer-and-the-rulebook-reader).
