![K2 Unlocked](https://raw.githubusercontent.com/carmanspb/k2-unlocked/main/assets/banner.png)

<h1 align="center"> K2 Unlocked • Mainsail </h1>

The Mainsail web interface adapted for [K2 Unlocked](https://github.com/carmanspb/k2-unlocked). This fork preserves the [upstream Mainsail](https://github.com/mainsail-crew/mainsail) web interface and adds specifics of Creality K2 series.

## K2 integration

- This repository supplies the Klipper component. The main [K2 Unlocked repository](https://github.com/carmanspb/k2-unlocked) selects compatible component versions and owns distribution assembly, installation,updates and recovery.
- [K2 Unlocked Klipper](https://github.com/carmanspb/k2-unlocked-klipper) owns CFS state, print interlocks, motion and recovery.
- [K2 Unlocked Moonraker](https://github.com/carmanspb/k2-unlocked-moonraker) forwards the CFS calls and live printer status.
- [K2 Unlocked Config](https://github.com/carmanspb/k2-unlocked-config) owns printer profiles and G-code macros.

The CFS panel and its protocol types are in `src/components/panels/cfs/`. They use Mainsail's existing printer subscription and Moonraker WebSocket client.

## Affiliation

K2 Unlocked is an independent open-source project for Creality K2 printers.
Creality has no affiliation with K2 Unlocked and does not endorse it.
K2 Unlocked does not bundle proprietary Creality code, scripts, or binaries.
The printer's controllers and MCUs continue to run the Creality firmware already installed on them.

## License and credits

This adaptation is distributed under the [GNU General Public License version 3](LICENSE). It builds on Mainsail by Stefan Dej (meteyou), the Mainsail Crew, and upstream contributors. The printer stack uses [Klipper](https://github.com/Klipper3d/klipper) and [Moonraker](https://github.com/Arksine/moonraker). See the [upstream credits](https://docs.mainsail.xyz/credits) for additional acknowledgments.
