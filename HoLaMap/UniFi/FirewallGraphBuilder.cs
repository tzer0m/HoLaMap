using HoLaMap.Graph;
using HoLaMap.Models;

namespace HoLaMap.UniFi
{
    /// <summary>
    /// Turns the synced firewall into the zones and lines the map draws.
    /// </summary>
    public static class FirewallGraphBuilder
    {
        /// <summary>
        /// The connection states a policy only for replies matches.
        /// </summary>
        private static readonly HashSet<string> ReturnStates = ["RELATED", "ESTABLISHED"];

        /// <summary>
        /// Builds the zones that hold networks and a rule for each policy worth drawing between them, with its ends matched to devices by IP or MAC.
        /// </summary>
        /// <param name="zones">The firewall zones.</param>
        /// <param name="policies">The firewall policies.</param>
        /// <param name="devices">Every device, with its extra MACs.</param>
        /// <returns>The zones and rules.</returns>
        public static GraphFirewall Build(List<FirewallZone> zones, List<FirewallPolicy> policies, List<Device> devices)
        {
            // Only zones with networks are drawn: empty system ones, like Dmz and Vpn, are left out, and External becomes the Internet, last.
            List<FirewallZone> shown = [.. zones.Where(zone => zone.NetworkCount > 0).OrderBy(IsInternet).ThenBy(zone => zone.Name != "Internal").ThenBy(zone => zone.Name)];
            HashSet<int> shownIds = [.. shown.Select(zone => zone.Id)];
            List<FirewallPolicy> active = [.. policies.Where(policy => policy.Enabled && shownIds.Contains(policy.SourceZoneId) && shownIds.Contains(policy.DestinationZoneId)).OrderBy(policy => policy.Index)];
            List<FirewallPolicy> returns = [.. active.Where(IsReturn)];
            Dictionary<string, Device> byIp = devices.Where(device => !string.IsNullOrEmpty(device.Ip)).GroupBy(device => device.Ip!).ToDictionary(group => group.Key, group => group.First());
            Dictionary<string, Device> byMac = devices.SelectMany(device => device.Macs.Select(mac => (mac.Mac, Device: device)).Prepend((device.Mac, Device: device))).Where(pair => pair.Mac.Length > 0).GroupBy(pair => pair.Mac.ToLowerInvariant()).ToDictionary(group => group.Key, group => group.First().Device);
            GraphFirewall graph = new() { Zones = [.. shown.Select(zone => new GraphFirewallZone { Id = $"fz{zone.Id}", Name = IsInternet(zone) ? "Internet" : zone.Name, Internet = IsInternet(zone), VlanIds = zone.VlanIds, SelfAllowed = active.Any(policy => IsDefault(policy) && policy.SourceZoneId == zone.Id && policy.DestinationZoneId == zone.Id && policy.Action == FirewallAction.Allow) })] };
            foreach (FirewallPolicy policy in active.Where(policy => !IsReturn(policy) && !policy.ConnectionStates.Contains("INVALID")))
            {
                // UniFi's defaults are only drawn where they allow traffic from one zone to another. Its other built-in policies, like mDNS, are left out, apart from port forwards to an address.
                bool isDefault = IsDefault(policy);
                if (isDefault ? policy.Action != FirewallAction.Allow || policy.SourceZoneId == policy.DestinationZoneId : policy.Origin == "SYSTEM_DEFINED" && policy.DestinationAddresses.Count == 0)
                {
                    continue;
                }
                // Replies count as allowed when there's a return policy the other way, either the policy's own, named with (Return), or a general one like UniFi's Allow Return Traffic, or when everything's allowed back that way anyway.
                bool hasReturn = returns.Any(back => back.Action == FirewallAction.Allow && back.SourceZoneId == policy.DestinationZoneId && back.DestinationZoneId == policy.SourceZoneId && (back.Name == $"{policy.Name} (Return)" || IsPlain(back))) || active.Any(back => IsDefault(back) && back.Action == FirewallAction.Allow && back.SourceZoneId == policy.DestinationZoneId && back.DestinationZoneId == policy.SourceZoneId);
                List<GraphFirewallEnd> sources = Ends(policy.SourceZoneId, [.. policy.SourceAddresses, .. policy.SourceMacs], byIp, byMac);
                List<GraphFirewallEnd> destinations = Ends(policy.DestinationZoneId, policy.DestinationAddresses, byIp, byMac);
                int count = sources.Count * destinations.Count;
                int number = 0;
                foreach (GraphFirewallEnd source in sources)
                {
                    foreach (GraphFirewallEnd destination in destinations)
                    {
                        graph.Rules.Add(new GraphFirewallRule { Id = count > 1 ? $"fp{policy.Id}-{number}" : $"fp{policy.Id}", Policy = $"fp{policy.Id}", Name = policy.Name, Action = policy.Action.ToString(), Default = isDefault, Return = hasReturn, Origin = OriginName(policy.Origin), Source = source, Destination = destination, Ports = string.Join(", ", policy.DestinationPorts), SourcePorts = string.Join(", ", policy.SourcePorts), Protocol = policy.Protocol ?? string.Empty, Limited = string.Join(", ", policy.OtherFilters) });
                        number++;
                    }
                }
            }
            return graph;
        }

