namespace HoLaMap.Graph
{
    /// <summary>
    /// A firewall zone on the Firewall view.
    /// </summary>
    public class GraphFirewallZone
    {
        /// <summary>
        /// The zone ID.
        /// </summary>
        public string Id { get; set; } = string.Empty;

        /// <summary>
        /// The zone name, with External shown as Internet.
        /// </summary>
        public string Name { get; set; } = string.Empty;

        /// <summary>
        /// Whether this is the Internet, which holds no devices of its own.
        /// </summary>
        public bool Internet { get; set; }

        /// <summary>
        /// The VLAN IDs of the networks in the zone, for working out which devices are in it.
        /// </summary>
        public List<int> VlanIds { get; set; } = [];

        /// <summary>
        /// Whether devices in the zone can reach each other by default.
        /// </summary>
        public bool SelfAllowed { get; set; }
    }
}