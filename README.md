# HoLaMap

[![Deploy](https://github.com/tzer0m/HoLaMap/actions/workflows/deploy.yml/badge.svg)](https://github.com/tzer0m/HoLaMap/actions/workflows/deploy.yml) [![Dependabot](https://github.com/tzer0m/HoLaMap/actions/workflows/dependabot/dependabot-updates/badge.svg)](https://github.com/tzer0m/HoLaMap/actions/workflows/dependabot/dependabot-updates)

A map of the homelab: the network from UniFi, Zigbee from Home Assistant and the Hue Bridge, the services each host runs, Cloudflare tunnels, the firewall, and a power page to wake, sleep and shut down machines.

## Views

- **All / Floor Plan:** devices by floor and room, with racks and their services.
- **Network:** the UniFi topology, with a VLAN filter.
- **Zigbee:** the ZHA and Hue meshes.
- **Services:** each host's services, their dependencies and GitHub deploys.
- **Cloudflare:** tunnels to hostnames to services.
- **Firewall:** UniFi zones and policies, with each device's open ports and ufw rules in its details.
- **Schedule, Power, Racks, Links, Domains, Actions:** pages of their own.

## Data

UniFi, Home Assistant, Hue, Cloudflare and Semaphore are synced on a timer. Hosts report their systemd services, Docker containers, ports, ufw rules, timers and GitHub runners themselves, through `holamap-report.yml` in the Ansible repo, posting to `/api/services/{host}/...`, `/api/schedules/{host}/...` and `/api/github/{host}`.

## Secrets

User secrets locally, environment variables in production.

| Key | What |
| --- | --- |
| `ConnectionStrings:HoLaMap` | Postgres |
| `Oidc:ClientId`, `Oidc:ClientSecret` | Pocket ID sign-in |
| `UniFi:BaseUrl`, `UniFi:ApiKey` | UniFi Network, classic and Integration API |
| `HomeAssistant:Url`, `HomeAssistant:Token` | ZHA over the WebSocket API |
| `Hue:AppKey` | Hue Bridge local API |
| `Cloudflare:AccountId`, `Cloudflare:ApiToken` | Tunnels |
| `Semaphore:BaseUrl`, `Semaphore:ApiToken` | Schedules and power tasks |
| `Hosts:Token` | Bearer token the host reports send |

## Settings

Everything else is in `appsettings.json`: sync intervals and forget-after days per source, `Hosts` include/ignore lists and service categories, `Firewall` ports and processes to leave out, `Power` paths and timeouts, `Schedule` colours, and `Map:OfflineAfterMinutes`.

## Credits

- Icon: [Mind map icons created by Pop Vectors - Flaticon](https://www.flaticon.com/free-icons/mind-map)
