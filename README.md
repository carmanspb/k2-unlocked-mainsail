# K2 Unlocked Mainsail

The Mainsail web interface adapted for [K2 Unlocked](https://github.com/carmanspb/k2-unlocked). This fork preserves the [upstream Mainsail](https://github.com/mainsail-crew/mainsail) web interface and adds specifics of Creality K2 series.

## K2 integration

- [K2 Unlocked Klipper](https://github.com/carmanspb/k2-unlocked-klipper) owns CFS state, print interlocks, motion and recovery.
- [K2 Unlocked Moonraker](https://github.com/carmanspb/k2-unlocked-moonraker) forwards the CFS calls and live printer status.
- [K2 Unlocked Config](https://github.com/carmanspb/k2-unlocked-config) owns printer profiles and G-code macros.

The CFS panel and its protocol types are in `src/components/panels/cfs/`. They use Mainsail's existing printer subscription and Moonraker WebSocket client.

## Development

Use a Node.js version supported by `package.json`. Run `npm ci` to install dependencies, `npm run serve` for local development, and `npm run build` for a release build. See [Mainsail documentation](https://docs.mainsail.xyz/) for standard Mainsail setup and features.

## License and credits

This adaptation is distributed under the [GNU General Public License version 3](LICENSE). It builds on Mainsail by Stefan Dej (meteyou), the Mainsail Crew, and upstream contributors. The printer stack uses [Klipper](https://github.com/Klipper3d/klipper) and [Moonraker](https://github.com/Arksine/moonraker). See the [upstream credits](https://docs.mainsail.xyz/credits) for additional acknowledgments.
