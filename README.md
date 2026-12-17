<p align="center">
  <img src="assets/FluoForge-logo-Github-viridis.svg" alt="FluoForge logo" width="420">
</p>

<h3 align="center">Publication figures from your microscopy images, in the browser.</h3>

<p align="center">
  <a href="https://remybonnav.github.io/FluoForge/"><b>▶ Open FluoForge</b></a> ·
  <a href="docs/MANUAL.md">User manual</a> ·
  <a href="CHANGELOG.md">What's new</a> ·
  <a href="#support-fluoforge">Support</a> ·
  <a href="LICENSE">Apache-2.0</a>
</p>

<p align="center">Nothing to install. Nothing uploaded. Works offline.</p>

![A figure made in FluoForge: three channels and their merge for each of two Z stacks, named on black bands, a magnified inset, a 3D view and orthogonal views, with scale bars and panel letters](docs/images/example-figure.jpg)

## Why FluoForge

- **Made for microscopy.** Opens ImageJ/Fiji and OME-TIFF files (8 to 32-bit, Z stacks, time series) with their channels and calibration. Each Z stack can also be shown as a 3D view or as orthogonal views.
- **Your raw data stays editable.** Change a channel, its colour or its contrast at any time. Exports are rebuilt from the original pixels at full resolution, never from the screen.
- **Ready for journals.** Choose a journal's figure width and export TIFF, PNG, or vector SVG and PDF. **Check figure** flags missing scale bars, red-green merges and text that is too small. A preview shows the figure as colour-blind readers see it.
- **Reproducible.** The figure report lists each panel's source file (with its SHA-256) and its display settings, and gives a Methods paragraph ready to paste.
- **Private.** Everything runs in your browser and your images never leave your computer. It also works offline, and Chrome and Edge can install it as an app.
- **Scriptable.** Coding agents can build and export a figure from a short JSON script: see [docs/AGENTS.md](docs/AGENTS.md).

## See it in action

| One click: every channel and the merges | Colours and contrast, live |
|:---:|:---:|
| ![Quick figure: a four-channel image becomes a row of labelled panels](docs/images/quick-figure.gif) | ![Changing a channel's colour and display range](docs/images/channels-adjust.gif) |
| **A 3D view you can turn, exported from the raw planes** | **Channel and condition labels in one step** |
| ![Turning and zooming the 3D view of a Z stack](docs/images/view3d.gif) | ![Adding channel and condition labels to a grid of panels](docs/images/panel-labels.gif) |

## Quick start

1. **[Open FluoForge](https://remybonnav.github.io/FluoForge/)** in Chrome, Edge or Firefox.
2. **Drop your TIFF files** on the empty workspace, or click **Open sample figure** to try one.
3. **Lay out the panels** with **Image ▸ Quick figure…** or **Arrange ▸ Grid…**, then add scale bars, insets, arrows and panel letters.
4. **Export** a TIFF, PNG, SVG or PDF, and save the project to edit it later.

The [user manual](docs/MANUAL.md) walks through [your first figure in ten minutes](docs/MANUAL.md#2-your-first-figure-in-ten-minutes), then every tool step by step.

### Run it locally

FluoForge is a static page with no build step. From the project folder, run `python3 -m http.server 8765 --bind 127.0.0.1` and open `http://127.0.0.1:8765/`. Any static host also works (GitHub Pages, an intranet folder), but opening `index.html` straight from disk does not.

Every library and font is bundled, so it [works offline](docs/MANUAL.md#installing-and-working-offline) and loads nothing from another site. It also [works on a tablet](docs/MANUAL.md#on-a-tablet).

## Roadmap

- [ ] **Open microscope files directly**: CZI, LIF, ND2 and other common formats, without converting them in Fiji first.
- [ ] **Video tutorials** on YouTube.

Want one of these sooner? See [Support FluoForge](#support-fluoforge).

## Support FluoForge

FluoForge is free for everyone, companies included, and made by one developer. If it saves your lab or team time:

- **Support it** on [Ko-fi](https://ko-fi.com/F6J12CIYI5).
- **Fund a feature or an integration** with your own pipeline, or **work with me** on image analysis and figures: write to remybonnavion42@gmail.com.
- **Cite it** in your papers ("Cite this repository" on GitHub).

## Contributing

Tests, the release script and the project layout are described in [CONTRIBUTING.md](CONTRIBUTING.md). Contributions are accepted under the Apache License 2.0.

## Licence

[Apache License 2.0](LICENSE) (Apache-2.0). Copyright (C) 2026 Remy Bonnavion (see [NOTICE](NOTICE)). Versions up to v0.1.101 were released under AGPL-3.0-only. Third-party libraries and fonts keep their own licences ([THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)).