        /// <summary>
        /// Gets a rule's ends on one side: the whole zone when the policy names no addresses, or else one per address, matched to a device where possible.
        /// </summary>
        /// <param name="zoneId">The zone on this side.</param>
        /// <param name="items">The addresses and MACs on this side.</param>
        /// <param name="byIp">Devices by IP.</param>
        /// <param name="byMac">Devices by MAC, lower case.</param>
        /// <returns>The ends.</returns>
        private static List<GraphFirewallEnd> Ends(int zoneId, List<string> items, Dictionary<string, Device> byIp, Dictionary<string, Device> byMac)
        {
            if (items.Count == 0)
            {
                return [new GraphFirewallEnd { Zone = $"fz{zoneId}" }];
            }
            return [.. items.Select(item =>
            {
                if (item.StartsWith('!'))
                {
                    return new GraphFirewallEnd { Zone = $"fz{zoneId}", Label = $"Not {item[1..]}" };
                }
                Device? device = byIp.GetValueOrDefault(item) ?? byMac.GetValueOrDefault(item.ToLowerInvariant());
                return device == null ? new GraphFirewallEnd { Zone = $"fz{zoneId}", Label = item } : new GraphFirewallEnd { Zone = $"fz{zoneId}", Device = $"d{device.Id}", Label = device.Name };
            })];
        }

        /// <summary>
        /// Gets whether a zone is UniFi's External zone, the Internet.
        /// </summary>
        /// <param name="zone">The zone.</param>
        /// <returns>True for External.</returns>
        private static bool IsInternet(FirewallZone zone) => zone.Name == "External";

        /// <summary>
        /// Gets whether a policy only matches replies to connections already allowed.
        /// </summary>
        /// <param name="policy">The policy.</param>
        /// <returns>True for a return policy.</returns>
        private static bool IsReturn(FirewallPolicy policy) => policy.ConnectionStates.Count > 0 && policy.ConnectionStates.All(ReturnStates.Contains);

        /// <summary>
        /// Gets whether a policy covers the whole of both zones, with no address, port or protocol filters.
        /// </summary>
        /// <param name="policy">The policy.</param>
        /// <returns>True when it has no filters.</returns>
        private static bool IsPlain(FirewallPolicy policy) => policy.SourceAddresses.Count == 0 && policy.SourceMacs.Count == 0 && policy.SourcePorts.Count == 0 && policy.DestinationAddresses.Count == 0 && policy.DestinationPorts.Count == 0 && policy.Protocol == null && policy.OtherFilters.Count == 0;

        /// <summary>
        /// Gets whether a policy is UniFi's default for its pair of zones: the last in the order, with no filters at all.
        /// </summary>
        /// <param name="policy">The policy.</param>
        /// <returns>True for a zone default.</returns>
        private static bool IsDefault(FirewallPolicy policy) => policy.Index == int.MaxValue && policy.ConnectionStates.Count == 0 && IsPlain(policy);

        /// <summary>
        /// Gets a short name for who made a policy.
        /// </summary>
        /// <param name="origin">The origin from UniFi.</param>
        /// <returns>System, User, Derived, or the origin as it came.</returns>
        private static string OriginName(string origin) => origin switch
        {
            "SYSTEM_DEFINED" => "System",
            "USER_DEFINED" => "User",
            "DERIVED" => "Derived",
            _ => origin
        };
    }
}