namespace HoLaMap.Models
{
    /// <summary>
    /// A UniFi firewall zone, a group of networks that policies apply between.
    /// </summary>
    public class FirewallZone
    {
        /// <summary>
        /// Gets or sets the identifier.
        /// </summary>
        public int Id { get; set; }

        /// <summary>
        /// Gets or sets the zone's ID in UniFi.
        /// </summary>
        public string UniFiId { get; set; } = string.Empty;

        /// <summary>
        /// Gets or sets the zone name, like Internal or IoT.
        /// </summary>
        public string Name { get; set; } = string.Empty;

        /// <summary>
        /// Gets or sets the VLAN IDs of the networks in the zone.
        /// </summary>
        public List<int> VlanIds { get; set; } = [];

        /// <summary>
        /// Gets or sets how many networks are in the zone, WANs included, which have no VLAN.
        /// </summary>
        public int NetworkCount { get; set; }

        /// <summary>
        /// Gets or sets the policies from this zone.
        /// </summary>
        public List<FirewallPolicy> Policies { get; set; } = [];
    }
}