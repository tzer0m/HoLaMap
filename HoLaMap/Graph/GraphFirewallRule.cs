namespace HoLaMap.Graph
{
    /// <summary>
    /// A firewall policy drawn as a line from one end to another.
    /// </summary>
    public class GraphFirewallRule
    {
        /// <summary>
        /// The line's ID, the policy's ID with a suffix when the policy has more than one pair of ends.
        /// </summary>
        public string Id { get; set; } = string.Empty;

        /// <summary>
        /// The policy's ID.
        /// </summary>
        public string Policy { get; set; } = string.Empty;

        /// <summary>
        /// The policy name.
        /// </summary>
        public string Name { get; set; } = string.Empty;

        /// <summary>
        /// Allow, Block or Reject.
        /// </summary>
        public string Action { get; set; } = string.Empty;

        /// <summary>
        /// Whether this is UniFi's default for the pair of zones rather than a policy of its own.
        /// </summary>
        public bool Default { get; set; }

        /// <summary>
        /// Whether a matching policy lets the replies back, so the line is drawn as a pair.
        /// </summary>
        public bool Return { get; set; }

        /// <summary>
        /// Who made it: System, User or Derived.
        /// </summary>
        public string Origin { get; set; } = string.Empty;

        /// <summary>
        /// Where the traffic comes from.
        /// </summary>
        public GraphFirewallEnd Source { get; set; } = new();

        /// <summary>
        /// Where the traffic goes.
        /// </summary>
        public GraphFirewallEnd Destination { get; set; } = new();

        /// <summary>
        /// The destination ports, like 53 or 8000-8100, or empty for any.
        /// </summary>
        public string Ports { get; set; } = string.Empty;

        /// <summary>
        /// The source ports, or empty for any.
        /// </summary>
        public string SourcePorts { get; set; } = string.Empty;

        /// <summary>
        /// The protocol it's limited to, like TCP, or empty for any.
        /// </summary>
        public string Protocol { get; set; } = string.Empty;

        /// <summary>
        /// Filters HoLaMap can't show, like a traffic matching list, so the rule may be narrower than drawn.
        /// </summary>
        public string Limited { get; set; } = string.Empty;
    }
}