# HoLaMap Backlog

## Done
- Persistent sync and action items (links recorded with LastSeen, auto-assign to free or shared ports, auto-move, trusted uplinks, Actions page with badge, offline devices faded on the map).
- Floors and rooms: floor plan page (drag/resize rooms on a grid, devices shown inside), Assign Devices page. Room assignment is never touched by the sync.
- Merge devices (extra MACs kept in `DeviceMac` so syncs still match, links move to the kept device).
- Racks: rack in a room, 4-column grid of U rows, Rack Details page with tabbed editor and cable map, rack popup on the map.
- Blank, brush and patch panels (12/24/48 ports, front and rear sockets, jumpers between ports, routes drawn through the panel).
- PoE splitters as a property on links, drawn inline with PoE before and plain Ethernet after.
- PoE injectors the same way, in the same spot with the same icon, plain Ethernet before and PoE after (a link has one or the other).
- Wi-Fi links from each client's current AP, shown for clients with a room (SSID, band, channel, signal, rate in the details).
- VLAN filter on the UniFi view (membership by IP subnet, untagged solid, tagged dashed, tagged lists synced from port overrides/profiles).
- Zigbee view from ZHA over the Home Assistant WebSocket API: devices and neighbour tables, drawn as a tree (routers back to the coordinator along their strongest links, end devices under their parents), coordinator hung off its host by USB, LQI on the links, rooms set by hand, grouped by floor, and shown on the All view.
- Hue Bridge as a second Zigbee network over its local API, every device hanging off the bridge, with All, Zigbee and Hue tabs on the Zigbee view.
- Key that only lists what the current view shows, including the rack view.
- Devices that leave ZHA or the Hue Bridge stay greyed out with their room, and untouched UniFi clients (no room, rack, manual link, patch or merge) are forgotten, both after `ForgetAfterDays` (30 by default).
- Services view with service dependencies: manual links between services, ELK layout with hosts and project boxes as nested containers, categories (Custom, 3rd Party, Cloud, Cloudflare, Semaphore, GitHub, Asterisk, Home, Media, Monitoring, Documents/Data, Other) with a category picker.
- Cloudflare tunnels from the API (synced hourly): Cloudflare view (tunnel to domain to hostname to service), Domains page for the tunnel host and manual service overrides, routes matched to services by the listening ports hosts report.
- All view shows each device's services in its card, with dependency and tunnel lines on click, and rows arranged to fit the box.
- Details pane walks with the selection, switching views when a link points elsewhere (never back to All), and the rack popup reports picks to it.
- Gaps where lines cross, consistent across every view.
- Deployed to Tyrion on port 7170 (LAN and Tailscale, plain HTTP), deploy by GitHub Actions on push to master, `/health` monitored in Uptime Kuma.
- Automated host reports: `holamap-report.yml` in the Ansible repo posts each host's systemd services, Docker containers and listening ports from Semaphore daily at midday (token in `~/.config/holamap-token.json` on Tyrion).
- Schedule page: everything scheduled across the fleet on four columns (hour, day noon to noon, week, month), trimmed to the busy range, blocks sized by typical run time, filters by host and source. Sources: Semaphore schedules (read from its API hourly), systemd timers and TrueNAS tasks (cron jobs, Cloud Syncs, rsync, scrubs, snapshots, replication) from the host reports, with durations from each run.
- GitHub: each service's repo and the self-hosted runner that deploys it, read by the host report from the runners' checkouts (no token), shown in the service's details, with a runner listing what it deploys.

## Next Up
- More layers: firewall zones and policies (UniFi policies between zones plus each device's listening ports and ufw rules, shown as "reachable from" per device), Tailscale.
- README (what it does, settings, secrets).
- Install node_exporter on Jorah, the only host reporting services without one (spotted on the Services view).