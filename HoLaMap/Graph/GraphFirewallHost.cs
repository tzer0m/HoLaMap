namespace HoLaMap.Graph
{
    /// <summary>
    /// A host's own side of the firewall: the ports it has open to the network and its ufw rules.
    /// </summary>
    public class GraphFirewallHost
    {
        /// <summary>
        /// The device's node ID.
        /// </summary>
        public string Device { get; set; } = string.Empty;

        /// <summary>
        /// ufw's status, like Active, Inactive or Not Installed, or empty if the host's never said.
        /// </summary>
        public string Ufw { get; set; } = string.Empty;

        /// <summary>
        /// What ufw does with incoming traffic no rule matches, like deny.
        /// </summary>
        public string DefaultIncoming { get; set; } = string.Empty;

        /// <summary>
        /// The ports listening on the network, apart from ignored ones.
        /// </summary>
        public List<GraphHostPort> Ports { get; set; } = [];

        /// <summary>
        /// The ufw rules, each saying whether anything listens on its ports.
        /// </summary>
        public List<GraphUfwRule> UfwRules { get; set; } = [];
    }
}