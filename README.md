# SavePoint Elements SDK

The tools for making visual elements for [SavePoint Station Manager](https://savepoint.fm): the package format, a checker that tells you what to fix, and a tool that packs the result into one file.

**You do not need this page to use elements in SavePoint.** They install from inside the app. This is for people who make them.

## What you can make

| Kind | What it is |
|---|---|
| Visualizer | Pictures that move with the music, for the Studio and for Track Layouts |
| Preset pack | A collection of looks for a visualizer, each with its author credited |

Both use Butterchurn presets, played by the Butterchurn engine inside SavePoint. A package holds presets, images, settings and text. Scripts and programs are refused.

## Check and pack an element

1. Install [Node.js](https://nodejs.org) 22 or later.
2. Download this repository and open a terminal in its folder.
3. Pack the example, then your own folder in the same way:

   ```bash
   node packages/archive/cli.js pack conformance/contract-0/valid/vendor-preset-pack
   ```

If something is wrong, the tool names the file and the fix. If all is well, you get one `.element` file.

## Requirements

| | |
|---|---|
| **System** | Windows, Mac or Linux |
| **Node.js** | 22 or later. Nothing else to install |
| **Status** | Pre-release, contract 0.7. The format can still change between 0.x versions |

## What is in here

| Folder or file | Contents |
|---|---|
| [`REFERENCE.md`](REFERENCE.md) | Every rule, setting and function, for developers |
| `conformance` | Example packages that pass, and mistakes the checker must catch |
| `schema` | The package format, as JSON Schema |
| `packages` | The checker and the packing tool |
| `review` | The checklist SavePoint uses to review a package |

## FAQ

**How is this different from Butterchurn and the SavePoint Renderer?**\
Butterchurn is the engine that draws. The [renderer](https://github.com/savepoint-broadcasting/savepoint-renderer) lets a server run that engine. This SDK describes the package an element arrives in.

**Can I install my own element in SavePoint?**\
Not yet. SavePoint installs only packages that it has reviewed and signed.

**Can I sell my element?**\
By invitation, with a vendor agreement. Use the [contact page](https://savepoint.fm/contact-privacy) to ask.

**Can I use my own graphics code?**\
Only inside a preset, which carries its own equations and shaders. Scripts and programs are refused, to keep stations safe.

## License

Apache License 2.0; see [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE). It does not cover the SavePoint name or logos.

## Contact

Use the [contact page](https://savepoint.fm/contact-privacy), or read the [SavePoint guides](https://savepoint.fm/documentation).
