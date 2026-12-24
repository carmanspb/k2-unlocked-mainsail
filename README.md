<p align="center">
  <img src="https://raw.githubusercontent.com/carmanspb/k2-unlocked/main/assets/banner.png" alt="K2 Unlocked" width="830">
</p>

<p align="center">
  <a href="https://github.com/carmanspb/k2-unlocked-mainsail/releases/latest"><img alt="K2 Mainsail stable release" src="https://img.shields.io/github/v/release/carmanspb/k2-unlocked-mainsail?filter=%21%2A-%2A&amp;label=K2%20stable&amp;color=238636"></a>
  &ensp;
  <a href="LICENSE"><img alt="License GPL-3.0" src="https://img.shields.io/badge/License-GPL--3.0-0969DA?style=flat"></a>
  &ensp;
  <a href="https://github.com/sponsors/carmanspb"><img alt="Sponsor on GitHub" src="https://img.shields.io/badge/Sponsor%20Me!-white?style=social&amp;logo=github"></a>
  &ensp;
  <a href="https://ko-fi.com/k2unlocked"><img alt="Support K2 Unlocked on Ko-fi" src="https://img.shields.io/badge/Ko--fi-white?logo=kofi&amp;logoColor=F16061&amp;style=social"></a>
</p>

<h4 align="center">
  <a href="https://k2unlocked.org/install.html"><strong>Get K2 Unlocked</strong></a> &middot;
  <a href="https://k2unlocked.org/features/mainsail/index.html">Mainsail features</a> &middot;
  <a href="https://k2unlocked.org/features/performance-comparisons/index.html">Performance</a> &middot;
  <a href="https://k2unlocked.org/want-to-help.html">Contributing</a>
</h4>

### K2 Unlocked Mainsail

K2 Mainsail brings [upstream Mainsail](https://github.com/mainsail-crew/mainsail)
to K2 Unlocked.

See the [K2 Mainsail feature guide](https://k2unlocked.org/features/mainsail/index.html)
([Markdown source](https://github.com/carmanspb/k2-unlocked/blob/main/site/content/features/08-mainsail/overview.md)).

## K2 integration

- This repository supplies the Mainsail web interface. The main [K2 Unlocked repository](https://github.com/carmanspb/k2-unlocked) selects compatible component versions and owns distribution assembly, installation, updates and recovery.
- [K2 Unlocked Klipper](https://github.com/carmanspb/k2-unlocked-klipper) owns CFS state, print interlocks, motion and recovery.
- [K2 Unlocked Moonraker](https://github.com/carmanspb/k2-unlocked-moonraker) forwards the CFS calls and live printer status.
- [K2 Unlocked Config](https://github.com/carmanspb/k2-unlocked-config) owns printer profiles and G-code macros.

The CFS panel and its protocol types are in `src/components/panels/cfs/`. They use Mainsail's existing printer subscription and Moonraker WebSocket client.

## License and credits

This adaptation is distributed under the [GNU General Public License version 3](LICENSE). It builds on Mainsail by Stefan Dej (meteyou), the Mainsail Crew, and upstream contributors. The printer stack uses [Klipper](https://github.com/Klipper3d/klipper) and [Moonraker](https://github.com/Arksine/moonraker). See the [upstream credits](https://docs.mainsail.xyz/credits) for additional acknowledgments.

## Affiliation

K2 Unlocked is an independent open-source project for Creality K2 printers.
Creality has no affiliation with K2 Unlocked and does not endorse it.
K2 Unlocked does not bundle proprietary Creality code, scripts, or binaries.
The printer's controllers and MCUs continue to run the Creality firmware already installed on them.
