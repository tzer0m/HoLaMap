namespace HoLaMap.Graph
{
    /// <summary>
    /// The firewall zones and the policies between them, for the Firewall view and each device's Reachable From list.
    /// </summary>
    public class GraphFirewall
    {
        /// <summary>
        /// The zones that hold networks, the Internet included.
        /// </summary>
        public List<GraphFirewallZone> Zones { get; set; } = [];

        /// <summary>
        /// The policies worth drawing, one per pair of ends.
        /// </summary>
        public List<GraphFirewallRule> Rules { get; set; } = [];

        /// <summary>
        /// Each reporting host's open ports and ufw rules.
        /// </summary>
        public List<GraphFirewallHost> Hosts { get; set; } = [];
    }
}