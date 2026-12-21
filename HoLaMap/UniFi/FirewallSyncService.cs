using System.Text.Json;
using HoLaMap.Data;
using HoLaMap.Models;
using Microsoft.EntityFrameworkCore;

namespace HoLaMap.UniFi
{
    /// <summary>
    /// Copies UniFi's firewall zones and policies from the Integration API into the database.
    /// </summary>
    /// <param name="client">The UniFi client.</param>
    /// <param name="context">The database context.</param>
    public class FirewallSyncService(UniFiClient client, HoLaMapContext context)
    {
        /// <summary>
        /// Brings the zones and policies up to date, adding, updating and removing to match UniFi.
        /// </summary>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>The number of zones and policies.</returns>
        public async Task<(int Zones, int Policies)> SyncAsync(CancellationToken cancellationToken)
        {
            List<JsonElement> zoneItems = await client.GetIntegrationListAsync("firewall/zones", cancellationToken);
            List<JsonElement> networkItems = await client.GetIntegrationListAsync("networks", cancellationToken);
            List<JsonElement> policyItems = await client.GetIntegrationListAsync("firewall/policies", cancellationToken);
            Dictionary<string, int> vlans = networkItems.Where(item => item.TryGetProperty("vlanId", out JsonElement vlan) && vlan.ValueKind == JsonValueKind.Number).ToDictionary(item => Text(item, "id"), item => item.GetProperty("vlanId").GetInt32());

            // Zones first, so the policies can point at them.
            List<FirewallZone> zones = await context.FirewallZones.ToListAsync(cancellationToken);
            foreach (JsonElement item in zoneItems)
            {
                string id = Text(item, "id");
                FirewallZone? zone = zones.FirstOrDefault(existing => existing.UniFiId == id);
                if (zone == null)
                {
                    zone = new FirewallZone { UniFiId = id };
                    zones.Add(zone);
                    context.FirewallZones.Add(zone);
                }
                List<string> networkIds = [.. Items(item, "networkIds").Select(network => network.GetString() ?? string.Empty)];
                zone.Name = Text(item, "name");
                zone.NetworkCount = networkIds.Count;
                zone.VlanIds = [.. networkIds.Where(vlans.ContainsKey).Select(network => vlans[network]).Order()];
            }
            HashSet<string> zoneIds = [.. zoneItems.Select(item => Text(item, "id"))];
            context.FirewallZones.RemoveRange(zones.Where(zone => !zoneIds.Contains(zone.UniFiId)));
            await context.SaveChangesAsync(cancellationToken);

            Dictionary<string, FirewallZone> zonesByUniFiId = zones.Where(zone => zoneIds.Contains(zone.UniFiId)).ToDictionary(zone => zone.UniFiId);
            List<FirewallPolicy> policies = await context.FirewallPolicies.ToListAsync(cancellationToken);
            HashSet<string> policyIds = [];
            foreach (JsonElement item in policyItems)
            {
                JsonElement source = item.GetProperty("source");
                JsonElement destination = item.GetProperty("destination");
                if (!zonesByUniFiId.TryGetValue(Text(source, "zoneId"), out FirewallZone? from) || !zonesByUniFiId.TryGetValue(Text(destination, "zoneId"), out FirewallZone? to))
                {
                    continue;
                }
                string id = Text(item, "id");
                policyIds.Add(id);
                FirewallPolicy? policy = policies.FirstOrDefault(existing => existing.UniFiId == id);
                if (policy == null)
                {
                    policy = new FirewallPolicy { UniFiId = id };
                    context.FirewallPolicies.Add(policy);
                }
                policy.Name = Text(item, "name");
                policy.Enabled = item.TryGetProperty("enabled", out JsonElement enabled) && enabled.ValueKind == JsonValueKind.True;
                policy.Index = item.TryGetProperty("index", out JsonElement index) && index.TryGetInt32(out int order) ? order : int.MaxValue;
                policy.Action = Enum.TryParse(Text(item.GetProperty("action"), "type"), true, out FirewallAction action) ? action : FirewallAction.Block;
                policy.Origin = item.TryGetProperty("metadata", out JsonElement metadata) ? Text(metadata, "origin") : string.Empty;
                policy.SourceZone = from;
                policy.DestinationZone = to;
                List<string> other = [];
                (policy.SourceAddresses, policy.SourceMacs, policy.SourcePorts) = ReadFilter(source, other);
                (policy.DestinationAddresses, List<string> destinationMacs, policy.DestinationPorts) = ReadFilter(destination, other);
                if (destinationMacs.Count > 0)
                {
                    other.Add("MAC_ADDRESS");
                }
                policy.Protocol = item.TryGetProperty("ipProtocolScope", out JsonElement scope) && scope.TryGetProperty("protocolFilter", out JsonElement protocol) ? ProtocolText(protocol) : null;
                policy.ConnectionStates = [.. Items(item, "connectionStateFilter").Select(state => state.GetString() ?? string.Empty)];
                policy.OtherFilters = [.. other.Distinct()];
            }
            context.FirewallPolicies.RemoveRange(policies.Where(policy => !policyIds.Contains(policy.UniFiId)));
            await context.SaveChangesAsync(cancellationToken);
            return (zoneIds.Count, policyIds.Count);
        }

