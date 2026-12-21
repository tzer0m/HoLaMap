namespace HoLaMap.Models
{
    /// <summary>
    /// What a firewall policy does with the traffic it matches.
    /// </summary>
    public enum FirewallAction
    {
        /// <summary>
        /// Lets the traffic through.
        /// </summary>
        Allow,

        /// <summary>
        /// Drops the traffic.
        /// </summary>
        Block,

        /// <summary>
        /// Refuses the traffic, telling the sender.
        /// </summary>
        Reject
    }
}