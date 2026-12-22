using HoLaMap.Graph;
using HoLaMap.Models;
using HoLaMap.UniFi;

namespace HoLaMap.Hosts
{
    /// <summary>
    /// Works out which of each host's ports the network can reach through the host's own firewall.
    /// </summary>
    public static class HostExposureBuilder
    {
        /// <summary>
        /// Builds each reporting host's open ports, leaving out loopback-only and ignored ones, and its ufw rules, each marked with whether anything listens on it.
        /// </summary>
        /// <param name="devices">Every device.</param>
        /// <param name="ports">The ports each host listens on.</param>
        /// <param name="rules">Each host's ufw rules.</param>
        /// <param name="options">The firewall settings, with the ports and processes to leave out.</param>
        /// <returns>The hosts.</returns>
        public static List<GraphFirewallHost> Build(List<Device> devices, List<HostPort> ports, List<UfwRule> rules, FirewallOptions options)
        {
            Dictionary<int, List<HostPort>> portsByDevice = ports.GroupBy(port => port.DeviceId).ToDictionary(group => group.Key, group => group.ToList());
            Dictionary<int, List<UfwRule>> rulesByDevice = rules.GroupBy(rule => rule.DeviceId).ToDictionary(group => group.Key, group => group.OrderBy(rule => rule.Order).ToList());
            List<GraphFirewallHost> hosts = [];
            foreach (Device device in devices.Where(device => portsByDevice.ContainsKey(device.Id) || device.UfwStatus != null))
            {
                List<HostPort> network = [.. (portsByDevice.GetValueOrDefault(device.Id) ?? []).Where(port => !IsLoopback(port.Address))];
                List<UfwRule> hostRules = rulesByDevice.GetValueOrDefault(device.Id) ?? [];
                hosts.Add(new GraphFirewallHost
                {
                    Device = $"d{device.Id}",
                    Ufw = StatusName(device.UfwStatus),
                    DefaultIncoming = device.UfwDefaultIncoming ?? string.Empty,
                    Ports = [.. network.Where(port => !IsIgnored(port, options)).GroupBy(port => (port.Protocol, port.Port, port.Process)).OrderBy(group => group.Key.Port).ThenBy(group => group.Key.Protocol).Select(group => ToPort(group.Key.Protocol, group.Key.Port, group.Key.Process, [.. group.Select(port => port.Address).Distinct()], device, hostRules))],
                    UfwRules = [.. hostRules.Select(rule => new GraphUfwRule { To = RuleText(rule), Action = rule.Action, From = rule.From, Used = network.Any(port => Covers(rule, port.Protocol, port.Port)) })]
                });
            }
            return hosts;
        }

        /// <summary>
        /// Builds a port and works out whether the host's ufw lets the network reach it.
        /// </summary>
        /// <param name="protocol">tcp or udp.</param>
        /// <param name="port">The port number.</param>
        /// <param name="process">The process holding it.</param>
        /// <param name="addresses">The addresses it listens on.</param>
        /// <param name="device">The host.</param>
        /// <param name="rules">The host's ufw rules, in order.</param>
        /// <returns>The port.</returns>
        private static GraphHostPort ToPort(string protocol, int port, string process, List<string> addresses, Device device, List<UfwRule> rules)
        {
            // Listening on 0.0.0.0, :: or * is every address. Otherwise it's only reachable on the addresses it names, like a Tailscale address.
            bool everywhere = addresses.Any(address => address is "0.0.0.0" or "::" or "*");
            GraphHostPort result = new() { Protocol = protocol, Port = port, Process = process, Address = everywhere ? string.Empty : string.Join(", ", addresses) };
            if (device.UfwStatus == null)
            {
                (result.Reach, result.Open) = ("ufw Not Reported", true);
                return result;
            }
            if (device.UfwStatus != "active")
            {
                (result.Reach, result.Open) = ("No ufw", true);
                return result;
            }
            // Docker publishes ports through its own iptables rules, ahead of ufw's.
            if (process == "docker-proxy")
            {
                (result.Reach, result.Open) = ("Docker, Skips ufw", true);
                return result;
            }
            List<UfwRule> matching = [.. rules.Where(rule => !rule.Action.Contains(" OUT", StringComparison.Ordinal) && !rule.Action.Contains(" FWD", StringComparison.Ordinal) && Covers(rule, protocol, port))];
            List<UfwRule> allowed = [.. matching.Where(rule => rule.Action.StartsWith("ALLOW", StringComparison.Ordinal) || rule.Action.StartsWith("LIMIT", StringComparison.Ordinal))];
            if (allowed.Count > 0)
            {
                (result.Reach, result.Open) = (string.Join(", ", allowed.Select(rule => rule.Interface == null ? rule.From : $"{rule.From} on {rule.Interface}").Distinct()), true);
            }
            else if (matching.Count > 0)
            {
                (result.Reach, result.Open) = ("Denied by ufw", false);
            }
            else
            {
                bool open = device.UfwDefaultIncoming == "allow";
                (result.Reach, result.Open) = (open ? "Allowed by ufw Default" : "Blocked by ufw", open);
            }
            return result;
        }

