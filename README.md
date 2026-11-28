# Loremaster

A World of Warcraft addon that lets players search and read game lore in the game.

Addons cannot reach the internet, so the lore ships inside the addon as data. A build script pulls articles from [warcraft.wiki.gg](https://warcraft.wiki.gg) and writes them as Lua files in `Loremaster/Data/`.

## Build the lore data

Needs Node.js 22.18 or later.

```sh
npm install
npm run build:lore
```

Settings are in `tools/lore.config.json`: the wiki categories to include, the maximum number of pages, and the maximum text per article. The script waits `delayMs` between requests to respect the wiki. If a category returns no pages, the script prints a warning; correct the category name.

The generated files are not committed. Run the build before you package the addon.

## License of the lore text

Lore text comes from warcraft.wiki.gg. The script reads the wiki's license and writes it into `Loremaster/Data/Lore_000.lua`. The addon must show this credit, and the lore data must use the same license.
