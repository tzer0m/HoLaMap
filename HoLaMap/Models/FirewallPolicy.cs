namespace HoLaMap.Models
{
    /// <summary>
    /// A UniFi firewall policy between two zones, with the filters HoLaMap understands flattened into lists.
    /// </summary>
    public class FirewallPolicy
    {
        /// <summary>
        /// Gets or sets the identifier.
        /// </summary>
        public int Id { get; set; }

        /// <summary>
        /// Gets or sets the policy's ID in UniFi.
        /// </summary>
        public string UniFiId { get; set; } = string.Empty;

        /// <summary>
        /// Gets or sets the policy name.
        /// </summary>
        public string Name { get; set; } = string.Empty;

        /// <summary>
        /// Gets or sets whether the policy is switched on.
        /// </summary>
        public bool Enabled { get; set; }

        /// <summary>
        /// Gets or sets the policy's place in the order, lowest first. UniFi's zone defaults come last.
        /// </summary>
        public int Index { get; set; }

        /// <summary>
        /// Gets or sets what the policy does.
        /// </summary>
        public FirewallAction Action { get; set; }

        /// <summary>
        /// Gets or sets who made it: SYSTEM_DEFINED, USER_DEFINED or DERIVED.
        /// </summary>
        public string Origin { get; set; } = string.Empty;

        /// <summary>
        /// Gets or sets the identifier of the zone the traffic comes from.
        /// </summary>
        public int SourceZoneId { get; set; }

        /// <summary>
        /// Gets or sets the zone the traffic comes from.
        /// </summary>
        public FirewallZone SourceZone { get; set; } = null!;

        /// <summary>
        /// Gets or sets the identifier of the zone the traffic goes to.
        /// </summary>
        public int DestinationZoneId { get; set; }

        /// <summary>
        /// Gets or sets the zone the traffic goes to.
        /// </summary>
        public FirewallZone DestinationZone { get; set; } = null!;

        /// <summary>
        /// Gets or sets the source IP addresses, subnets or ranges, each starting with ! when the policy matches everything but it.
        /// </summary>
        public List<string> SourceAddresses { get; set; } = [];

        /// <summary>
        /// Gets or sets the source MAC addresses.
        /// </summary>
        public List<string> SourceMacs { get; set; } = [];

        /// <summary>
        /// Gets or sets the source ports or port ranges, each starting with ! when matched the other way round.
        /// </summary>
        public List<string> SourcePorts { get; set; } = [];

        /// <summary>
        /// Gets or sets the destination IP addresses, subnets or ranges, each starting with ! when the policy matches everything but it.
        /// </summary>
        public List<string> DestinationAddresses { get; set; } = [];

        /// <summary>
        /// Gets or sets the destination ports or port ranges, each starting with ! when matched the other way round.
        /// </summary>
        public List<string> DestinationPorts { get; set; } = [];

        /// <summary>
        /// Gets or sets the protocol it's limited to, like TCP, if any.
        /// </summary>
        public string? Protocol { get; set; }

        /// <summary>
        /// Gets or sets the connection states it matches, like ESTABLISHED, or none for all.
        /// </summary>
        public List<string> ConnectionStates { get; set; } = [];

        /// <summary>
        /// Gets or sets the kinds of filter HoLaMap doesn't read, like a traffic matching list, so the policy can be shown as limited.
        /// </summary>
        public List<string> OtherFilters { get; set; } = [];
    }
}