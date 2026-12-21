using System.Text.RegularExpressions;
using HoLaMap.Hosts.Models;
using HoLaMap.Models;

namespace HoLaMap.Hosts
{
    /// <summary>
    /// Reads the output of ufw status verbose.
    /// </summary>
    public static partial class UfwParser
    {
        /// <summary>
        /// Reads the status, the default for incoming traffic and the rules. IPv6 rules are left out, since ufw adds one for each IPv4 rule.
        /// </summary>
        /// <param name="output">The output of ufw status verbose, or Status: not installed from a host without it.</param>
        /// <returns>The report.</returns>
        public static UfwReport Parse(string output)
        {
            UfwReport report = new();
            bool inRules = false;
            foreach (string line in output.ReplaceLineEndings("\n").Split('\n').Select(item => item.TrimEnd()))
            {
                if (line.StartsWith("Status:", StringComparison.Ordinal))
                {
                    report.Status = line["Status:".Length..].Trim();
                }
                else if (line.StartsWith("Default:", StringComparison.Ordinal))
                {
                    Match incoming = DefaultPattern().Match(line);
                    report.DefaultIncoming = incoming.Success ? incoming.Groups[1].Value : null;
                }
                else if (line.StartsWith("--", StringComparison.Ordinal))
                {
                    inRules = true;
                }
                else if (inRules && line.Length > 0 && !line.Contains("(v6)", StringComparison.Ordinal))
                {
                    Match rule = RulePattern().Match(line);
                    if (rule.Success)
                    {
                        report.Rules.Add(ToRule(rule.Groups["to"].Value.Trim(), rule.Groups["action"].Value, rule.Groups["from"].Value.Trim(), report.Rules.Count));
                    }
                }
            }
            return report;
        }

        /// <summary>
        /// Splits a rule's To column, like 80,443/tcp (Nginx Full) or 5060/udp on tailscale0, into its parts.
        /// </summary>
        /// <param name="to">The To column.</param>
        /// <param name="action">The action, like ALLOW IN.</param>
        /// <param name="from">The From column.</param>
        /// <param name="order">The rule's place in the list.</param>
        /// <returns>The rule.</returns>
        private static UfwRule ToRule(string to, string action, string from, int order)
        {
            Match parts = ToPattern().Match(to);
            if (!parts.Success)
            {
                return new UfwRule { Order = order, Ports = to, Action = action, From = from };
            }
            return new UfwRule { Order = order, Ports = parts.Groups["ports"].Value, Protocol = parts.Groups["protocol"].Success ? parts.Groups["protocol"].Value : null, Profile = parts.Groups["profile"].Success ? parts.Groups["profile"].Value : null, Interface = parts.Groups["interface"].Success ? parts.Groups["interface"].Value : null, Action = action, From = from };
        }

        /// <summary>
        /// Matches the incoming default in a line like Default: deny (incoming), allow (outgoing), deny (routed).
        /// </summary>
        /// <returns>The pattern.</returns>
        [GeneratedRegex(@"(\w+) \(incoming\)")]
        private static partial Regex DefaultPattern();

        /// <summary>
        /// Matches a rule line: To, then the action, then From. The columns are padded with spaces, but a long To can leave only one before the action.
        /// </summary>
        /// <returns>The pattern.</returns>
        [GeneratedRegex(@"^(?<to>.+?)\s+(?<action>(?:ALLOW|DENY|REJECT|LIMIT)(?: IN| OUT| FWD)?)\s+(?<from>.+)$")]
        private static partial Regex RulePattern();

        /// <summary>
        /// Matches a To column made of ports, an optional protocol, an optional app profile and an optional interface.
        /// </summary>
        /// <returns>The pattern.</returns>
        [GeneratedRegex(@"^(?<ports>[0-9,:]+)(?:/(?<protocol>tcp|udp))?(?: \((?<profile>[^)]+)\))?(?: on (?<interface>\S+))?$")]
        private static partial Regex ToPattern();
    }
}