        /// <summary>
        /// Reads one side of a policy's traffic filter into addresses, MACs and ports. Anything else, like a traffic matching list or a region, is noted in other.
        /// </summary>
        /// <param name="end">The policy's source or destination.</param>
        /// <param name="other">The kinds of filter that couldn't be read.</param>
        /// <returns>The addresses, MACs and ports, each empty when not filtered.</returns>
        private static (List<string> Addresses, List<string> Macs, List<string> Ports) ReadFilter(JsonElement end, List<string> other)
        {
            if (!end.TryGetProperty("trafficFilter", out JsonElement filter) || filter.ValueKind != JsonValueKind.Object)
            {
                return ([], [], []);
            }
            List<string> addresses = filter.TryGetProperty("ipAddressFilter", out JsonElement ipFilter) ? ReadList(ipFilter, other) : [];
            List<string> ports = filter.TryGetProperty("portFilter", out JsonElement portFilter) ? ReadList(portFilter, other) : [];
            List<string> macs = filter.TryGetProperty("macAddressFilter", out JsonElement macFilter) ? [.. Items(macFilter, "macAddresses").Select(mac => (mac.GetString() ?? string.Empty).ToLowerInvariant())] : [];
            if (!filter.TryGetProperty("ipAddressFilter", out _) && !filter.TryGetProperty("portFilter", out _) && !filter.TryGetProperty("macAddressFilter", out _))
            {
                other.Add(Text(filter, "type"));
            }
            return (addresses, macs, ports);
        }

        /// <summary>
        /// Reads an address or port filter's items, like 192.168.1.128, 10.0.0.0/8 or 53, prefixing each with ! when the filter is matched the other way round.
        /// </summary>
        /// <param name="filter">The address or port filter.</param>
        /// <param name="other">The kinds of filter that couldn't be read.</param>
        /// <returns>The items.</returns>
        private static List<string> ReadList(JsonElement filter, List<string> other)
        {
            if (!filter.TryGetProperty("items", out JsonElement items) || items.ValueKind != JsonValueKind.Array)
            {
                other.Add(Text(filter, "type"));
                return [];
            }
            string prefix = filter.TryGetProperty("matchOpposite", out JsonElement opposite) && opposite.ValueKind == JsonValueKind.True ? "!" : string.Empty;
            return [.. items.EnumerateArray().Select(item => prefix + ItemText(item))];
        }

        /// <summary>
        /// Gets an item's text: its value, or for a range its numbers joined with a dash.
        /// </summary>
        /// <param name="item">The item.</param>
        /// <returns>The text.</returns>
        private static string ItemText(JsonElement item)
        {
            if (item.TryGetProperty("value", out JsonElement value))
            {
                return value.ValueKind == JsonValueKind.String ? value.GetString() ?? string.Empty : value.GetRawText();
            }
            return string.Join("-", item.EnumerateObject().Where(property => property.Name != "type" && property.Value.ValueKind is JsonValueKind.Number or JsonValueKind.String).Select(property => property.Value.ValueKind == JsonValueKind.String ? property.Value.GetString() : property.Value.GetRawText()));
        }

        /// <summary>
        /// Gets a protocol filter as text, like TCP, a protocol number, or a preset's name, with ! in front when matched the other way round.
        /// </summary>
        /// <param name="protocol">The protocol filter.</param>
        /// <returns>The protocol.</returns>
        private static string ProtocolText(JsonElement protocol)
        {
            string prefix = protocol.TryGetProperty("matchOpposite", out JsonElement opposite) && opposite.ValueKind == JsonValueKind.True ? "!" : string.Empty;
            string[] names = ["protocol", "preset"];
            foreach (string name in names)
            {
                if (protocol.TryGetProperty(name, out JsonElement named) && named.ValueKind == JsonValueKind.Object && Text(named, "name").Length > 0)
                {
                    return prefix + Text(named, "name").ToUpperInvariant();
                }
            }
            return prefix + (protocol.TryGetProperty("protocolNumber", out JsonElement number) ? number.GetRawText() : Text(protocol, "type"));
        }

        /// <summary>
        /// Gets the items of an array property, or none if it's missing.
        /// </summary>
        /// <param name="element">The object.</param>
        /// <param name="name">The property name.</param>
        /// <returns>The items.</returns>
        private static IEnumerable<JsonElement> Items(JsonElement element, string name)
        {
            return element.TryGetProperty(name, out JsonElement value) && value.ValueKind == JsonValueKind.Array ? value.EnumerateArray() : [];
        }

        /// <summary>
        /// Gets a string property, or empty if it's missing.
        /// </summary>
        /// <param name="element">The object.</param>
        /// <param name="name">The property name.</param>
        /// <returns>The value.</returns>
        private static string Text(JsonElement element, string name)
        {
            return element.TryGetProperty(name, out JsonElement value) && value.ValueKind == JsonValueKind.String ? value.GetString() ?? string.Empty : string.Empty;
        }
    }
}