        /// <summary>
        /// Gets whether a ufw rule covers a port, from its list of ports and ranges, like 80,443 or 10000:20000, and its protocol.
        /// </summary>
        /// <param name="rule">The rule.</param>
        /// <param name="protocol">tcp or udp.</param>
        /// <param name="port">The port number.</param>
        /// <returns>True if the rule covers it.</returns>
        private static bool Covers(UfwRule rule, string protocol, int port)
        {
            if (rule.Protocol != null && rule.Protocol != protocol)
            {
                return false;
            }
            return rule.Ports.Split(',').Any(item =>
            {
                string[] range = item.Split(':');
                return int.TryParse(range[0], out int from) && int.TryParse(range[^1], out int to) && port >= from && port <= to;
            });
        }

        /// <summary>
        /// Gets whether an address only listens on the machine itself.
        /// </summary>
        /// <param name="address">The address.</param>
        /// <returns>True for 127.x.x.x and ::1.</returns>
        private static bool IsLoopback(string address) => address.StartsWith("127.", StringComparison.Ordinal) || address == "::1";

        /// <summary>
        /// Gets whether a port is in the settings' ignored ports, by number or number/protocol, is held by an ignored process, by name or name/protocol, or is a temporary UDP port.
        /// </summary>
        /// <param name="port">The port.</param>
        /// <param name="options">The firewall settings.</param>
        /// <returns>True if it's left out.</returns>
        private static bool IsIgnored(HostPort port, FirewallOptions options)
        {
            bool temporary = options.IgnoreTemporaryUdp && port.Protocol == "udp" && port.Port is >= 32768 and <= 60999;
            return temporary || options.IgnoredProcesses.Any(item => item.Equals(port.Process, StringComparison.OrdinalIgnoreCase) || item.Equals($"{port.Process}/{port.Protocol}", StringComparison.OrdinalIgnoreCase)) || options.IgnoredPorts.Any(item => item == port.Port.ToString() || item.Equals($"{port.Port}/{port.Protocol}", StringComparison.OrdinalIgnoreCase));
        }

        /// <summary>
        /// Gets ufw's status in title case.
        /// </summary>
        /// <param name="status">The status as reported.</param>
        /// <returns>Active, Inactive, Not Installed, or empty if it's never reported.</returns>
        private static string StatusName(string? status) => status switch
        {
            null => string.Empty,
            "active" => "Active",
            "inactive" => "Inactive",
            "not installed" => "Not Installed",
            _ => status
        };

        /// <summary>
        /// Gets a rule's To column as ufw shows it, like 80,443/tcp (Nginx Full) or 5060/udp on tailscale0.
        /// </summary>
        /// <param name="rule">The rule.</param>
        /// <returns>The text.</returns>
        private static string RuleText(UfwRule rule) => $"{rule.Ports}{(rule.Protocol == null ? string.Empty : $"/{rule.Protocol}")}{(rule.Profile == null ? string.Empty : $" ({rule.Profile})")}{(rule.Interface == null ? string.Empty : $" on {rule.Interface}")}";
    }
}